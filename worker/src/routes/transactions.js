
import {
  requireAuth,
  getBearerToken
} from "../middleware/auth.js";

import {
  parsePagination,
  parseJsonBody,
  requireUuid,
  requireString,
  requirePositiveInteger,
  ValidationError
} from "../middleware/validation.js";

import {
  supabaseFetch,
  SupabaseError
} from "../supabase.js";

import {
  jsonResponse,
  errorResponse
} from "../response.js";

const ALLOWED_FIELDS = new Set([
  "portfolio_id",
  "printing_id",
  "transaction_type",
  "quantity",
  "unit_price",
  "fees",
  "idempotency_key",
  "transacted_at",
  "notes"
]);

const MONEY_PATTERN =
  /^(?:0|[1-9]\d{0,11})(?:\.\d{1,8})?$/;

function requireMoney(value, field) {
  if (
    typeof value !== "number" &&
    typeof value !== "string"
  ) {
    throw new ValidationError(
      `${field} must be a valid monetary amount.`
    );
  }

  const normalized = String(value);

  if (!MONEY_PATTERN.test(normalized)) {
    throw new ValidationError(
      `${field} must have up to 12 integer digits and 8 decimal places.`
    );
  }

  return normalized;
}

function requireTimestamp(value) {
  if (typeof value !== "string") {
    throw new ValidationError(
      "transacted_at must be an ISO 8601 timestamp."
    );
  }

  const pattern =
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;

  if (
    !pattern.test(value) ||
    !Number.isFinite(Date.parse(value))
  ) {
    throw new ValidationError(
      "transacted_at must be a valid ISO 8601 timestamp with timezone."
    );
  }

  return value;
}

function mapTransactionError(error) {
  if (error instanceof ValidationError) {
    return errorResponse(
      error.code || "VALIDATION_ERROR",
      error.message,
      error.status || 400
    );
  }

  if (error?.name === "AuthError") {
    return errorResponse(
      error.code || "AUTHENTICATION_REQUIRED",
      error.message,
      error.status || 401
    );
  }

  if (error instanceof SupabaseError) {
    const databaseErrors = {
      "P0001": [
        "INSUFFICIENT_QUANTITY",
        "Not enough cards are available to complete this sale.",
        409
      ],
      "P0002": [
        "PORTFOLIO_NOT_FOUND",
        "Portfolio was not found.",
        404
      ],
      "42501": [
        "PERMISSION_DENIED",
        "You do not have permission to perform this transaction.",
        403
      ],
      "22023": [
        "INVALID_TRANSACTION",
        "Transaction data is invalid or conflicts with an existing request.",
        400
      ],
      "22003": [
        "NUMERIC_OVERFLOW",
        "The transaction amount exceeds the supported limit.",
        400
      ],
      "23505": [
        "TRANSACTION_CONFLICT",
        "The transaction conflicts with an existing record.",
        409
      ]
    };

    const mapped = databaseErrors[error.dbCode];

    if (mapped) {
      return errorResponse(
        mapped[0],
        mapped[1],
        mapped[2]
      );
    }

    if (error.status === 401 || error.status === 403) {
      return errorResponse(
        "PERMISSION_DENIED",
        "The database rejected this request.",
        error.status
      );
    }

    if (error.status === 503) {
      return errorResponse(
        "DATABASE_UNAVAILABLE",
        "The database service is temporarily unavailable.",
        503
      );
    }

    return errorResponse(
      "TRANSACTION_FAILED",
      "Could not process the transaction.",
      502
    );
  }

  console.error("Transaction operation failed:", {
    code: error?.code || "UNKNOWN",
    status: error?.status || 500
  });

  return errorResponse(
    "INTERNAL_SERVER_ERROR",
    "An unexpected server error occurred.",
    500
  );
}

