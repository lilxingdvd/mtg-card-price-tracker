
import { supabaseFetch } from "../supabase.js";
import { jsonResponse, errorResponse } from "../response.js";
import {
  requireUuid,
  ValidationError
} from "../middleware/validation.js";

export async function handleCardDetail(request, env, cardId) {
  try {
    const id = requireUuid(cardId, "card_id");

    const params = new URLSearchParams();

    params.set(
      "select",
      "oracle_id,name,mana_cost,cmc,type_line,oracle_text,colors,color_identity,image_uri,updated_at"
    );

    params.set("oracle_id", `eq.${id}`);
    params.set("limit", "1");

    const result = await supabaseFetch(
      env,
      `/cards?${params.toString()}`
    );

    if (!Array.isArray(result.data)) {
      throw new Error("Unexpected card response");
    }

    if (result.data.length === 0) {
      return errorResponse(
        "CARD_NOT_FOUND",
        "Card was not found.",
        404
      );
    }

    return jsonResponse({
      success: true,
      data: result.data[0]
    });

  } catch (error) {
    if (error instanceof ValidationError) {
      return errorResponse(
        "VALIDATION_ERROR",
        error.message,
        error.status || 400
      );
    }

    console.error("Card detail failed:", {
      code: error?.code || "UNKNOWN",
      status: error?.status || 500
    });

    return errorResponse(
      "CARD_DETAIL_FAILED",
      "Could not retrieve card details.",
      error?.status === 503 ? 503 : 502
    );
  }
}
