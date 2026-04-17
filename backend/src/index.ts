import cors from "cors";
import dotenv from "dotenv";
import express from "express";
import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import morgan from "morgan";
import YAML from "yaml";
import Redis from "ioredis";
import helmet from "helmet";
import compression from "compression";
import joi from "joi";

dotenv.config();

// Type definitions
interface Config {
  port: number;
  openApiPath: string;
  corsOrigins: string[];
  awsApiBaseUrl: string;
  awsApiToken: string;
  allowClientAuthHeader: boolean;
  proxyTimeoutMs: number;
  proxyRateLimitMax: number;
  proxyRateLimitWindowMs: number;
  allowedProxyPrefix: string;
  redisHost: string;
  redisPort: number;
  redisDb: number;
  redisPassword?: string;
  redisTls: boolean;
  cacheOpenApiTtl: number;
  cacheMetaTtl: number;
}

interface OpenApiSpec {
  info: { title: string; version: string; description?: string };
  paths?: Record<string, Record<string, OpenApiOperation>>;
  servers?: Array<{ url: string; description: string }>;
}

interface OpenApiOperation {
  operationId?: string;
  summary: string;
  tags: string[];
}

interface OpenApiMeta {
  title: string;
  version: string;
  description: string;
  counts: { paths: number; operations: number; tags: number };
  tags: string[];
  servers: Array<{ url: string; description: string }>;
  loadedAt: string | null;
}

interface RateLimitBucket {
  startedAt: number;
  count: number;
}

interface ApiError {
  error: {
    message: string;
    details: string;
    requestId: string;
  };
}

const HTTP_METHODS = ["get", "post", "put", "patch", "delete", "head", "options"] as const;
const FORWARDED_REQUEST_HEADERS = ["accept", "content-type", "if-match", "if-none-match", "x-correlation-id"] as const;
const FORWARDED_RESPONSE_HEADERS = [
  "content-type",
  "etag",
  "cache-control",
  "last-modified",
  "content-disposition"
] as const;

function toInteger(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(value || "", 10);
  return Number.isNaN(parsed) ? fallback : parsed;
}

function toBoolean(value: string | undefined, fallback: boolean = false): boolean {
  if (value === undefined || value === null || value === "") {
    return fallback;
  }
  return ["1", "true", "yes", "on"].includes(String(value).toLowerCase());
}

function loadConfig(): Config {
  const openApiPath = path.resolve(
    process.cwd(),
    process.env.OPENAPI_FILE || "../openapi/smartrev.v1.yaml"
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
    allowClientAuthHeader: toBoolean(process.env.ALLOW_CLIENT_AUTH_HEADER, false), // Disabled for security
    proxyTimeoutMs: toInteger(process.env.PROXY_TIMEOUT_MS, 10000),
    proxyRateLimitMax: toInteger(process.env.PROXY_RATE_LIMIT_MAX, 120),
    proxyRateLimitWindowMs: toInteger(process.env.PROXY_RATE_LIMIT_WINDOW_MS, 60000),
    allowedProxyPrefix: process.env.ALLOWED_PROXY_PREFIX || "/v1",
    redisHost: process.env.REDIS_HOST || "localhost",
    redisPort: toInteger(process.env.REDIS_PORT, 6379),
    redisDb: toInteger(process.env.REDIS_DB, 0),
    redisPassword: process.env.REDIS_PASSWORD,
    redisTls: toBoolean(process.env.REDIS_TLS, false),
    cacheOpenApiTtl: toInteger(process.env.CACHE_OPENAPI_TTL, 3600),
    cacheMetaTtl: toInteger(process.env.CACHE_META_TTL, 1800)
  };
}

const config = loadConfig();

const redis = new Redis({
  host: config.redisHost,
  port: config.redisPort,
  db: config.redisDb,
  password: config.redisPassword,
  tls: config.redisTls ? {} : undefined,
  lazyConnect: true // Connect on first use
});

// Handle Redis connection errors gracefully
redis.on('error', (err) => {
  console.warn('Redis connection error:', err.message);
});

const app = express();
app.disable("x-powered-by");

// Security headers
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"], // For inline styles in HTML
      scriptSrc: ["'self'"],
      imgSrc: ["'self'", "data:", "https:"],
      connectSrc: ["'self'"],
      fontSrc: ["'self'"],
      objectSrc: ["'none'"],
      mediaSrc: ["'self'"],
      frameSrc: ["'none'"],
    },
  },
  crossOriginEmbedderPolicy: false, // Allow embedding for docs
}));

app.use(compression());

const openApiCache: {
  parsed: OpenApiSpec | null;
  mtimeMs: number;
  loadedAt: string | null;
} = {
  parsed: null,
  mtimeMs: 0,
  loadedAt: null
};

const rateBucket = new Map<string, RateLimitBucket>();

function isCorsAllowed(origin: string | undefined): boolean {
  if (!origin) {
    return true;
  }

  if (config.corsOrigins.includes("*")) {
    return true;
  }

  return config.corsOrigins.includes(origin);
}

