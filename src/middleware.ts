import { defineMiddleware } from "astro:middleware";
import { getContentBase } from "./lib/content";

function getOrigin(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.origin;
    }
  } catch {
    // Ignore invalid URL
  }
  return null;
}

function buildCsp(contentOrigin: string | null, isDev: boolean): string {
  const contentSrc = contentOrigin ? ` ${contentOrigin}` : "";
  const devConnect = isDev ? " ws: wss: http://localhost:* http://127.0.0.1:*" : "";
  const directives = [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdn.jsdelivr.net",
    "font-src 'self' https://fonts.gstatic.com https://cdn.jsdelivr.net",
    `img-src 'self' data: blob:${contentSrc}`,
    `media-src 'self'${contentSrc}`,
    `connect-src 'self'${contentSrc}${devConnect}`,
  ];
  return directives.join("; ");
}

export const onRequest = defineMiddleware(async (context, next) => {
  const response = await next();
  const headers = new Headers(response.headers);

  const contentOrigin = getOrigin(getContentBase());
  if (!headers.has("Content-Security-Policy")) {
    headers.set("Content-Security-Policy", buildCsp(contentOrigin, import.meta.env.DEV));
  }
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()");
  headers.set("Cross-Origin-Opener-Policy", "same-origin");

  if (context.url.protocol === "https:") {
    headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }

  const contentType = headers.get("Content-Type") || "";
  if (
    !import.meta.env.DEV &&
    response.status === 200 &&
    contentType.includes("text/html") &&
    !headers.has("Cache-Control")
  ) {
    headers.set("Cache-Control", "public, max-age=60, s-maxage=300, stale-while-revalidate=3600");
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
});
