
import { supabaseFetch } from "../supabase.js";
import { jsonResponse, errorResponse } from "../response.js";
import {
  requireUuid,
  requireString,
  ValidationError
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
    params.set("limit", "50");

    const source = url.searchParams.get("source");

    if (source !== null) {
      const safeSource = requireString(source, "source", {
        min: 1,
        max: 50
      });

      if (!/^[a-zA-Z0-9 _.-]+$/.test(safeSource)) {
        throw new ValidationError("Invalid price source");
      }

      params.set("source", `eq.${safeSource}`);
    }

    const result = await supabaseFetch(
      env,
      `/current_prices?${params.toString()}`
    );

    if (!Array.isArray(result.data)) {
      throw new Error("Unexpected price response");
    }

    for (const item of result.data) {
      const price =
        typeof item.price === "number"
          ? item.price
          : typeof item.price === "string" &&
            item.price.trim() !== ""
            ? Number(item.price)
            : NaN;

      if (
        item.printing_id !== id ||
        item.currency !== "USD" ||
        !Number.isFinite(price) ||
        price < 0 ||
        typeof item.source !== "string" ||
        item.source.trim() === ""
      ) {
        throw new Error("Invalid price record");
      }
    }

    return jsonResponse({
      success: true,
      printing_id: id,
      currency: "USD",
      data: result.data,
      count: result.data.length
    });

  } catch (error) {
    if (error instanceof ValidationError) {
      return errorResponse(
        "VALIDATION_ERROR",
        error.message,
        error.status || 400
      );
    }

    console.error("Price lookup failed:", {
      code: error?.code || "UNKNOWN",
      status: error?.status || 500
    });

    return errorResponse(
      "PRICE_LOOKUP_FAILED",
      "Could not retrieve current prices.",
      error?.status === 503 ? 503 : 502
    );
  }
}
