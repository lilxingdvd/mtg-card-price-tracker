
import { requireAuth } from "../middleware/auth.js";
import { getConfig } from "../config.js";
import { jsonResponse, errorResponse } from "../response.js";

const MAX_BODY_SIZE = 32768;

export async function handleCatalogImport(request, env) {
  try {
    // Require a valid Supabase member session.
    const user = await requireAuth(request, env);

    if (request.method !== "POST") {
      return errorResponse(
        "METHOD_NOT_ALLOWED",
        "Only POST is allowed.",
        405
      );
    }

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
      return errorResponse(
        "PAYLOAD_TOO_LARGE",
        "Request body is too large.",
        413
      );
    }

    const rawBody = await request.text();

    if (new TextEncoder().encode(rawBody).length > MAX_BODY_SIZE) {
      return errorResponse(
        "PAYLOAD_TOO_LARGE",
        "Request body is too large.",
        413
      );
    }

    let body;

    try {
      body = JSON.parse(rawBody);
    } catch {
      return errorResponse(
        "INVALID_JSON",
        "Request body must contain valid JSON.",
        400
      );
    }

    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body)
    ) {
      return errorResponse(
        "INVALID_BODY",
        "Request body must be a JSON object.",
        400
      );
    }

    const allowedFields = ["set", "card", "printing"];

    if (
      Object.keys(body).some(
        key => !allowedFields.includes(key)
      )
    ) {
      return errorResponse(
        "UNKNOWN_FIELDS",
        "Request contains unsupported fields.",
        400
      );
    }

    if (
      !body.set ||
      !body.card ||
      !body.printing ||
      typeof body.set !== "object" ||
      typeof body.card !== "object" ||
      typeof body.printing !== "object" ||
      Array.isArray(body.set) ||
      Array.isArray(body.card) ||
      Array.isArray(body.printing)
    ) {
      return errorResponse(
        "INVALID_IMPORT_DATA",
        "Set, card and printing objects are required.",
        400
      );
    }

    const config = getConfig(env);

    const rpcResponse = await fetch(
      `${config.supabaseUrl}/rest/v1/rpc/import_scryfall_printing`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "apikey": config.supabasePublishableKey,
          "Authorization": `Bearer ${getToken(request)}`,
          "Prefer": "return=representation"
        },
        body: JSON.stringify({
          p_import_secret: env.CATALOG_IMPORT_SECRET,
          p_set: body.set,
          p_card: body.card,
          p_printing: body.printing
        })
      }
    );

    const resultText = await rpcResponse.text();

    let result;

    try {
      result = resultText ? JSON.parse(resultText) : null;
    } catch {
      result = null;
    }

    if (!rpcResponse.ok) {
      const status =
        rpcResponse.status === 401 ||
        rpcResponse.status === 403
          ? 403
          : rpcResponse.status === 400
            ? 400
            : 502;

      return errorResponse(
        "CATALOG_IMPORT_FAILED",
        "The database rejected the catalog import.",
        status
      );
    }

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
  const authorization =
    request.headers.get("Authorization");

  const match = authorization?.match(
    /^Bearer\s+(\S+)$/i
  );

  if (!match) {
    throw new Error("Missing access token.");
  }

  return match[1];
}
