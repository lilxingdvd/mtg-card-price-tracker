
import { jsonResponse } from "./response.js";

import { handleHealth } from "./routes/health.js";
import { handleCards } from "./routes/cards.js";
import { handleCardDetail } from "./routes/card-detail.js";
import { handlePrintingDetail } from "./routes/printings.js";
import { handlePrices } from "./routes/prices.js";
import { handlePriceHistory } from "./routes/history.js";
import { handleWatchlist } from "./routes/watchlist.js";
import { handlePortfolio } from "./routes/portfolio.js";
import { handleTransactions } from "./routes/transactions.js";
import { handleCatalogImport } from "./routes/catalog-import.js";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function handleRequest(request, env, ctx) {
  const url = new URL(request.url);
  const path = normalizePath(url.pathname);
  const method = request.method.toUpperCase();

  if (path === "/health") {
    if (method !== "GET") {
      return methodNotAllowed(["GET"]);
    }

    return handleHealth(request, env);
  }

  if (path === "/api/cards") {
    if (method !== "GET") {
      return methodNotAllowed(["GET"]);
    }

    return handleCards(request, env);
  }

  const routes = [
    {
      pattern: /^\/api\/cards\/([^/]+)$/,
      methods: ["GET"],
      handler: handleCardDetail,
      validate: true
    },
    {
      pattern: /^\/api\/printings\/([^/]+)$/,
      methods: ["GET"],
      handler: handlePrintingDetail,
      validate: true
    },
    {
      pattern: /^\/api\/prices\/([^/]+)$/,
      methods: ["GET"],
      handler: handlePrices,
      validate: true
    },
    {
      pattern: /^\/api\/history\/([^/]+)$/,
      methods: ["GET"],
      handler: handlePriceHistory,
      validate: true
    }
  ];

  for (const route of routes) {
    const match = path.match(route.pattern);

    if (!match) continue;

    if (!route.methods.includes(method)) {
      return methodNotAllowed(route.methods);
    }

    let id;

    try {
      id = decodeURIComponent(match[1]);
    } catch {
      return invalidPath();
    }

    if (route.validate && !UUID_PATTERN.test(id)) {
      return invalidPath();
    }

    return route.handler(request, env, id);
  }

  if (path === "/api/watchlist") {
    if (!["GET", "POST", "DELETE"].includes(method)) {
      return methodNotAllowed(["GET", "POST", "DELETE"]);
    }

    return handleWatchlist(request, env);
  }

  if (path === "/api/portfolio") {
    if (!["GET", "POST"].includes(method)) {
      return methodNotAllowed(["GET", "POST"]);
    }

    return handlePortfolio(request, env);
  }

  if (path === "/api/transactions") {
    if (!["GET", "POST"].includes(method)) {
      return methodNotAllowed(["GET", "POST"]);
    }

    return handleTransactions(request, env);
  }

  if (path === "/api/catalog/import") {
    if (method !== "POST") {
      return methodNotAllowed(["POST"]);
    }

    return handleCatalogImport(request, env);
  }

  return jsonResponse({
    success: false,
    error: {
      code: "NOT_FOUND",
      message: "The requested API endpoint does not exist."
    }
  }, 404);
}

function normalizePath(path) {
  if (path.length > 1 && path.endsWith("/")) {
    return path.replace(/\/+$/, "");
  }

  return path;
}

function invalidPath() {
  return jsonResponse({
    success: false,
    error: {
      code: "INVALID_PATH_PARAMETER",
      message: "The requested resource identifier is invalid."
    }
  }, 400);
}

function methodNotAllowed(allowedMethods) {
  return jsonResponse({
    success: false,
    error: {
      code: "METHOD_NOT_ALLOWED",
      message: "The HTTP method is not allowed for this endpoint."
    }
  }, 405, {
    "Allow": allowedMethods.join(", ")
  });
}
