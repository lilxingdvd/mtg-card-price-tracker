
import { requireAuth } from "../middleware/auth.js";
import {
  parsePagination,
  parseJsonBody,
  requireUuid
} from "../middleware/validation.js";
import { supabaseFetch } from "../supabase.js";
import { jsonResponse, errorResponse } from "../response.js";

export async function handleWatchlist(request, env) {
  try {
    const user = await requireAuth(request, env);
    const url = new URL(request.url);
    const method = request.method.toUpperCase();

    if (method === "GET") {
      const { limit, offset } = parsePagination(url, {
        defaultLimit: 30,
        maxLimit: 100
      });

      const params = new URLSearchParams();

      params.set("select", "id,printing_id,created_at");
      params.set("user_id", `eq.${user.id}`);
      params.set("order", "created_at.desc");
      params.set("limit", String(limit));
      params.set("offset", String(offset));

      const result = await supabaseFetch(
        env,
        `/watchlists?${params.toString()}`,
        { accessToken: getToken(request) }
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

    if (method === "POST") {
      const body = await parseJsonBody(request);

      const printingId = requireUuid(
        body.printing_id,
        "printing_id"
      );

      const params = new URLSearchParams();
      params.set("on_conflict", "user_id,printing_id");

      const result = await supabaseFetch(
        env,
        `/watchlists?${params.toString()}`,
        {
          method: "POST",
          accessToken: getToken(request),
          body: {
            user_id: user.id,
            printing_id: printingId
          },
          prefer: "resolution=ignore-duplicates,return=representation"
        }
      );

      return jsonResponse({
        success: true,
        message: "Watchlist item processed.",
        data: result.data
      }, 201);
    }

    if (method === "DELETE") {
      const printingId = requireUuid(
        url.searchParams.get("printing_id"),
        "printing_id"
      );

      const params = new URLSearchParams();

      params.set("user_id", `eq.${user.id}`);
      params.set("printing_id", `eq.${printingId}`);

      await supabaseFetch(
        env,
        `/watchlists?${params.toString()}`,
        {
          method: "DELETE",
          accessToken: getToken(request),
          prefer: "return=minimal"
        }
      );

      return jsonResponse({
        success: true,
        message: "Watchlist item deleted if it existed."
      });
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

    console.error("Watchlist operation failed:", error);

    return errorResponse(
      "WATCHLIST_FAILED",
      "Could not process watchlist request.",
      error.status === 503 ? 503 : 500
    );
  }
}

function getToken(request) {
  const authorization = request.headers.get("Authorization");
  const match = authorization?.match(/^Bearer\s+(\S+)$/i);

  if (!match) {
    throw new Error("Missing access token");
  }

  return match[1];
}
