
import { jsonResponse } from "./response.js";
import { handleHealth } from "./routes/health.js";
import { handleCards } from "./routes/cards.js";
import { handleCardDetail } from "./routes/card-detail.js";
import { handlePrintingDetail } from "./routes/printings.js";

export async function handleRequest(request, env, ctx) {
  const url = new URL(request.url);
  const method = request.method.toUpperCase();
  const path = url.pathname.replace(/\/+$/, "") || "/";

  if (path === "/health") {
    if (method !== "GET") {
      return jsonResponse({
        success: false,
        error: {
          code: "METHOD_NOT_ALLOWED",
          message: "Only GET is allowed."
        }
      }, 405, { Allow: "GET" });
    }

    return handleHealth(request, env);
  }

  if (path === "/api/cards") {
    if (method !== "GET") {
      return jsonResponse({
        success: false,
        error: {
          code: "METHOD_NOT_ALLOWED",
          message: "Only GET is allowed."
        }
      }, 405, { Allow: "GET" });
    }

    return handleCards(request, env);
  }

  const cardMatch = path.match(/^\/api\/cards\/([^/]+)$/);

  if (cardMatch) {
    if (method !== "GET") {
      return jsonResponse({
        success: false,
        error: {
          code: "METHOD_NOT_ALLOWED",
          message: "Only GET is allowed."
        }
      }, 405, { Allow: "GET" });
    }

    return handleCardDetail(request, env, cardMatch[1]);
  }

  const printingMatch = path.match(
    /^\/api\/printings\/([^/]+)$/
  );

  if (printingMatch) {
    if (method !== "GET") {
      return jsonResponse({
        success: false,
        error: {
          code: "METHOD_NOT_ALLOWED",
          message: "Only GET is allowed."
        }
      }, 405, { Allow: "GET" });
    }

    return handlePrintingDetail(
      request,
      env,
      printingMatch[1]
    );
  }

  if (path.startsWith("/api/")) {
    return jsonResponse({
      success: false,
      error: {
        code: "NOT_IMPLEMENTED",
        message: "This API endpoint is not available yet."
      }
    }, 501);
  }

  return jsonResponse({
    success: false,
    error: {
      code: "NOT_FOUND",
      message: "The requested endpoint does not exist."
    }
  }, 404);
}
