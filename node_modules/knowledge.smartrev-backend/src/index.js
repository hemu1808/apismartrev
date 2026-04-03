import cors from "cors";
import dotenv from "dotenv";
import express from "express";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import morgan from "morgan";
import YAML from "yaml";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const HTTP_METHODS = ["get", "post", "put", "patch", "delete", "head", "options"];
const FORWARDED_REQUEST_HEADERS = ["accept", "content-type", "if-match", "if-none-match", "x-correlation-id"];
const FORWARDED_RESPONSE_HEADERS = [
  "content-type",
  "etag",
  "cache-control",
  "last-modified",
  "content-disposition"
];

function toInteger(value, fallback) {
  const parsed = Number.parseInt(value || "", 10);
  return Number.isNaN(parsed) ? fallback : parsed;
}

function toBoolean(value, fallback = false) {
  if (value === undefined || value === null || value === "") {
    return fallback;
  }
  return ["1", "true", "yes", "on"].includes(String(value).toLowerCase());
}

function loadConfig() {
  const openApiPath = path.resolve(
    __dirname,
    process.env.OPENAPI_FILE || "../../openapi/smartrev.v1.yaml"
  );

  return {
    port: toInteger(process.env.PORT, 4000),
    openApiPath,
    corsOrigins: (process.env.CORS_ORIGINS || "*")
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean),
    awsApiBaseUrl: process.env.AWS_API_BASE_URL || "",
    awsApiToken: process.env.AWS_API_TOKEN || "",
    allowClientAuthHeader: toBoolean(process.env.ALLOW_CLIENT_AUTH_HEADER, true),
    proxyTimeoutMs: toInteger(process.env.PROXY_TIMEOUT_MS, 10000),
    proxyRateLimitMax: toInteger(process.env.PROXY_RATE_LIMIT_MAX, 120),
    proxyRateLimitWindowMs: toInteger(process.env.PROXY_RATE_LIMIT_WINDOW_MS, 60000),
    allowedProxyPrefix: process.env.ALLOWED_PROXY_PREFIX || "/v1"
  };
}

const config = loadConfig();

const app = express();
app.disable("x-powered-by");

const openApiCache = {
  parsed: null,
  mtimeMs: 0,
  loadedAt: null
};

const rateBucket = new Map();

function isCorsAllowed(origin) {
  if (!origin) {
    return true;
  }

  if (config.corsOrigins.includes("*")) {
    return true;
  }

  return config.corsOrigins.includes(origin);
}

function cleanUpRateBucket(now) {
  for (const [key, value] of rateBucket.entries()) {
    if (now - value.startedAt > config.proxyRateLimitWindowMs) {
      rateBucket.delete(key);
    }
  }
}

function consumeRateLimit(ipAddress) {
  const now = Date.now();
  cleanUpRateBucket(now);

  const key = ipAddress || "unknown";
  const existing = rateBucket.get(key);

  if (!existing || now - existing.startedAt > config.proxyRateLimitWindowMs) {
    rateBucket.set(key, { startedAt: now, count: 1 });
    return true;
  }

  if (existing.count >= config.proxyRateLimitMax) {
    return false;
  }

  existing.count += 1;
  rateBucket.set(key, existing);
  return true;
}

function buildOperations(spec) {
  const operations = [];

  for (const [routePath, pathItem] of Object.entries(spec.paths || {})) {
    for (const method of HTTP_METHODS) {
      const operation = pathItem?.[method];
      if (!operation) {
        continue;
      }

      operations.push({
        method: method.toUpperCase(),
        path: routePath,
        operationId: operation.operationId || null,
        summary: operation.summary || "",
        tags: operation.tags || []
      });
    }
  }

  return operations;
}

function buildMeta(spec) {
  const operations = buildOperations(spec);
  const tags = [...new Set(operations.flatMap((operation) => operation.tags))].sort();

  return {
    title: spec.info?.title || "Unknown",
    version: spec.info?.version || "Unknown",
    description: spec.info?.description || "",
    counts: {
      paths: Object.keys(spec.paths || {}).length,
      operations: operations.length,
      tags: tags.length
    },
    tags,
    servers: spec.servers || [],
    loadedAt: openApiCache.loadedAt
  };
}

