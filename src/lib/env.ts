/**
 * Centralized environment variables and base URL helpers.
 */

export const env = {
  NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL || "",
};

/**
 * Resolves the public base URL without a trailing slash.
 * Prefers NEXT_PUBLIC_APP_URL, falling back to reverse-proxy request headers.
 */
export function getBaseUrl(req?: Request): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, "");
  }

  if (req) {
    const forwardedProto = req.headers
      .get("x-forwarded-proto")
      ?.split(",")[0]
      ?.trim();
    const forwardedHost = req.headers
      .get("x-forwarded-host")
      ?.split(",")[0]
      ?.trim();
    const host = forwardedHost || req.headers.get("host")?.trim();

    if (host) {
      const proto =
        forwardedProto || (req.url.startsWith("https://") ? "https" : "http");
      return `${proto}://${host}`.replace(/\/+$/, "");
    }

    try {
      return new URL(req.url).origin.replace(/\/+$/, "");
    } catch {
      // ignore invalid URL
    }
  }

  return "http://localhost:3000";
}
