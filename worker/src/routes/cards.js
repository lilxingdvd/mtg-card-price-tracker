
import { supabaseFetch } from "../supabase.js";
import { jsonResponse, errorResponse } from "../response.js";
import {
  parsePagination,
  requireString,
  ValidationError
} from "../middleware/validation.js";

export async function handleCards(request, env) {
  try {
    const url = new URL(request.url);

    const rawQuery = url.searchParams.get("q");

    const { limit, offset } = parsePagination(url, {
      defaultLimit: 20,
      maxLimit: 50
    });

    const params = new URLSearchParams();

    params.set(
      "select",
      "oracle_id,name,mana_cost,cmc,type_line,oracle_text,colors,color_identity,image_uri,updated_at"
    );

    params.set("order", "name.asc");
    params.set("limit", String(limit));
    params.set("offset", String(offset));

    if (rawQuery !== null) {
      const query = requireString(rawQuery, "q", {
        min: 2,
        max: 100
      });

      // Escape characters with special meaning in LIKE patterns.
      const safeQuery = query.replace(
        /[\\%_*]/g,
        "\\$&"
      );

      // Restrict PostgREST filter structure to a fixed pattern.
      params.set("name", `ilike.*${safeQuery}*`);
    }

    const result = await supabaseFetch(
      env,
      `/cards?${params.toString()}`
    );

    if (!Array.isArray(result.data)) {
      throw new Error("Unexpected cards response");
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

  } catch (error) {
    if (error instanceof ValidationError) {
      return errorResponse(
        "VALIDATION_ERROR",
        error.message,
        error.status || 400
      );
    }

    console.error("Card search failed:", {
      code: error?.code || "UNKNOWN",
      status: error?.status || 500
    });

    return errorResponse(
      "CARD_SEARCH_FAILED",
      "Could not retrieve card data.",
      error?.status === 503 ? 503 : 502
    );
  }
}
