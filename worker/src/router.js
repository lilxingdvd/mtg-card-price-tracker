
import { jsonResponse } from "./response.js";
import { handleHealth } from "./routes/health.js";
import { handleCards } from "./routes/cards.js";

export async function handleRequest(request, env, ctx) {
  const url = new URL(request.url);
  const method = request.method.toUpperCase();
  const path = url.pathname.replace(/\/+$/, "") || "/";

  // Health Check
  if (path === "/health") {
    if (method !== "GET") {
      return jsonResponse({
        success: false,
        error: {
          code: "METHOD_NOT_ALLOWED",
          message: "Only GET is allowed."
        }
      }, 405, {
        "Allow": "GET"
      });
    }

    return handleHealth(request, env);
  }

  // Public Card Search
  if (path === "/api/cards") {
    if (method !== "GET") {
      return jsonResponse({
        success: false,
        error: {
          code: "METHOD_NOT_ALLOWED",
          message: "Only GET is allowed."
        }
      }, 405, {
        "Allow": "GET"
      });
    }

    return handleCards(request, env);
  }

  // API routes not implemented yet
  if (path.startsWith("/api/")) {
    return jsonResponse({
      success: false,
      error: {
        code: "NOT_IMPLEMENTED",
        message: "This API endpoint is not available yet."
      }
    }, 501);
  }

  // Unknown route
  return jsonResponse({
    success: false,
    error: {
      code: "NOT_FOUND",
      message: "The requested endpoint does not exist."
    }
  }, 404);
}
