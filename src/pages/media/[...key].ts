export const prerender = false;

import type { APIRoute } from "astro";
import { isSafeSlug } from "@quertzpage/ui";
import { getPracticeBucket } from "../../lib/content";

const ALLOWED_MEDIA_MIME: Record<string, string> = {
  ".svg": "image/svg+xml; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
};

const BLOCKED_NAMES = new Set([
  "_generator-config.json",
  "_sync-practice-state.json",
  "_sync-state.json",
  "_courses.json",
  "_manifest.json",
  "_index.json",
]);

interface ValidatedAsset {
  r2Key: string;
  ext: string;
  contentType: string;
  cacheControl: string;
}

/**
 * Strictly validates that the requested path is a public EEEdle media asset
 * under `<course>/assets/...` with an allowlisted binary/SVG extension.
 * Never exposes JSON data, generator config, sync state, or arbitrary bucket keys.
 */
function validateMediaKey(rawKey: string | undefined): ValidatedAsset | null {
  if (!rawKey || rawKey.length > 512) return null;
  if (rawKey.includes("\0") || rawKey.includes("\\")) return null;

  const segments = rawKey.split("/").filter(Boolean);
  // Minimum shape: <course>/assets/<file> or <course>/assets/<subdir>/<file>
  if (segments.length < 3 || segments.length > 6) return null;
  if (segments[1] !== "assets") return null;

  for (const seg of segments) {
    if (seg.startsWith(".") || BLOCKED_NAMES.has(seg) || !isSafeSlug(seg)) {
      return null;
    }
  }

  const fileName = segments[segments.length - 1];
  const dotIdx = fileName.lastIndexOf(".");
  if (dotIdx <= 0) return null;
  const ext = fileName.slice(dotIdx).toLowerCase();
  const contentType = Object.prototype.hasOwnProperty.call(ALLOWED_MEDIA_MIME, ext)
    ? ALLOWED_MEDIA_MIME[ext]
    : undefined;
  if (!contentType) return null;

  const r2Key = segments.join("/");
  let cacheControl = "public, max-age=86400, stale-while-revalidate=604800";
  if (segments[2] === "circuits" && ext === ".svg") {
    cacheControl = "public, max-age=31536000, immutable";
  } else if (segments[2] === "og" && ext === ".png") {
    cacheControl = "public, max-age=604800, stale-while-revalidate=2592000";
  }

  return { r2Key, ext, contentType, cacheControl };
}

function buildHeaders(asset: ValidatedAsset, etag?: string, size?: number): Headers {
  const headers = new Headers();
  headers.set("Content-Type", asset.contentType);
  headers.set("Cache-Control", asset.cacheControl);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Cross-Origin-Resource-Policy", "cross-origin");
  if (etag) headers.set("ETag", etag);
  if (typeof size === "number" && Number.isFinite(size) && size >= 0) {
    headers.set("Content-Length", String(size));
  }
  if (asset.ext === ".svg") {
    // Prevent script execution if a compiled SVG is opened directly in a browser tab
    headers.set("Content-Security-Policy", "default-src 'none'; sandbox");
  }
  return headers;
}

function etagMatches(ifNoneMatch: string | null, httpEtag: string | undefined): boolean {
  if (!ifNoneMatch || !httpEtag) return false;
  const normalize = (t: string) => t.trim().replace(/^W\//i, "");
  const target = normalize(httpEtag);
  return ifNoneMatch
    .split(",")
    .map(normalize)
    .some((tag) => tag === "*" || tag === target);
}

function buildEdgeCacheKey(requestUrl: URL): Request {
  const cleanUrl = new URL(requestUrl.pathname, requestUrl.origin);
  const v = requestUrl.searchParams.get("v");
  if (v && /^[0-9a-f]{6,16}$/i.test(v)) {
    cleanUrl.searchParams.set("v", v);
  }
  return new Request(cleanUrl.href, { method: "GET" });
}

function getEdgeCache(): Cache | null {
  const g = globalThis as unknown as { caches?: { default?: Cache } };
  return g.caches?.default ?? null;
}

async function handleRead(request: Request, rawKey: string | undefined, headOnly: boolean): Promise<Response> {
  const asset = validateMediaKey(rawKey);
  if (!asset) {
    return new Response("Not Found", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  }

  const bucket = getPracticeBucket();
  if (!bucket) {
    return new Response("Media storage unavailable", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  }

  const reqUrl = new URL(request.url);
  const edgeCache = getEdgeCache();
  const cacheKey = edgeCache ? buildEdgeCacheKey(reqUrl) : null;

  if (edgeCache && cacheKey) {
    const cached = await edgeCache.match(cacheKey);
    if (cached) {
      if (etagMatches(request.headers.get("if-none-match"), cached.headers.get("etag") ?? undefined)) {
        return new Response(null, { status: 304, headers: cached.headers });
      }
      if (headOnly) {
        return new Response(null, { status: cached.status, headers: cached.headers });
      }
      return cached;
    }
  }

  if (headOnly) {
    const headObj = await bucket.head(asset.r2Key);
    if (!headObj) {
      return new Response(null, {
        status: 404,
        headers: { "Cache-Control": "public, max-age=30" },
      });
    }
    const headers = buildHeaders(asset, headObj.httpEtag, headObj.size);
    if (etagMatches(request.headers.get("if-none-match"), headObj.httpEtag)) {
      return new Response(null, { status: 304, headers });
    }
    return new Response(null, { status: 200, headers });
  }

  const obj = await bucket.get(asset.r2Key);
  if (!obj) {
    return new Response("Not Found", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=30" },
    });
  }

  const headers = buildHeaders(asset, obj.httpEtag, obj.size);
  if (etagMatches(request.headers.get("if-none-match"), obj.httpEtag)) {
    return new Response(null, { status: 304, headers });
  }

  const response = new Response(obj.body, { status: 200, headers });

  if (edgeCache && cacheKey) {
    try {
      await edgeCache.put(cacheKey, response.clone());
    } catch {
      // Ignore edge cache write failures
    }
  }

  return response;
}

export const GET: APIRoute = async ({ request, params }) => handleRead(request, params.key, false);

export const HEAD: APIRoute = async ({ request, params }) => handleRead(request, params.key, true);

export const ALL: APIRoute = async () =>
  new Response("Method Not Allowed", {
    status: 405,
    headers: {
      Allow: "GET, HEAD",
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
