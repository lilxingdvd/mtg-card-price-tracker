
import { jsonResponse } from "./response.js";
import { handleHealth } from "./routes/health.js";
import { handleCards } from "./routes/cards.js";
import { handleCardDetail } from "./routes/card-detail.js";
import { handlePrintingDetail } from "./routes/printings.js";
import { handlePrices } from "./routes/prices.js";
import { handlePriceHistory } from "./routes/history.js";
import { handleWatchlist } from "./routes/watchlist.js";

function methodNotAllowed(allowed) {
  return jsonResponse({
    success: false,
    error: {
      code: "METHOD_NOT_ALLOWED",
      message: "The requested HTTP method is not allowed."
    }
  }, 405, { Allow: allowed });
}

export async function handleRequest(request, env, ctx) {
  const url = new URL(request.url);
  const method = request.method.toUpperCase();
  const path = url.pathname.replace(/\/+$/, "") || "/";

  if (path === "/health") {
    if (method !== "GET") return methodNotAllowed("GET");
    return handleHealth(request, env);
  }

  if (path === "/api/cards") {
    if (method !== "GET") return methodNotAllowed("GET");
    return handleCards(request, env);
  }

  const cardMatch = path.match(/^\/api\/cards\/([^/]+)$/);

  if (cardMatch) {
    if (method !== "GET") return methodNotAllowed("GET");
    return handleCardDetail(request, env, cardMatch[1]);
  }

  const printingMatch = path.match(
    /^\/api\/printings\/([^/]+)$/
  );

  if (printingMatch) {
    if (method !== "GET") return methodNotAllowed("GET");

    return handlePrintingDetail(
      request,
      env,
      printingMatch[1]
    );
  }

  const priceMatch = path.match(
    /^\/api\/prices\/([^/]+)$/
  );

  if (priceMatch) {
    if (method !== "GET") return methodNotAllowed("GET");
    return handlePrices(request, env, priceMatch[1]);
  }

  const historyMatch = path.match(
    /^\/api\/history\/([^/]+)$/
  );

  if (historyMatch) {
    if (method !== "GET") return methodNotAllowed("GET");

    return handlePriceHistory(
      request,
      env,
      historyMatch[1]
    );
  }

  if (path === "/api/watchlist") {
    if (!["GET", "POST", "DELETE"].includes(method)) {
      return methodNotAllowed("GET, POST, DELETE");
    }

    return handleWatchlist(request, env);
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
