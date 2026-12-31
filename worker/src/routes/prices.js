
import { supabaseFetch } from "../supabase.js";
import { jsonResponse, errorResponse } from "../response.js";
import {
  requireUuid,
  requireString
} from "../middleware/validation.js";

export async function handlePrices(request, env, printingId) {
  try {
    const id = requireUuid(printingId, "printing_id");
    const url = new URL(request.url);

    const params = new URLSearchParams();

    params.set(
      "select",
      "id,printing_id,source,currency,price,source_url,updated_at"
    );

    params.set("printing_id", `eq.${id}`);
    params.set("currency", "eq.USD");
    params.set("order", "source.asc");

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
      `/current_prices?${params.toString()}`
    );

    return jsonResponse({
      success: true,
      printing_id: id,
      currency: "USD",
      data: result.data,
      count: Array.isArray(result.data)
        ? result.data.length
        : 0
    });

  } catch (error) {
    if (error.name === "ValidationError") {
      return errorResponse(
        "VALIDATION_ERROR",
        error.message,
        error.status || 400
      );
    }

    console.error("Price lookup failed:", error);

    return errorResponse(
      "PRICE_LOOKUP_FAILED",
      "Could not retrieve current prices.",
      503
    );
  }
}
