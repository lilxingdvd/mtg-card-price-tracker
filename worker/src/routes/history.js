
import { supabaseFetch } from "../supabase.js";
import { jsonResponse, errorResponse } from "../response.js";
import {
  requireUuid,
  requireString,
  parsePagination,
  ValidationError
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
    params.set("order", "captured_at.desc,id.desc");
    params.set("limit", String(limit));
    params.set("offset", String(offset));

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
      `/price_snapshots?${params.toString()}`
    );

    if (!Array.isArray(result.data)) {
      throw new Error("Unexpected price history response");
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
        typeof item.source !== "string" ||
        item.source.trim() === "" ||
        !Number.isFinite(price) ||
        price < 0 ||
        typeof item.captured_at !== "string" ||
        !Number.isFinite(Date.parse(item.captured_at))
      ) {
        throw new Error("Invalid price history record");
      }
    }

    return jsonResponse({
      success: true,
      printing_id: id,
      currency: "USD",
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

    console.error("Price history lookup failed:", {
      code: error?.code || "UNKNOWN",
      status: error?.status || 500
    });

    return errorResponse(
      "PRICE_HISTORY_FAILED",
      "Could not retrieve price history.",
      error?.status === 503 ? 503 : 502
    );
  }
}
