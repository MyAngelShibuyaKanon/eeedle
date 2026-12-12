#!/usr/bin/env node
/**
 * Loopback-only local content dev server for EEEdle.
 * Replaces `npx serve --cors` to prevent:
 *   - LAN (0.0.0.0) exposure of local files and _generator-config.json
 *   - Wildcard CORS (*) allowing arbitrary websites to read local content
 *   - Directory listing disclosure
 *   - Path traversal / symlink escape outside the configured root directory
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
let rootArg = "";
let port = 4000;
let allowedOrigins = new Set(["http://localhost:4321", "http://127.0.0.1:4321"]);

for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === "--port" || a === "-p") {
    port = parseInt(args[++i], 10);
  } else if (a === "--allow-origin") {
    allowedOrigins = new Set(
      (args[++i] || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    );
  } else if (!a.startsWith("-")) {
    rootArg = a;
  }
}

if (!rootArg || Number.isNaN(port) || port < 1 || port > 65535) {
  console.error("Usage: node scripts/dev-content-server.mjs <dir> --port <port> [--allow-origin <origins>]");
  process.exit(1);
}

const ROOT_DIR = fs.realpathSync(path.resolve(process.cwd(), rootArg));
const BLOCKED_BASENAMES = new Set(["_generator-config.json"]);

const MIME_TYPES = {
  ".json": "application/json; charset=utf-8",
  ".mdx": "text/markdown; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".svg": "image/svg+xml; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".pdf": "application/pdf",
  ".txt": "text/plain; charset=utf-8",
};

function setCommonHeaders(req, res) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "no-store");
  const origin = req.headers.origin;
  if (origin && allowedOrigins.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
  }
}

const server = http.createServer((req, res) => {
  setCommonHeaders(req, res);

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Method Not Allowed");
    return;
  }

  let pathname;
  try {
    const parsed = new URL(req.url || "/", `http://127.0.0.1:${port}`);
    pathname = decodeURIComponent(parsed.pathname);
  } catch {
    res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Bad Request");
    return;
  }

  if (pathname.includes("\0") || pathname.includes("\\")) {
    res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Bad Request");
    return;
  }

  const segments = pathname.split("/").filter(Boolean);
  if (
    segments.length === 0 ||
    segments.some((s) => s === "." || s === ".." || s.startsWith(".") || BLOCKED_BASENAMES.has(s))
  ) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not Found");
    return;
  }

  const candidate = path.resolve(ROOT_DIR, ...segments);
  if (!candidate.startsWith(ROOT_DIR + path.sep)) {
    res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Forbidden");
    return;
  }

  let realTarget;
  try {
    realTarget = fs.realpathSync(candidate);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not Found");
    return;
  }

  if (!realTarget.startsWith(ROOT_DIR + path.sep)) {
    res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Forbidden");
    return;
  }

  let stat;
  try {
    stat = fs.statSync(realTarget);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not Found");
    return;
  }

  if (!stat.isFile()) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not Found");
    return;
  }

  const ext = path.extname(realTarget).toLowerCase();
  const contentType = MIME_TYPES[ext] || "application/octet-stream";
  res.writeHead(200, {
    "Content-Type": contentType,
    "Content-Length": String(stat.size),
  });

  if (req.method === "HEAD") {
    res.end();
    return;
  }

  const stream = fs.createReadStream(realTarget);
  stream.on("error", () => {
    if (!res.headersSent) res.writeHead(500);
    res.end();
  });
  stream.pipe(res);
});

server.listen(port, "127.0.0.1", () => {
  console.log(`🔒 Local content server listening on http://127.0.0.1:${port} (root: ${path.relative(process.cwd(), ROOT_DIR) || "."})`);
});
