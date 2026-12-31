
import { supabaseFetch } from "../supabase.js";
import { jsonResponse, errorResponse } from "../response.js";
import {
  requireUuid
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

    if (
      !Array.isArray(result.data) ||
      result.data.length === 0
    ) {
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
    if (error.name === "ValidationError") {
      return errorResponse(
        "VALIDATION_ERROR",
        error.message,
        error.status || 400
      );
    }

    console.error("Card detail failed:", error);

    return errorResponse(
      "CARD_DETAIL_FAILED",
      "Could not retrieve card details.",
      503
    );
  }
}
