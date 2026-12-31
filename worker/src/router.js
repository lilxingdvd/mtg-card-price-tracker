
import { jsonResponse } from "./response.js";

import { handleHealth } from "./routes/health.js";
import { handleCards } from "./routes/cards.js";
import { handleCardDetail } from "./routes/card-detail.js";
import { handlePrintingDetail } from "./routes/printings.js";
import { handlePrices } from "./routes/prices.js";
import { handlePriceHistory } from "./routes/history.js";
import { handleWatchlist } from "./routes/watchlist.js";
import { handlePortfolio } from "./routes/portfolio.js";


export async function handleRequest(request, env, ctx) {
  const url = new URL(request.url);
  const path = normalizePath(url.pathname);
  const method = request.method.toUpperCase();

  // ----------------------------------------
  // HEALTH CHECK
  // ----------------------------------------

  if (path === "/health") {
    if (method !== "GET") {
      return methodNotAllowed(["GET"]);
    }

    return handleHealth(request, env);
  }


  // ----------------------------------------
  // PUBLIC CARD CATALOG
  // ----------------------------------------

  if (path === "/api/cards") {
    if (method !== "GET") {
      return methodNotAllowed(["GET"]);
    }

    return handleCards(request, env);
  }


  // ----------------------------------------
  // PUBLIC CARD DETAIL
  // ----------------------------------------

  const cardMatch = path.match(/^\/api\/cards\/([^/]+)$/);

  if (cardMatch) {
    if (method !== "GET") {
      return methodNotAllowed(["GET"]);
    }

    return handleCardDetail(
      request,
      env,
      decodePathParameter(cardMatch[1])
    );
  }


  // ----------------------------------------
  // PUBLIC PRINTING DETAIL
  // ----------------------------------------

  const printingMatch = path.match(
    /^\/api\/printings\/([^/]+)$/
  );

  if (printingMatch) {
    if (method !== "GET") {
      return methodNotAllowed(["GET"]);
    }

    return handlePrintingDetail(
      request,
      env,
      decodePathParameter(printingMatch[1])
    );
  }


  // ----------------------------------------
  // PUBLIC CURRENT PRICES
  // ----------------------------------------

  const pricesMatch = path.match(
    /^\/api\/prices\/([^/]+)$/
  );

  if (pricesMatch) {
    if (method !== "GET") {
      return methodNotAllowed(["GET"]);
    }

    return handlePrices(
      request,
      env,
      decodePathParameter(pricesMatch[1])
    );
  }


  // ----------------------------------------
  // PUBLIC PRICE HISTORY
  // ----------------------------------------

  const historyMatch = path.match(
    /^\/api\/history\/([^/]+)$/
  );

  if (historyMatch) {
    if (method !== "GET") {
      return methodNotAllowed(["GET"]);
    }

    return handlePriceHistory(
      request,
      env,
      decodePathParameter(historyMatch[1])
    );
  }


  // ----------------------------------------
  // MEMBER WATCHLIST
  // ----------------------------------------

  if (path === "/api/watchlist") {
    if (!["GET", "POST", "DELETE"].includes(method)) {
      return methodNotAllowed(["GET", "POST", "DELETE"]);
    }

    return handleWatchlist(request, env);
  }


  // ----------------------------------------
  // MEMBER PORTFOLIO
  // ----------------------------------------

  if (path === "/api/portfolio") {
    if (!["GET", "POST"].includes(method)) {
      return methodNotAllowed(["GET", "POST"]);
    }

    return handlePortfolio(request, env);
  }


  // ----------------------------------------
  // UNKNOWN API ROUTE
  // ----------------------------------------

  return jsonResponse(
    {
      success: false,
      error: {
        code: "NOT_FOUND",
        message: "The requested API endpoint does not exist."
      }
    },
    404
  );
}


// ----------------------------------------
// HELPER FUNCTIONS
// ----------------------------------------

function normalizePath(path) {
  if (path.length > 1 && path.endsWith("/")) {
    return path.replace(/\/+$/, "");
  }

  return path;
}


function decodePathParameter(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}


function methodNotAllowed(allowedMethods) {
  return jsonResponse(
    {
      success: false,
      error: {
        code: "METHOD_NOT_ALLOWED",
        message: "The HTTP method is not allowed for this endpoint."
      }
    },
    405,
    {
      "Allow": allowedMethods.join(", ")
    }
  );
}
