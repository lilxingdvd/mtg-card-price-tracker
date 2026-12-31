
import { supabaseFetch } from "../supabase.js";
import { jsonResponse, errorResponse } from "../response.js";
import { requireUuid } from "../middleware/validation.js";

export async function handlePrintingDetail(request, env, printingId) {
  try {
    const id = requireUuid(printingId, "printing_id");

    const params = new URLSearchParams();

    params.set(
      "select",
      "scryfall_id,oracle_id,set_code,collector_number,rarity,finishes,language,image_uri,updated_at"
    );

    params.set("scryfall_id", `eq.${id}`);
    params.set("limit", "1");

    const result = await supabaseFetch(
      env,
      `/printings?${params.toString()}`
    );

    if (
      !Array.isArray(result.data) ||
      result.data.length === 0
    ) {
      return errorResponse(
        "PRINTING_NOT_FOUND",
        "Card printing was not found.",
        404
      );
    }

    return jsonResponse({
      success: true,
      data: result.data[0]
    });

  } catch (error) {
    if (error.name === "ValidationError") {
      return errorResponse(
        "VALIDATION_ERROR",
        error.message,
        error.status || 400
      );
    }

    console.error("Printing detail failed:", error);

    return errorResponse(
      "PRINTING_DETAIL_FAILED",
      "Could not retrieve printing details.",
      503
    );
  }
}
