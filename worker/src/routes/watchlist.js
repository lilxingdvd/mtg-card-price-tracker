
import { requireAuth, getBearerToken } from "../middleware/auth.js";
import {
  parsePagination,
  parseJsonBody,
  requireUuid,
  ValidationError
} from "../middleware/validation.js";
import { supabaseFetch } from "../supabase.js";
import { jsonResponse, errorResponse } from "../response.js";

export async function handleWatchlist(request, env) {
  try {
    const user = await requireAuth(request, env);
    const url = new URL(request.url);
    const method = request.method.toUpperCase();
    const accessToken = getBearerToken(request);

    if (method === "GET") {
      const { limit, offset } = parsePagination(url, {
        defaultLimit: 30,
        maxLimit: 100
      });

      const params = new URLSearchParams();

      params.set("select", "id,printing_id,created_at");
      params.set("user_id", `eq.${user.id}`);
      params.set("order", "created_at.desc,id.desc");
      params.set("limit", String(limit));
      params.set("offset", String(offset));

      const result = await supabaseFetch(
        env,
        `/watchlists?${params.toString()}`,
        { accessToken }
      );

      if (!Array.isArray(result.data)) {
        throw new Error("Unexpected watchlist response");
      }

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

      const unknownFields = Object.keys(body).filter(
        key => key !== "printing_id"
      );

      if (unknownFields.length > 0) {
        throw new ValidationError(
          "Only printing_id is accepted."
        );
      }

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
          accessToken,
          body: {
            user_id: user.id,
            printing_id: printingId
          },
          prefer: "resolution=ignore-duplicates,return=representation"
        }
      );

      if (!Array.isArray(result.data)) {
        throw new Error("Unexpected watchlist insert response");
      }

      const added = result.data.length > 0;

      return jsonResponse({
        success: true,
        message: added
          ? "Watchlist item added successfully."
          : "Watchlist item already exists.",
        added,
        data: result.data
      }, added ? 201 : 200);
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
          accessToken,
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
      error instanceof ValidationError ||
      error.name === "AuthError"
    ) {
      return errorResponse(
        error.code || "REQUEST_FAILED",
        error.message,
        error.status || 400
      );
    }

    console.error("Watchlist operation failed:", {
      code: error?.code || "UNKNOWN",
      status: error?.status || 500
    });

    return errorResponse(
      "WATCHLIST_FAILED",
      "Could not process watchlist request.",
      error?.status === 503 ? 503 : 502
    );
  }
}
