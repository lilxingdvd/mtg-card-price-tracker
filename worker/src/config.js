
const ALLOWED_ORIGINS = new Set([
  "https://lilxingdvd.github.io"
]);

const ALLOWED_METHODS = "GET, POST, DELETE, OPTIONS";
const ALLOWED_HEADERS = "Authorization, Content-Type, apikey";

export function applyCors(request, response) {
  const origin = request.headers.get("Origin");
  const headers = new Headers(response.headers);

  headers.set("Vary", "Origin");

  // Handle browser preflight requests.
  if (request.method.toUpperCase() === "OPTIONS") {
    if (!origin || !ALLOWED_ORIGINS.has(origin)) {
      return new Response(null, {
        status: 403,
        headers
      });
    }

    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Methods", ALLOWED_METHODS);
    headers.set("Access-Control-Allow-Headers", ALLOWED_HEADERS);
    headers.set("Access-Control-Max-Age", "600");

    return new Response(null, {
      status: 204,
      headers
    });
  }

  // Add CORS headers only for the trusted website.
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Methods", ALLOWED_METHODS);
    headers.set("Access-Control-Allow-Headers", ALLOWED_HEADERS);
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}
