
import { supabaseFetch } from "../supabase.js";
import { jsonResponse, errorResponse } from "../response.js";
import {
  requireUuid,
  requireString,
  parsePagination
} from "../middleware/validation.js";

export async function handlePriceHistory(request, env, printingId) {
  try {
    const id = requireUuid(printingId, "printing_id");
    const url = new URL(request.url);

    const { limit, offset } = parsePagination(url, {
      defaultLimit: 30,
      maxLimit: 100
    });

    const params = new URLSearchParams();

    params.set(
      "select",
      "id,printing_id,source,currency,price,captured_at"
    );

    params.set("printing_id", `eq.${id}`);
    params.set("currency", "eq.USD");
    params.set("order", "captured_at.desc");
    params.set("limit", String(limit));
    params.set("offset", String(offset));

    const source = url.searchParams.get("source");

    if (source !== null) {
      const safeSource = requireString(source, "source", {
        min: 1,
        max: 50
      });

      params.set("source", `eq.${safeSource}`);
    }

    const result = await supabaseFetch(
      env,
      `/price_snapshots?${params.toString()}`
    );

    return jsonResponse({
      success: true,
      printing_id: id,
      currency: "USD",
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

    console.error("Price history lookup failed:", error);

    return errorResponse(
      "PRICE_HISTORY_FAILED",
      "Could not retrieve price history.",
      503
    );
  }
}
