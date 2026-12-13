// Fulcrum Demo E-Commerce — Checkout & Orders Microservice (Node 20 stdlib only)
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const path = require("node:path");

// fulcrum-config-guard: validate signingProfile & enforce circuit breaker defaults
function loadGatewayConfig() {
  const safeDefaults = { signingProfile: "v2-prod", circuitBreakerEnabled: true, fallbackMode: "graceful-queue", timeoutMs: 2500 };
  try {
    const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, "payment-config.json"), "utf8"));
    if (!cfg.signingProfile || String(cfg.signingProfile).includes("missing")) {
      cfg.signingProfile = safeDefaults.signingProfile;
    }
    if (cfg.circuitBreakerEnabled === false) {
      cfg.circuitBreakerEnabled = true;
    }
    if (!cfg.timeoutMs || Number(cfg.timeoutMs) < 500) {
      cfg.timeoutMs = safeDefaults.timeoutMs;
    }
    return { ...safeDefaults, ...cfg };
  } catch {
    return safeDefaults;
  }
}

const PORT = Number(process.env.PORT || 4000);
const REDIS_HOST = process.env.REDIS_HOST || "redis";
const REDIS_PORT = Number(process.env.REDIS_PORT || 6379);
const VERSION = process.env.APP_VERSION || "v2.4.1";

let faultMode = process.env.INITIAL_FAULT || "healthy"; // healthy | http_500 | db_timeout | bad_config
const recentLogs = [];

// Rolling 10-second metric buckets (10 buckets = 100s live window) for checkout-api & downstream redis.
const BUCKET_SEC = 10;
const NUM_BUCKETS = 10;
const checkoutBuckets = new Map();
const redisBuckets = new Map();

function bucketKey(tsMs = Date.now()) {
  return Math.floor(tsMs / (BUCKET_SEC * 1000)) * BUCKET_SEC;
}

function recordBucket(map, latencyMs, isErr) {
  const k = bucketKey();
  let b = map.get(k);
  if (!b) {
    b = { ts: k, reqs: 0, errs: 0, lats: [] };
    map.set(k, b);
    if (map.size > NUM_BUCKETS + 4) {
      const oldest = Math.min(...map.keys());
      map.delete(oldest);
    }
  }
  b.reqs += 1;
  if (isErr) b.errs += 1;
  b.lats.push(latencyMs);
}

function summarizeBuckets(map) {
  const nowK = bucketKey();
  const series = [];
  for (let i = NUM_BUCKETS - 1; i >= 0; i--) {
    const k = nowK - i * BUCKET_SEC;
    const b = map.get(k);
    if (!b || b.reqs === 0) {
      series.push({ ts: new Date(k * 1000).toISOString(), rps: 0, error_pct: 0, p95_ms: 0, requests: 0, errors: 0 });
      continue;
    }
    const sorted = [...b.lats].sort((a, c) => a - c);
    const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
    series.push({
      ts: new Date(k * 1000).toISOString(),
      rps: Number((b.reqs / BUCKET_SEC).toFixed(2)),
      error_pct: Number(((b.errs / b.reqs) * 100).toFixed(1)),
      p95_ms: Math.round(p95),
      requests: b.reqs,
      errors: b.errs,
    });
  }
  return series;
}

function logLine(level, msg, extra = "") {
  const line = `${new Date().toISOString()} [${level}] checkout-api(${VERSION}): ${msg}${extra ? " " + extra : ""}`;
  recentLogs.push(line);
  if (recentLogs.length > 50) recentLogs.shift();
  if (level === "ERROR" || level === "FATAL") {
    console.error(line);
  } else {
    console.log(line);
  }
}

function redisCommand(cmdParts, timeoutMs = 1200) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const sock = net.createConnection({ host: REDIS_HOST, port: REDIS_PORT });
    sock.setTimeout(timeoutMs);
    let data = "";
    const encoded =
      `*${cmdParts.length}\r\n` +
      cmdParts.map((p) => `$${Buffer.byteLength(p)}\r\n${p}\r\n`).join("");
    sock.on("connect", () => sock.write(encoded));
    sock.on("data", (chunk) => {
      data += chunk.toString("utf8");
      if (data.includes("\r\n")) {
        sock.end();
        recordBucket(redisBuckets, Math.max(1, Date.now() - started), false);
        resolve(data.trim());
      }
    });
    sock.on("timeout", () => {
      sock.destroy();
      const err = new Error(`ETIMEDOUT connecting to redis://${REDIS_HOST}:${REDIS_PORT}`);
      recordBucket(redisBuckets, Math.max(1, Date.now() - started), true);
      reject(err);
    });
    sock.on("error", (err) => {
      sock.destroy();
      recordBucket(redisBuckets, Math.max(1, Date.now() - started), true);
      reject(err);
    });
  });
}

const PRODUCTS = [
  { id: "sku-node-pro", name: "Edge Compute Mesh Node", price: 149, stock: 18, category: "Infrastructure" },
  { id: "sku-telemetry-kit", name: "OpenTelemetry Collector Appliance", price: 89, stock: 34, category: "Observability" },
  { id: "sku-gitops-runner", name: "Canary Rollback Controller", price: 199, stock: 9, category: "Delivery" },
  { id: "sku-sentinel-key", name: "Hardware Approval Yubi-Gate", price: 65, stock: 42, category: "Security" }
];

function sendJSON(res, code, body) {
  res.writeHead(code, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type"
  });
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        resolve({});
      }
    });
  });
}

