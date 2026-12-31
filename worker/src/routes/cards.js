
import { supabaseFetch } from "../supabase.js";
import { jsonResponse, errorResponse } from "../response.js";
import {
  parsePagination,
  requireString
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

      // Escape PostgREST filter characters.
      const safeQuery = query.replace(
        /[\\%_*(),]/g,
        "\\$&"
      );

      params.set("name", `ilike.*${safeQuery}*`);
    }

    const result = await supabaseFetch(
      env,
      `/cards?${params.toString()}`
    );

    return jsonResponse({
      success: true,
      data: result.data,
      pagination: {
        limit,
        offset,
        returned: Array.isArray(result.data)
          ? result.data.length
          : 0
      }
    });

  } catch (error) {
    if (error.name === "ValidationError") {
      return errorResponse(
        "VALIDATION_ERROR",
        error.message,
        error.status || 400
      );
    }

    console.error("Card search failed:", error);

    return errorResponse(
      "CARD_SEARCH_FAILED",
      "Could not retrieve card data.",
      503
    );
  }
}