function cleanUpRateBucket(now: number): void {
  for (const [key, value] of rateBucket.entries()) {
    if (now - value.startedAt > config.proxyRateLimitWindowMs) {
      rateBucket.delete(key);
    }
  }
}

async function consumeRateLimit(ipAddress: string | undefined): Promise<boolean> {
  const now = Date.now();
  const key = `rate_limit:${ipAddress || "unknown"}`;

  try {
    const count = await redis.incr(key);
    if (count === 1) {
      // First request in window, set expiry
      await redis.pexpire(key, config.proxyRateLimitWindowMs);
    }
    return count <= config.proxyRateLimitMax;
  } catch (error) {
    // Fallback to in-memory if Redis fails
    console.warn('Redis rate limit failed, using in-memory fallback:', error);
    cleanUpRateBucket(now);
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
}

function buildOperations(spec: OpenApiSpec) {
  const operations: Array<{
    method: string;
    path: string;
    operationId: string | null;
    summary: string;
    tags: string[];
  }> = [];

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

function buildMeta(spec: OpenApiSpec): OpenApiMeta {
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

async function readOpenApiDocument(): Promise<OpenApiSpec> {
  const cacheKey = 'cache:openapi_spec';
  const mtimeKey = 'cache:openapi_mtime';

  try {
    // Check Redis cache first
    const cached = await redis.get(cacheKey);
    const cachedMtime = await redis.get(mtimeKey);

    const stats = await fs.stat(config.openApiPath);
    const currentMtime = stats.mtimeMs.toString();

    if (cached && cachedMtime === currentMtime) {
      openApiCache.parsed = JSON.parse(cached);
      openApiCache.mtimeMs = stats.mtimeMs;
      openApiCache.loadedAt = new Date().toISOString();
      return openApiCache.parsed!;
    }

    // Load from file
    const raw = await fs.readFile(config.openApiPath, "utf8");
    const parsed = YAML.parse(raw) as OpenApiSpec;

    // Cache in Redis
    await redis.setex(cacheKey, config.cacheOpenApiTtl, JSON.stringify(parsed));
    await redis.setex(mtimeKey, config.cacheOpenApiTtl, currentMtime);

    openApiCache.parsed = parsed;
    openApiCache.mtimeMs = stats.mtimeMs;
    openApiCache.loadedAt = new Date().toISOString();

    return parsed;
  } catch (error) {
    console.warn('Redis cache failed, using file-only mode:', error);
    // Fallback to file-only
    const stats = await fs.stat(config.openApiPath);

    if (openApiCache.parsed && openApiCache.mtimeMs === stats.mtimeMs) {
      return openApiCache.parsed;
    }

    const raw = await fs.readFile(config.openApiPath, "utf8");
    const parsed = YAML.parse(raw) as OpenApiSpec;

    openApiCache.parsed = parsed;
    openApiCache.mtimeMs = stats.mtimeMs;
    openApiCache.loadedAt = new Date().toISOString();

    return parsed;
  }
}

function jsonError(res: express.Response, status: number, message: string, details: string, requestId: string): express.Response {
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
    origin(origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) {
      if (isCorsAllowed(origin)) {
        callback(null, true);
        return;
      }
      callback(new Error(`CORS blocked for origin: ${origin}`));
    }
  })
);

app.use((req: express.Request, res: express.Response, next: express.NextFunction) => {
  const requestId = randomUUID();
  (res.locals as any).requestId = requestId;
  res.setHeader("x-request-id", requestId);
  next();
});

app.use(express.json({ limit: "3mb" }));
app.use(morgan(":method :url :status :response-time ms reqId=:res[x-request-id]"));

app.get("/health", async (_req: express.Request, res: express.Response) => {
  let openApiAvailable = false;
  let redisAvailable = false;

  try {
    await fs.access(config.openApiPath);
    openApiAvailable = true;
  } catch {
    openApiAvailable = false;
  }

  try {
    await redis.ping();
    redisAvailable = true;
  } catch {
    redisAvailable = false;
  }

  res.json({
    ok: true,
    service: "knowledge.smartrev-backend",
    now: new Date().toISOString(),
    openApiAvailable,
    proxyConfigured: Boolean(config.awsApiBaseUrl),
    redisAvailable
  });
});

app.get("/docs/openapi/:version?", async (_req: express.Request, res: express.Response, next: express.NextFunction) => {
  try {
    // For now, only support v1, but extensible for future versions
    const version = _req.params.version || 'v1';
    if (version !== 'v1') {
      return jsonError(res, 404, "API version not found", `Version ${version} is not available`, (res.locals as any).requestId);
    }

    const spec = await readOpenApiDocument();
    res.json(spec);
  } catch (error) {
    next(error);
  }
});

app.get("/docs/meta", async (_req: express.Request, res: express.Response, next: express.NextFunction) => {
  try {
    const spec = await readOpenApiDocument();
    res.json(buildMeta(spec));
  } catch (error) {
    next(error);
  }
});

app.get("/docs/tags", async (_req: express.Request, res: express.Response, next: express.NextFunction) => {
  try {
    const spec = await readOpenApiDocument();
    const operations = buildOperations(spec);

    const tags = operations.reduce((acc, operation) => {
      for (const tag of operation.tags) {
        acc[tag] = (acc[tag] || 0) + 1;
      }
      return acc;
    }, {} as Record<string, number>);

    const response = Object.entries(tags)
      .map(([tag, operationCount]) => ({ tag, operationCount }))
      .sort((a, b) => b.operationCount - a.operationCount || a.tag.localeCompare(b.tag));

    res.json({ tags: response });
  } catch (error) {
    next(error);
  }
});

app.get("/docs/tags/:tag/operations", async (req: express.Request, res: express.Response, next: express.NextFunction) => {
  try {
    const requestedTag = req.params.tag as string;
    const spec = await readOpenApiDocument();
    const operations = buildOperations(spec).filter((operation) =>
      (operation.tags as string[]).map((tag) => tag.toLowerCase()).includes(requestedTag.toLowerCase())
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

app.get("/docs/search", async (req: express.Request, res: express.Response, next: express.NextFunction) => {
  const schema = joi.object({
    query: joi.string().trim().max(100).optional(),
    tag: joi.string().trim().max(50).optional(),
  });

  const { error, value } = schema.validate(req.query);
  if (error) {
    return jsonError(res, 400, "Invalid query parameters", error.details[0].message, (res.locals as any).requestId);
  }

  const query = String(value.query || "").trim().toLowerCase();
  const tag = String(value.tag || "").trim().toLowerCase();

  try {
    const spec = await readOpenApiDocument();
    const operations = buildOperations(spec).filter((operation) => {
      const matchTag = !tag || (operation.tags as string[]).some((t) => t.toLowerCase() === tag);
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

app.get("/docs/script-api", async (_req: express.Request, res: express.Response, next: express.NextFunction) => {
  try {
    const scriptApiPath = path.resolve(process.cwd(), "src/data/script-api.json");
    const spec = await fs.readFile(scriptApiPath, "utf8");
    res.json(JSON.parse(spec));
  } catch (error) {
    next(error);
  }
});

app.all(["/proxy", "/proxy/*"], async (req: express.Request, res: express.Response) => {
  const requestId = (res.locals as any).requestId;

  if (!config.awsApiBaseUrl) {
    return jsonError(
      res,
      503,
      "Proxy is not configured",
      "Set AWS_API_BASE_URL to enable proxy forwarding",
      requestId
    );
  }

  if (!(await consumeRateLimit(req.ip))) {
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

  const requestHeaders: Record<string, string> = {};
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
    const authHeader = req.get("authorization");
    if (authHeader) {
      requestHeaders.authorization = authHeader;
    }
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
      if (FORWARDED_RESPONSE_HEADERS.includes(headerName.toLowerCase() as any)) {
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

app.post("/analytics/track", express.json({ limit: "1mb" }), (req: express.Request, res: express.Response) => {
  const requestId = (res.locals as any).requestId;

  // Basic validation
  const schema = joi.object({
    event: joi.string().required(),
    properties: joi.object().optional(),
    userId: joi.string().optional(),
    sessionId: joi.string().optional(),
    timestamp: joi.date().optional()
  });

  const { error } = schema.validate(req.body);
  if (error) {
    return jsonError(res, 400, "Invalid analytics data", error.details[0].message, requestId);
  }

  // In production, send to analytics service (e.g., Mixpanel, Google Analytics)
  console.log('Analytics event:', {
    ...req.body,
    ip: req.ip,
    userAgent: req.get('user-agent'),
    timestamp: new Date().toISOString()
  });

  res.json({ success: true });
});

// Error handling middleware (must be last)
app.use((err: Error, req: express.Request, res: express.Response, next: express.NextFunction) => {
  const requestId = (res.locals as any).requestId || "unknown";

  if (err instanceof Error && err.message.startsWith("CORS blocked")) {
    return jsonError(res, 403, "CORS blocked", err.message, requestId);
  }

  const details = err instanceof Error ? err.message : String(err);
  return jsonError(res, 500, "Internal server error", details, requestId);
});

// Start server (skip in test environment)
if (process.env.NODE_ENV !== "test") {
  app.listen(config.port, () => {
    console.log(`knowledge.smartrev-backend listening on http://localhost:${config.port}`);
    console.log(`openapi file: ${config.openApiPath}`);
  });

  // Graceful shutdown
  process.on('SIGTERM', async () => {
    console.log('SIGTERM received, shutting down gracefully...');
    await redis.quit();
    process.exit(0);
  });

  process.on('SIGINT', async () => {
    console.log('SIGINT received, shutting down gracefully...');
    await redis.quit();
    process.exit(0);
  });
}

export default app;