async function readOpenApiDocument() {
  const stats = await fs.stat(config.openApiPath);

  if (openApiCache.parsed && openApiCache.mtimeMs === stats.mtimeMs) {
    return openApiCache.parsed;
  }

  const raw = await fs.readFile(config.openApiPath, "utf8");
  const parsed = YAML.parse(raw);

  openApiCache.parsed = parsed;
  openApiCache.mtimeMs = stats.mtimeMs;
  openApiCache.loadedAt = new Date().toISOString();

  return parsed;
}

function jsonError(res, status, message, details, requestId) {
  return res.status(status).json({
    error: {
      message,
      details,
      requestId
    }
  });
}

app.use(
  cors({
    origin(origin, callback) {
      if (isCorsAllowed(origin)) {
        callback(null, true);
        return;
      }
      callback(new Error(`CORS blocked for origin: ${origin}`));
    }
  })
);

app.use((req, res, next) => {
  const requestId = randomUUID();
  res.locals.requestId = requestId;
  res.setHeader("x-request-id", requestId);
  next();
});

app.use(express.json({ limit: "3mb" }));
app.use(morgan(":method :url :status :response-time ms reqId=:res[x-request-id]"));

app.get("/health", async (_req, res) => {
  let openApiAvailable = false;

  try {
    await fs.access(config.openApiPath);
    openApiAvailable = true;
  } catch {
    openApiAvailable = false;
  }

  res.json({
    ok: true,
    service: "smartrev-docs-backend",
    now: new Date().toISOString(),
    openApiAvailable,
    proxyConfigured: Boolean(config.awsApiBaseUrl)
  });
});

app.get("/docs/openapi", async (_req, res, next) => {
  try {
    const spec = await readOpenApiDocument();
    res.json(spec);
  } catch (error) {
    next(error);
  }
});

app.get("/docs/meta", async (_req, res, next) => {
  try {
    const spec = await readOpenApiDocument();
    res.json(buildMeta(spec));
  } catch (error) {
    next(error);
  }
});

app.get("/docs/tags", async (_req, res, next) => {
  try {
    const spec = await readOpenApiDocument();
    const operations = buildOperations(spec);

    const tags = operations.reduce((acc, operation) => {
      for (const tag of operation.tags) {
        acc[tag] = (acc[tag] || 0) + 1;
      }
      return acc;
    }, {});

    const response = Object.entries(tags)
      .map(([tag, operationCount]) => ({ tag, operationCount }))
      .sort((a, b) => b.operationCount - a.operationCount || a.tag.localeCompare(b.tag));

    res.json({ tags: response });
  } catch (error) {
    next(error);
  }
});

app.get("/docs/tags/:tag/operations", async (req, res, next) => {
  try {
    const requestedTag = req.params.tag;
    const spec = await readOpenApiDocument();
    const operations = buildOperations(spec).filter((operation) =>
      operation.tags.map((tag) => tag.toLowerCase()).includes(requestedTag.toLowerCase())
    );

    res.json({
      tag: requestedTag,
      count: operations.length,
      operations
    });
  } catch (error) {
    next(error);
  }
});

app.get("/docs/search", async (req, res, next) => {
  try {
    const query = String(req.query.query || "").trim().toLowerCase();
    const tag = String(req.query.tag || "").trim().toLowerCase();

    const spec = await readOpenApiDocument();
    const operations = buildOperations(spec).filter((operation) => {
      const matchTag = !tag || operation.tags.some((entry) => entry.toLowerCase() === tag);
      const matchQuery =
        !query ||
        [operation.path, operation.method, operation.summary, operation.operationId || ""]
          .join(" ")
          .toLowerCase()
          .includes(query);
      return matchTag && matchQuery;
    });

    res.json({ count: operations.length, operations });
  } catch (error) {
    next(error);
  }
});

