
import {
  requireAuth,
  getBearerToken
} from "../middleware/auth.js";

import { requireUuid } from "../middleware/validation.js";
import { getConfig } from "../config.js";
import { jsonResponse, errorResponse } from "../response.js";

const MAX_BODY_SIZE = 2048;
const MAX_SCRYFALL_RESPONSE = 1024 * 1024;
const MAX_RPC_RESPONSE = 64 * 1024;
const REQUEST_TIMEOUT = 10000;

export async function handleCatalogImport(request, env) {
  try {
    // 1. Authenticate user.
    const user = await requireAuth(request, env);
    const accessToken = getBearerToken(request);

    // 2. Validate server-side import secret.
    if (
      typeof env.CATALOG_IMPORT_SECRET !== "string" ||
      !/^[a-f0-9]{64}$/i.test(env.CATALOG_IMPORT_SECRET)
    ) {
      return errorResponse(
        "IMPORT_NOT_CONFIGURED",
        "Catalog import is not configured.",
        503
      );
    }

    // 3. Read and validate request body.
    const rawBody = await readLimitedRequest(
      request,
      MAX_BODY_SIZE
    );

    let body;

    try {
      body = JSON.parse(rawBody);
    } catch {
      return errorResponse(
        "INVALID_JSON",
        "Invalid JSON body.",
        400
      );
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

    const printingId = requireUuid(
      body.printing_id,
      "printing_id"
    );

    // 4. Fetch authoritative printing from Scryfall.
    let scryfallResponse;

    try {
      scryfallResponse = await fetch(
        `https://api.scryfall.com/cards/${encodeURIComponent(printingId)}`,
        {
          headers: {
            "Accept": "application/json",
            "User-Agent": "MTG-Card-Price-Tracker/1.0"
          },
          signal: AbortSignal.timeout(REQUEST_TIMEOUT)
        }
      );
    } catch {
      return errorResponse(
        "SCRYFALL_UNAVAILABLE",
        "Could not connect to Scryfall.",
        502
      );
    }

    if (scryfallResponse.status === 404) {
      await cancelResponse(scryfallResponse);

      return errorResponse(
        "PRINTING_NOT_FOUND",
        "Printing does not exist in Scryfall.",
        404
      );
    }

    if (scryfallResponse.status === 429) {
      await cancelResponse(scryfallResponse);

      return errorResponse(
        "SCRYFALL_RATE_LIMIT",
        "Scryfall rate limit reached. Try again later.",
        429
      );
    }

    if (!scryfallResponse.ok) {
      await cancelResponse(scryfallResponse);

      return errorResponse(
        "SCRYFALL_UNAVAILABLE",
        "Could not retrieve card data from Scryfall.",
        502
      );
    }

    // 5. Read bounded Scryfall response.
    let card;

    try {
      const rawCard = await readLimitedResponse(
        scryfallResponse,
        MAX_SCRYFALL_RESPONSE
      );

      card = JSON.parse(rawCard);
    } catch {
      return errorResponse(
        "INVALID_SCRYFALL_RESPONSE",
        "Scryfall returned invalid or oversized data.",
        502
      );
    }

    // 6. Validate authoritative card data.
    if (
      !card ||
      typeof card !== "object" ||
      Array.isArray(card) ||
      typeof card.id !== "string" ||
      card.id.toLowerCase() !== printingId.toLowerCase() ||
      typeof card.oracle_id !== "string" ||
      !isUuid(card.oracle_id) ||
      card.lang !== "en" ||
      typeof card.set !== "string" ||
      typeof card.set_name !== "string" ||
      typeof card.name !== "string" ||
      !Array.isArray(card.colors) ||
      !Array.isArray(card.color_identity) ||
      !Array.isArray(card.finishes)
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

    // 7. Normalize data for database.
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
      colors: card.colors,
      color_identity: card.color_identity,
      image_uri: imageUri
    };

    const printingData = {
      scryfall_id: card.id,
      set_code: card.set,
      collector_number: card.collector_number || null,
      rarity: card.rarity || null,
      finishes: card.finishes,
      language: card.lang,
      image_uri: imageUri
    };

    // 8. Prepare Supabase RPC.
    const config = getConfig(env);

    let rpcResponse;

    try {
      rpcResponse = await fetch(
        `${config.supabaseUrl}/rest/v1/rpc/import_scryfall_printing`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Accept": "application/json",
            "apikey": config.supabasePublishableKey,
            "Authorization": `Bearer ${accessToken}`
          },
          body: JSON.stringify({
            p_import_secret: env.CATALOG_IMPORT_SECRET,
            p_set: setData,
            p_card: cardData,
            p_printing: printingData
          }),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT)
        }
      );
    } catch {
      return errorResponse(
        "DATABASE_UNAVAILABLE",
        "Could not connect to the catalog database.",
        502
      );
    }

    // 9. Handle database errors without exposing internal details.
    if (!rpcResponse.ok) {
      const status = rpcResponse.status;

      console.error("Catalog RPC rejected import:", {
        status
      });

      await cancelResponse(rpcResponse);

      return errorResponse(
        "CATALOG_IMPORT_FAILED",
        "Database rejected the catalog import.",
        status === 401 || status === 403 ? status : 502
      );
    }

    // 10. Read and validate RPC response.
    let result;

    try {
      const rawResult = await readLimitedResponse(
        rpcResponse,
        MAX_RPC_RESPONSE
      );

      result = JSON.parse(rawResult);
    } catch {
      return errorResponse(
        "INVALID_DATABASE_RESPONSE",
        "Database returned an invalid response.",
        502
      );
    }

    if (
      !result ||
      typeof result !== "object" ||
      Array.isArray(result) ||
      result.success !== true ||
      typeof result.imported_by !== "string" ||
      !isUuid(result.imported_by) ||
      result.imported_by.toLowerCase() !== user.id.toLowerCase() ||
      typeof result.oracle_id !== "string" ||
      result.oracle_id.toLowerCase() !== card.oracle_id.toLowerCase() ||
      typeof result.printing_id !== "string" ||
      result.printing_id.toLowerCase() !== printingId.toLowerCase() ||
      typeof result.set_code !== "string" ||
      result.set_code !== card.set
    ) {
      console.error("Catalog RPC returned unexpected data.");

      return errorResponse(
        "INVALID_DATABASE_RESPONSE",
        "Database returned an unexpected import result.",
        502
      );
    }

    // 11. Return safe result.
    return jsonResponse({
      success: true,
      imported_by: user.id,
      data: {
        success: true,
        message: "Scryfall printing imported successfully.",
        oracle_id: result.oracle_id,
        printing_id: result.printing_id,
        set_code: result.set_code
      }
    });

  } catch (error) {
    if (
      error?.name === "AuthError" ||
      error?.name === "ValidationError"
    ) {
      return errorResponse(
        error.code || "REQUEST_FAILED",
        error.message,
        error.status || 400
      );
    }

    console.error("Catalog import failed:", {
      code: error?.code || "UNKNOWN",
      status: error?.status || 500
    });

    return errorResponse(
      "CATALOG_IMPORT_ERROR",
      "Could not import the Scryfall printing.",
      error?.status === 503 ? 503 : 502
    );
  }
}