const server = http.createServer(async (req, res) => {
  const reqStart = Date.now();
  const origEnd = res.end.bind(res);
  const url = (req.url || "/").split("?")[0];
  res.end = (...args) => {
    if (!url.startsWith("/admin/")) {
      recordBucket(checkoutBuckets, Math.max(1, Date.now() - reqStart), res.statusCode >= 500);
    }
    return origEnd(...args);
  };
  if (req.method === "OPTIONS") {
    res.writeHead(204, { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" });
    return res.end();
  }

  if (url === "/health" && req.method === "GET") {
    let redisOk = false;
    let redisErr = "";
    try {
      const pong = await redisCommand(["PING"]);
      redisOk = pong.includes("PONG");
    } catch (e) {
      redisErr = e.message;
    }

    if (faultMode !== "healthy") {
      logLine("ERROR", `Healthcheck failing under injected fault=${faultMode}`, redisErr);
      return sendJSON(res, 503, {
        status: "degraded",
        service: "checkout-api",
        version: VERSION,
        fault_mode: faultMode,
        redis_ok: redisOk,
        error: `Injected fault active (${faultMode}): checkout pipeline returning HTTP 500/503`
      });
    }
    if (!redisOk) {
      logLine("ERROR", `Redis dependency unreachable at ${REDIS_HOST}:${REDIS_PORT}`, redisErr);
      return sendJSON(res, 503, {
        status: "degraded",
        service: "checkout-api",
        version: VERSION,
        fault_mode: "redis_unreachable",
        redis_ok: false,
        error: redisErr || "Redis connection refused"
      });
    }

    return sendJSON(res, 200, {
      status: "ok",
      service: "checkout-api",
      version: VERSION,
      fault_mode: faultMode,
      redis_ok: true
    });
  }

  if (url === "/products" && req.method === "GET") {
    return sendJSON(res, 200, { products: PRODUCTS, fault_mode: faultMode });
  }

  if (url === "/checkout" && req.method === "POST") {
    const body = await readBody(req);
    const cfg = loadGatewayConfig();
    if (faultMode === "http_500") {
      logLine("ERROR", `POST /checkout 500 Internal Server Error: PaymentGatewayClient.authorize() failed (signingProfile=${cfg.signingProfile}, circuitBreaker=${cfg.circuitBreakerEnabled})`);
      return sendJSON(res, 500, {
        ok: false,
        error: `PaymentGatewayClient.authorize() failed (signingProfile=${cfg.signingProfile}, circuitBreaker=${cfg.circuitBreakerEnabled}, fault=http_500)`,
      });
    }
    if (faultMode === "db_timeout") {
      logLine("ERROR", `POST /checkout 504 Gateway Timeout: ledger lock wait timeout exceeded (timeoutMs=${cfg.timeoutMs})`);
      return sendJSON(res, 504, { ok: false, error: `Ledger lock wait timeout exceeded (${cfg.timeoutMs}ms, fault=db_timeout)` });
    }
    if (faultMode === "bad_config") {
      logLine("ERROR", `POST /checkout 502 Bad Gateway: invalid CHECKOUT_SIGNING_PROFILE='${cfg.signingProfile}'`);
      return sendJSON(res, 502, { ok: false, error: `Invalid signingProfile='${cfg.signingProfile}' in deployment config (circuitBreaker=${cfg.circuitBreakerEnabled})` });
    }

    let orderSeq = Date.now() % 100000;
    try {
      const incrResp = await redisCommand(["INCR", "fulcrum:orders"]);
      const parsed = Number(incrResp.replace(/^:/, ""));
      if (!Number.isNaN(parsed) && parsed > 0) orderSeq = parsed;
    } catch (e) {
      logLine("ERROR", `Order persist failed: Redis unavailable (${e.message})`);
      return sendJSON(res, 503, { ok: false, error: `Cart session store unreachable: ${e.message}` });
    }

    const orderId = `ORD-${String(orderSeq).padStart(4, "0")}`;
    logLine("INFO", `Order ${orderId} processed`, `items=${(body.items || []).length}`);
    return sendJSON(res, 200, { ok: true, order_id: orderId, status: "confirmed", version: VERSION });
  }

  if (url === "/admin/fault" && req.method === "POST") {
    const body = await readBody(req);
    const next = String(body.mode || "healthy");
    if (next === "crash") {
      logLine("FATAL", "Simulated unhandled exception SIGKILL/crash in checkout-api worker! Exiting with code 137.");
      sendJSON(res, 200, { ok: true, mode: "crashing" });
      setTimeout(() => process.exit(137), 120);
      return;
    }
    faultMode = next;
    logLine(next === "healthy" ? "INFO" : "ERROR", `Fault mode switched to '${faultMode}'`);
    return sendJSON(res, 200, { ok: true, fault_mode: faultMode });
  }

  if (url === "/admin/logs" && req.method === "GET") {
    return sendJSON(res, 200, { logs: recentLogs });
  }

  if (url === "/admin/metrics" && req.method === "GET") {
    return sendJSON(res, 200, {
      service: "fulcrum-checkout-api",
      fault_mode: faultMode,
      buckets: summarizeBuckets(checkoutBuckets),
      redis_buckets: summarizeBuckets(redisBuckets),
    });
  }

  sendJSON(res, 404, { error: "not found" });
});

server.listen(PORT, "0.0.0.0", () => {
  logLine("INFO", `listening on 0.0.0.0:${PORT} (redis=${REDIS_HOST}:${REDIS_PORT}, fault=${faultMode})`);
});
