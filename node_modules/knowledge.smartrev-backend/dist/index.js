"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const cors_1 = __importDefault(require("cors"));
const dotenv_1 = __importDefault(require("dotenv"));
const express_1 = __importDefault(require("express"));
const promises_1 = __importDefault(require("node:fs/promises"));
const node_path_1 = __importDefault(require("node:path"));
const node_crypto_1 = require("node:crypto");
const morgan_1 = __importDefault(require("morgan"));
const yaml_1 = __importDefault(require("yaml"));
const ioredis_1 = __importDefault(require("ioredis"));
const helmet_1 = __importDefault(require("helmet"));
const compression_1 = __importDefault(require("compression"));
const joi_1 = __importDefault(require("joi"));
dotenv_1.default.config();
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
    const openApiPath = node_path_1.default.resolve(process.cwd(), process.env.OPENAPI_FILE || "../openapi/smartrev.v1.yaml");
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
const redis = new ioredis_1.default({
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
const app = (0, express_1.default)();
app.disable("x-powered-by");
// Security headers
app.use((0, helmet_1.default)({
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
app.use((0, compression_1.default)());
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
async function consumeRateLimit(ipAddress) {
    const now = Date.now();
    const key = `rate_limit:${ipAddress || "unknown"}`;
    try {
        const count = await redis.incr(key);
        if (count === 1) {
            // First request in window, set expiry
            await redis.pexpire(key, config.proxyRateLimitWindowMs);
        }
        return count <= config.proxyRateLimitMax;
    }
    catch (error) {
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
    const cacheKey = 'cache:openapi_spec';
    const mtimeKey = 'cache:openapi_mtime';
    try {
        // Check Redis cache first
        const cached = await redis.get(cacheKey);
        const cachedMtime = await redis.get(mtimeKey);
        const stats = await promises_1.default.stat(config.openApiPath);
        const currentMtime = stats.mtimeMs.toString();
        if (cached && cachedMtime === currentMtime) {
            openApiCache.parsed = JSON.parse(cached);
            openApiCache.mtimeMs = stats.mtimeMs;
            openApiCache.loadedAt = new Date().toISOString();
            return openApiCache.parsed;
        }
        // Load from file
        const raw = await promises_1.default.readFile(config.openApiPath, "utf8");
        const parsed = yaml_1.default.parse(raw);
        // Cache in Redis
        await redis.setex(cacheKey, config.cacheOpenApiTtl, JSON.stringify(parsed));
        await redis.setex(mtimeKey, config.cacheOpenApiTtl, currentMtime);
        openApiCache.parsed = parsed;
        openApiCache.mtimeMs = stats.mtimeMs;
        openApiCache.loadedAt = new Date().toISOString();
        return parsed;
    }
    catch (error) {
        console.warn('Redis cache failed, using file-only mode:', error);
        // Fallback to file-only
        const stats = await promises_1.default.stat(config.openApiPath);
        if (openApiCache.parsed && openApiCache.mtimeMs === stats.mtimeMs) {
            return openApiCache.parsed;
        }
        const raw = await promises_1.default.readFile(config.openApiPath, "utf8");
        const parsed = yaml_1.default.parse(raw);
        openApiCache.parsed = parsed;
        openApiCache.mtimeMs = stats.mtimeMs;
        openApiCache.loadedAt = new Date().toISOString();
        return parsed;
    }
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
app.use((0, cors_1.default)({
    origin(origin, callback) {
        if (isCorsAllowed(origin)) {
            callback(null, true);
            return;
        }
        callback(new Error(`CORS blocked for origin: ${origin}`));
    }
}));
app.use((req, res, next) => {
    const requestId = (0, node_crypto_1.randomUUID)();
    res.locals.requestId = requestId;
    res.setHeader("x-request-id", requestId);
    next();
});
app.use(express_1.default.json({ limit: "3mb" }));
app.use((0, morgan_1.default)(":method :url :status :response-time ms reqId=:res[x-request-id]"));
app.get("/health", async (_req, res) => {
    let openApiAvailable = false;
    let redisAvailable = false;
    try {
        await promises_1.default.access(config.openApiPath);
        openApiAvailable = true;
    }
    catch {
        openApiAvailable = false;
    }
    try {
        await redis.ping();
        redisAvailable = true;
    }
    catch {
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
app.get("/docs/openapi/:version?", async (_req, res, next) => {
    try {
        // For now, only support v1, but extensible for future versions
        const version = _req.params.version || 'v1';
        if (version !== 'v1') {
            return jsonError(res, 404, "API version not found", `Version ${version} is not available`, res.locals.requestId);
        }
        const spec = await readOpenApiDocument();
        res.json(spec);
    }
    catch (error) {
        next(error);
    }
});
app.get("/docs/meta", async (_req, res, next) => {
    try {
        const spec = await readOpenApiDocument();
        res.json(buildMeta(spec));
    }
    catch (error) {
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
    }
    catch (error) {
        next(error);
    }
});
app.get("/docs/tags/:tag/operations", async (req, res, next) => {
    try {
        const requestedTag = req.params.tag;
        const spec = await readOpenApiDocument();
        const operations = buildOperations(spec).filter((operation) => operation.tags.map((tag) => tag.toLowerCase()).includes(requestedTag.toLowerCase()));
        res.json({
            tag: requestedTag,
            count: operations.length,
            operations
        });
    }
    catch (error) {
        next(error);
    }
});
app.get("/docs/search", async (req, res, next) => {
    const schema = joi_1.default.object({
        query: joi_1.default.string().trim().max(100).optional(),
        tag: joi_1.default.string().trim().max(50).optional(),
    });
    const { error, value } = schema.validate(req.query);
    if (error) {
        return jsonError(res, 400, "Invalid query parameters", error.details[0].message, res.locals.requestId);
    }
    const query = String(value.query || "").trim().toLowerCase();
    const tag = String(value.tag || "").trim().toLowerCase();
    try {
        const spec = await readOpenApiDocument();
        const operations = buildOperations(spec).filter((operation) => {
            const matchTag = !tag || operation.tags.some((t) => t.toLowerCase() === tag);
            const matchQuery = !query ||
                [operation.path, operation.method, operation.summary, operation.operationId || ""]
                    .join(" ")
                    .toLowerCase()
                    .includes(query);
            return matchTag && matchQuery;
        });
        res.json({ count: operations.length, operations });
    }
    catch (error) {
        next(error);
    }
});
app.all(["/proxy", "/proxy/*"], async (req, res) => {
    const requestId = res.locals.requestId;
    if (!config.awsApiBaseUrl) {
        return jsonError(res, 503, "Proxy is not configured", "Set AWS_API_BASE_URL to enable proxy forwarding", requestId);
    }
    if (!(await consumeRateLimit(req.ip))) {
        return jsonError(res, 429, "Rate limit exceeded", `Max ${config.proxyRateLimitMax} requests per ${config.proxyRateLimitWindowMs}ms`, requestId);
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
        return jsonError(res, 403, "Path not allowed", `Only paths starting with ${config.allowedProxyPrefix} can be proxied`, requestId);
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
    }
    else if (config.allowClientAuthHeader && req.get("authorization")) {
        const authHeader = req.get("authorization");
        if (authHeader) {
            requestHeaders.authorization = authHeader;
        }
    }
    const hasBody = !["GET", "HEAD"].includes(method);
    const shouldForwardBody = hasBody &&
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
    }
    catch (error) {
        const isAbort = error instanceof Error && error.name === "AbortError";
        const status = isAbort ? 504 : 502;
        const details = isAbort
            ? `Request timed out after ${config.proxyTimeoutMs}ms`
            : error instanceof Error
                ? error.message
                : String(error);
        return jsonError(res, status, "Proxy request failed", details, requestId);
    }
    finally {
        clearTimeout(timeoutHandle);
    }
});
app.post("/analytics/track", express_1.default.json({ limit: "1mb" }), (req, res) => {
    const requestId = res.locals.requestId;
    // Basic validation
    const schema = joi_1.default.object({
        event: joi_1.default.string().required(),
        properties: joi_1.default.object().optional(),
        userId: joi_1.default.string().optional(),
        sessionId: joi_1.default.string().optional(),
        timestamp: joi_1.default.date().optional()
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
app.use((err, req, res, next) => {
    const requestId = res.locals.requestId || "unknown";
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
exports.default = app;