export async function handleTransactions(request, env) {
  try {
    const user = await requireAuth(request, env);
    const accessToken = getBearerToken(request);
    const url = new URL(request.url);
    const method = request.method.toUpperCase();

    // GET: Transaction history.
    if (method === "GET") {
      const { limit, offset } = parsePagination(url, {
        defaultLimit: 30,
        maxLimit: 100
      });

      const portfolioId = requireUuid(
        url.searchParams.get("portfolio_id"),
        "portfolio_id"
      );

      const params = new URLSearchParams();

      params.set(
        "select",
        "id,portfolio_id,printing_id,transaction_type,quantity,unit_price,fees,currency,transacted_at,notes,cost_basis,realized_profit,created_at"
      );

      params.set("user_id", `eq.${user.id}`);
      params.set("portfolio_id", `eq.${portfolioId}`);

      const transactionType =
        url.searchParams.get("transaction_type");

      if (transactionType !== null) {
        if (!["buy", "sell"].includes(transactionType)) {
          throw new ValidationError(
            "transaction_type must be buy or sell."
          );
        }

        params.set(
          "transaction_type",
          `eq.${transactionType}`
        );
      }

      const printingId =
        url.searchParams.get("printing_id");

      if (printingId !== null) {
        params.set(
          "printing_id",
          `eq.${requireUuid(printingId, "printing_id")}`
        );
      }

      params.set(
        "order",
        "transacted_at.desc,id.desc"
      );

      params.set("limit", String(limit));
      params.set("offset", String(offset));

      const result = await supabaseFetch(
        env,
        `/portfolio_transactions?${params.toString()}`,
        { accessToken }
      );

      if (!Array.isArray(result.data)) {
        throw new Error(
          "Unexpected transaction history response"
        );
      }

      return jsonResponse({
        success: true,
        data: result.data,
        pagination: {
          limit,
          offset,
          returned: result.data.length
        }
      });
    }

    // POST: Execute buy or sell through PostgreSQL RPC.
    if (method === "POST") {
      const body = await parseJsonBody(request);

      const unknownFields = Object.keys(body).filter(
        key => !ALLOWED_FIELDS.has(key)
      );

      if (unknownFields.length > 0) {
        throw new ValidationError(
          "Request contains unsupported fields."
        );
      }

      const portfolioId = requireUuid(
        body.portfolio_id,
        "portfolio_id"
      );

      const printingId = requireUuid(
        body.printing_id,
        "printing_id"
      );

      if (!["buy", "sell"].includes(body.transaction_type)) {
        throw new ValidationError(
          "transaction_type must be buy or sell."
        );
      }

      const quantity = requirePositiveInteger(
        body.quantity,
        "quantity"
      );

      const unitPrice = requireMoney(
        body.unit_price,
        "unit_price"
      );

      const fees = body.fees === undefined
        ? "0"
        : requireMoney(body.fees, "fees");

      const idempotencyKey = requireString(
        body.idempotency_key,
        "idempotency_key",
        {
          min: 16,
          max: 128
        }
      );

      const transactedAt = requireTimestamp(
        body.transacted_at
      );

      let notes = null;

      if (body.notes !== undefined && body.notes !== null) {
        notes = requireString(
          body.notes,
          "notes",
          {
            min: 0,
            max: 1000
          }
        );
      }

      const result = await supabaseFetch(
        env,
        "/rpc/execute_portfolio_transaction",
        {
          method: "POST",
          accessToken,
          body: {
            p_portfolio_id: portfolioId,
            p_printing_id: printingId,
            p_transaction_type: body.transaction_type,
            p_quantity: quantity,
            p_unit_price: unitPrice,
            p_fees: fees,
            p_idempotency_key: idempotencyKey,
            p_transacted_at: transactedAt,
            p_notes: notes
          }
        }
      );

      const data = result.data;

      if (
        !data ||
        typeof data !== "object" ||
        Array.isArray(data) ||
        data.success !== true ||
        typeof data.replayed !== "boolean" ||
        !data.transaction ||
        typeof data.transaction !== "object" ||
        Array.isArray(data.transaction)
      ) {
        throw new Error(
          "Unexpected transaction RPC response"
        );
      }

      if (
        data.transaction.user_id !== user.id ||
        data.transaction.portfolio_id !== portfolioId ||
        data.transaction.printing_id !== printingId ||
        data.transaction.idempotency_key !== idempotencyKey
      ) {
        throw new Error(
          "Transaction response ownership mismatch"
        );
      }

      if (
        !data.replayed &&
        (
          !data.position ||
          typeof data.position !== "object" ||
          data.position.portfolio_id !== portfolioId ||
          data.position.user_id !== user.id ||
          data.position.printing_id !== printingId
        )
      ) {
        throw new Error(
          "Transaction position response is invalid"
        );
      }

      return jsonResponse({
        success: true,
        replayed: data.replayed,
        message: data.replayed
          ? "Transaction was already processed."
          : "Transaction completed successfully.",
        data: {
          transaction: data.transaction,
          position: data.position || null
        }
      }, data.replayed ? 200 : 201);
    }

    return errorResponse(
      "METHOD_NOT_ALLOWED",
      "Method not allowed.",
      405
    );

  } catch (error) {
    return mapTransactionError(error);
  }
}
