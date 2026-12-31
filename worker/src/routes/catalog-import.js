
import { requireAuth } from "../middleware/auth.js";
import { requireUuid } from "../middleware/validation.js";
import { getConfig } from "../config.js";
import { jsonResponse, errorResponse } from "../response.js";

const MAX_BODY_SIZE = 2048;

export async function handleCatalogImport(request, env) {
  try {
    const user = await requireAuth(request, env);

    if (!env.CATALOG_IMPORT_SECRET) {
      return errorResponse(
        "IMPORT_NOT_CONFIGURED",
        "Catalog import is not configured.",
        503
      );
    }

    const contentLength = Number(
      request.headers.get("Content-Length") || 0
    );

    if (contentLength > MAX_BODY_SIZE) {
      return errorResponse("PAYLOAD_TOO_LARGE", "Request body is too large.", 413);
    }

    const rawBody = await request.text();

    if (new TextEncoder().encode(rawBody).length > MAX_BODY_SIZE) {
      return errorResponse("PAYLOAD_TOO_LARGE", "Request body is too large.", 413);
    }

    let body;

    try {
      body = JSON.parse(rawBody);
    } catch {
      return errorResponse("INVALID_JSON", "Invalid JSON body.", 400);
    }

    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body) ||
      Object.keys(body).length !== 1 ||
      !Object.hasOwn(body, "printing_id")
    ) {
      return errorResponse(
        "INVALID_BODY",
        "Only printing_id is accepted.",
        400
      );
    }

    let printingId;

    try {
      printingId = requireUuid(body.printing_id, "printing_id");
    } catch (error) {
      return errorResponse(
        error.code || "INVALID_PRINTING_ID",
        error.message,
        400
      );
    }

    // Fetch authoritative card data directly from Scryfall.
    const scryfallResponse = await fetch(
      `https://api.scryfall.com/cards/${encodeURIComponent(printingId)}`,
      {
        headers: {
          "Accept": "application/json",
          "User-Agent": "MTG-Card-Price-Tracker/1.0"
        }
      }
    );

    if (scryfallResponse.status === 404) {
      return errorResponse(
        "PRINTING_NOT_FOUND",
        "Printing does not exist in Scryfall.",
        404
      );
    }

    if (scryfallResponse.status === 429) {
      return errorResponse(
        "SCRYFALL_RATE_LIMIT",
        "Scryfall rate limit reached. Try again later.",
        429
      );
    }

    if (!scryfallResponse.ok) {
      return errorResponse(
        "SCRYFALL_UNAVAILABLE",
        "Could not retrieve card data from Scryfall.",
        502
      );
    }

    const card = await scryfallResponse.json();

    if (
      card.id?.toLowerCase() !== printingId.toLowerCase() ||
      card.lang !== "en" ||
      !card.oracle_id ||
      !card.set ||
      !card.set_name ||
      !card.name
    ) {
      return errorResponse(
        "UNSUPPORTED_PRINTING",
        "This printing is missing required English card data.",
        422
      );
    }

    const imageUri =
      card.image_uris?.normal ||
      card.card_faces?.[0]?.image_uris?.normal ||
      null;

    const setData = {
      set_code: card.set,
      set_name: card.set_name,
      released_at: card.released_at || null,
      set_type: card.set_type || null
    };

    const cardData = {
      oracle_id: card.oracle_id,
      name: card.name,
      mana_cost: card.mana_cost || null,
      cmc: card.cmc ?? null,
      type_line: card.type_line || null,
      oracle_text: card.oracle_text || null,
      colors: Array.isArray(card.colors) ? card.colors : [],
      color_identity: Array.isArray(card.color_identity)
        ? card.color_identity
        : [],
      image_uri: imageUri
    };

    const printingData = {
      scryfall_id: card.id,
      set_code: card.set,
      collector_number: card.collector_number || null,
      rarity: card.rarity || null,
      finishes: Array.isArray(card.finishes) ? card.finishes : [],
      language: card.lang,
      image_uri: imageUri
    };

    const config = getConfig(env);

    const rpcResponse = await fetch(
      `${config.supabaseUrl}/rest/v1/rpc/import_scryfall_printing`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "apikey": config.supabasePublishableKey,
          "Authorization": `Bearer ${getToken(request)}`
        },
        body: JSON.stringify({
          p_import_secret: env.CATALOG_IMPORT_SECRET,
          p_set: setData,
          p_card: cardData,
          p_printing: printingData
        })
      }
    );

    if (!rpcResponse.ok) {
      console.error(
        "Catalog RPC rejected import. Status:",
        rpcResponse.status
      );

      return errorResponse(
        "CATALOG_IMPORT_FAILED",
        "Database rejected the catalog import.",
        rpcResponse.status === 400 ? 400 : 502
      );
    }

    const result = await rpcResponse.json();

    return jsonResponse({
      success: true,
      imported_by: user.id,
      data: result
    });

  } catch (error) {
    if (
      error.name === "AuthError" ||
      error.name === "ValidationError"
    ) {
      return errorResponse(
        error.code || "REQUEST_FAILED",
        error.message,
        error.status || 400
      );
    }

    console.error("Catalog import failed:", error);

    return errorResponse(
      "CATALOG_IMPORT_ERROR",
      "Could not import the Scryfall printing.",
      500
    );
  }
}

function getToken(request) {
  const authorization = request.headers.get("Authorization");
  const match = authorization?.match(/^Bearer\s+(\S+)$/i);

  if (!match) {
    throw new Error("Missing access token.");
  }

  return match[1];
}
