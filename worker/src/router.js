
import { jsonResponse } from "./response.js";
import { handleHealth } from "./routes/health.js";

export async function handleRequest(request, env, ctx) {
  const url = new URL(request.url);
  const method = request.method.toUpperCase();
  const path = url.pathname.replace(/\/+$/, "") || "/";

  // Health check
  if (path === "/health" && method === "GET") {
    return handleHealth(request, env);
  }

  // API routes will be registered here.
  if (path.startsWith("/api/")) {
    return jsonResponse(
      {
        error: "not_implemented",
        message: "This API endpoint is not available yet."
      },
      501
    );
  }

  // Unknown routes
  return jsonResponse(
    {
      error: "not_found",
      message: "The requested endpoint does not exist."
    },
    404
  );
}