function isUuid(value) {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
  );
}

async function cancelResponse(response) {
  try {
    await response.body?.cancel();
  } catch {
    // Ignore cancellation errors.
  }
}

async function readLimitedRequest(request, maxBytes) {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength !== null) {
    if (!/^\d+$/.test(contentLength)) {
      throw new RequestSizeError();
    }

    if (Number(contentLength) > maxBytes) {
      throw new RequestSizeError();
    }
  }

  const contentType = request.headers.get("Content-Type") || "";

  if (!/^application\/json(?:\s*;|$)/i.test(contentType)) {
    throw new RequestTypeError();
  }

  return readLimitedStream(request.body, maxBytes);
}

async function readLimitedResponse(response, maxBytes) {
  return readLimitedStream(response.body, maxBytes);
}

async function readLimitedStream(stream, maxBytes) {
  if (!stream) {
    throw new Error("Empty response body.");
  }

  const reader = stream.getReader();

  const decoder = new TextDecoder("utf-8", {
    fatal: true
  });

  let total = 0;
  let output = "";

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) break;

      total += value.byteLength;

      if (total > maxBytes) {
        try {
          await reader.cancel();
        } catch {
          // Ignore cancellation errors.
        }

        throw new Error("Response too large.");
      }

      output += decoder.decode(value, {
        stream: true
      });
    }

    output += decoder.decode();

    return output;

  } finally {
    reader.releaseLock();
  }
}

class RequestSizeError extends Error {
  constructor() {
    super("Request body too large.");
    this.name = "ValidationError";
    this.code = "PAYLOAD_TOO_LARGE";
    this.status = 413;
  }
}

class RequestTypeError extends Error {
  constructor() {
    super("Content-Type must be application/json.");
    this.name = "ValidationError";
    this.code = "UNSUPPORTED_MEDIA_TYPE";
    this.status = 415;
  }
}