app.all(["/proxy", "/proxy/*"], async (req, res) => {
  const requestId = res.locals.requestId;

  if (!config.awsApiBaseUrl) {
    return jsonError(
      res,
      503,
      "Proxy is not configured",
      "Set AWS_API_BASE_URL to enable proxy forwarding",
      requestId
    );
  }

  if (!consumeRateLimit(req.ip)) {
    return jsonError(
      res,
      429,
      "Rate limit exceeded",
      `Max ${config.proxyRateLimitMax} requests per ${config.proxyRateLimitWindowMs}ms`,
      requestId
    );
  }

  const method = req.method.toUpperCase();
  if (!HTTP_METHODS.map((entry) => entry.toUpperCase()).includes(method)) {
    return jsonError(res, 405, "Method not allowed", `Method ${method} is not supported`, requestId);
  }

  let upstreamPath = req.originalUrl.slice("/proxy".length);
  if (!upstreamPath) {
    upstreamPath = "/";
  }
  if (!upstreamPath.startsWith("/")) {
    upstreamPath = `/${upstreamPath}`;
  }

  const targetUrl = new URL(upstreamPath, config.awsApiBaseUrl);

  if (config.allowedProxyPrefix && !targetUrl.pathname.startsWith(config.allowedProxyPrefix)) {
    return jsonError(
      res,
      403,
      "Path not allowed",
      `Only paths starting with ${config.allowedProxyPrefix} can be proxied`,
      requestId
    );
  }

  const requestHeaders = {};
  for (const headerName of FORWARDED_REQUEST_HEADERS) {
    const value = req.get(headerName);
    if (value) {
      requestHeaders[headerName] = value;
    }
  }

  requestHeaders["x-request-id"] = requestId;

  if (config.awsApiToken) {
    requestHeaders.authorization = `Bearer ${config.awsApiToken}`;
  } else if (config.allowClientAuthHeader && req.get("authorization")) {
    requestHeaders.authorization = req.get("authorization");
  }

  const hasBody = !["GET", "HEAD"].includes(method);
  const shouldForwardBody =
    hasBody &&
    (typeof req.headers["content-length"] !== "undefined" ||
      typeof req.headers["transfer-encoding"] !== "undefined");

  const controller = new AbortController();
  const timeoutHandle = setTimeout(() => controller.abort(), config.proxyTimeoutMs);

  try {
    const upstreamResponse = await fetch(targetUrl, {
      method,
      headers: requestHeaders,
      body: shouldForwardBody ? JSON.stringify(req.body || {}) : undefined,
      signal: controller.signal
    });

    for (const [headerName, headerValue] of upstreamResponse.headers.entries()) {
      if (FORWARDED_RESPONSE_HEADERS.includes(headerName.toLowerCase())) {
        res.setHeader(headerName, headerValue);
      }
    }

    const bodyBuffer = Buffer.from(await upstreamResponse.arrayBuffer());
    res.status(upstreamResponse.status);
    return res.send(bodyBuffer);
  } catch (error) {
    const isAbort = error instanceof Error && error.name === "AbortError";
    const status = isAbort ? 504 : 502;
    const details = isAbort
      ? `Request timed out after ${config.proxyTimeoutMs}ms`
      : error instanceof Error
        ? error.message
        : String(error);

    return jsonError(res, status, "Proxy request failed", details, requestId);
  } finally {
    clearTimeout(timeoutHandle);
  }
});

app.use((err, req, res, _next) => {
  const requestId = res.locals.requestId || "unknown";

  if (err instanceof Error && err.message.startsWith("CORS blocked")) {
    return jsonError(res, 403, "CORS blocked", err.message, requestId);
  }

  const details = err instanceof Error ? err.message : String(err);
  return jsonError(res, 500, "Internal server error", details, requestId);
});

app.listen(config.port, () => {
  console.log(`smartrev-docs-backend listening on http://localhost:${config.port}`);
  console.log(`openapi file: ${config.openApiPath}`);
});
