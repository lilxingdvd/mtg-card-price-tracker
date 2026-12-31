
import { requireAuth } from "../middleware/auth.js";
import {
  parsePagination,
  parseJsonBody
} from "../middleware/validation.js";
import { supabaseFetch } from "../supabase.js";
import { jsonResponse, errorResponse } from "../response.js";

export async function handlePortfolio(request, env) {
  try {
    const user = await requireAuth(request, env);
    const url = new URL(request.url);
    const method = request.method.toUpperCase();
    const accessToken = getToken(request);

    // GET: List portfolios owned by the signed-in user.
    if (method === "GET") {
      const { limit, offset } = parsePagination(url, {
        defaultLimit: 20,
        maxLimit: 50
      });

      const params = new URLSearchParams();
      params.set("select", "id,name,currency,created_at");
      params.set("user_id", `eq.${user.id}`);
      params.set("order", "created_at.desc");
      params.set("limit", String(limit));
      params.set("offset", String(offset));

      const result = await supabaseFetch(
        env,
        `/portfolios?${params.toString()}`,
        { accessToken }
      );

      return jsonResponse({
        success: true,
        data: result.data,
        pagination: {
          limit,
          offset,
          returned: result.data.length
        }
      });
    }

    // POST: Create a new portfolio.
    if (method === "POST") {
      const body = await parseJsonBody(request);

      if (
        !body ||
        typeof body !== "object" ||
        Array.isArray(body)
      ) {
        return errorResponse(
          "INVALID_BODY",
          "Request body must be a JSON object.",
          400
        );
      }

      const allowedFields = ["name", "currency"];
      const unknownFields = Object.keys(body).filter(
        key => !allowedFields.includes(key)
      );

      if (unknownFields.length > 0) {
        return errorResponse(
          "UNKNOWN_FIELDS",
          "Request contains unsupported fields.",
          400
        );
      }

      const name =
        body.name === undefined
          ? "My Portfolio"
          : body.name;

      if (
        typeof name !== "string" ||
        name.trim().length < 1 ||
        name.trim().length > 60
      ) {
        return errorResponse(
          "INVALID_PORTFOLIO_NAME",
          "Portfolio name must contain 1 to 60 characters.",
          400
        );
      }

      const currency =
        body.currency === undefined
          ? "USD"
          : body.currency;

      if (currency !== "USD") {
        return errorResponse(
          "UNSUPPORTED_CURRENCY",
          "Portfolio currency must be USD.",
          400
        );
      }

      // user_id always comes from the verified login,
      // never from the request body.
      const result = await supabaseFetch(
        env,
        "/portfolios",
        {
          method: "POST",
          accessToken,
          body: {
            user_id: user.id,
            name: name.trim(),
            currency: "USD"
          },
          prefer: "return=representation"
        }
      );

      return jsonResponse({
        success: true,
        message: "Portfolio created successfully.",
        data: result.data
      }, 201);
    }

    return errorResponse(
      "METHOD_NOT_ALLOWED",
      "Method not allowed.",
      405
    );

  } catch (error) {
    if (
      error.name === "ValidationError" ||
      error.name === "AuthError"
    ) {
      return errorResponse(
        error.code || "REQUEST_FAILED",
        error.message,
        error.status || 400
      );
    }

    console.error("Portfolio operation failed:", error);

    return errorResponse(
      "PORTFOLIO_FAILED",
      "Could not process portfolio request.",
      error.status === 503 ? 503 : 500
    );
  }
}

function getToken(request) {
  const authorization = request.headers.get("Authorization");
  const match = authorization?.match(/^Bearer\s+(\S+)$/i);

  if (!match) {
    throw new Error("Missing access token.");
  }

  return match[1];
}
