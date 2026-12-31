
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

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const TIMESTAMP_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?(Z|([+-])(\d{2}):(\d{2}))$/;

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

function normalizeMoney(value) {
  const text = String(value);

  if (!MONEY_PATTERN.test(text)) {
    throw new Error(
      "Invalid monetary value from database."
    );
  }

  const parts = text.split(".");
  const integerPart = parts[0].replace(/^0+(?=\d)/, "");
  const decimalPart = (parts[1] || "").replace(/0+$/, "");

  return decimalPart
    ? `${integerPart}.${decimalPart}`
    : integerPart;
}

/**
 * Convert an ISO 8601 timestamp into exact Unix microseconds.
 *
 * Supports:
 * - Z
 * - +HH:MM / -HH:MM
 * - 1 to 6 fractional-second digits
 *
 * BigInt is used to avoid losing microsecond precision.
 */
function timestampToMicroseconds(value) {
  if (typeof value !== "string") {
    return null;
  }

  const match = value.match(TIMESTAMP_PATTERN);

  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);

  const fraction = match[7] || "";

  const timezoneSign = match[9] || "+";

  const timezoneHour = match[10]
    ? Number(match[10])
    : 0;

  const timezoneMinute = match[11]
    ? Number(match[11])
    : 0;

  if (
    year < 1 ||
    year > 9999 ||
    month < 1 ||
    month > 12 ||
    hour > 23 ||
    minute > 59 ||
    second > 59 ||
    timezoneHour > 14 ||
    timezoneMinute > 59 ||
    (
      timezoneHour === 14 &&
      timezoneMinute !== 0
    )
  ) {
    return null;
  }

  const leapYear =
    year % 4 === 0 &&
    (year % 100 !== 0 || year % 400 === 0);

  const daysInMonth = [
    31,
    leapYear ? 29 : 28,
    31,
    30,
    31,
    30,
    31,
    31,
    30,
    31,
    30,
    31
  ];

  if (
    day < 1 ||
    day > daysInMonth[month - 1]
  ) {
    return null;
  }

  /*
   * Construct the UTC date without Date.UTC's
   * special handling of years 0 through 99.
   */
  const date = new Date(0);

  date.setUTCFullYear(
    year,
    month - 1,
    day
  );

  date.setUTCHours(
    hour,
    minute,
    second,
    0
  );

  const localMilliseconds = date.getTime();

  if (!Number.isFinite(localMilliseconds)) {
    return null;
  }

  const offsetMinutes =
    (timezoneSign === "+" ? 1 : -1) *
    (
      timezoneHour * 60 +
      timezoneMinute
    );

  /*
   * ISO offset:
   * +07:00 means local time is ahead of UTC,
   * therefore subtract 7 hours to obtain UTC.
   */
  const utcMilliseconds =
    localMilliseconds -
    offsetMinutes * 60 * 1000;

  /*
   * Pad fractional seconds to exactly 6 digits.
   * Example:
   * .1      -> 100000 microseconds
   * .123    -> 123000 microseconds
   * .123456 -> 123456 microseconds
   */
  const microsecondPart = fraction.padEnd(6, "0");

  return (
    BigInt(utcMilliseconds) * 1000n +
    BigInt(microsecondPart || "0")
  );
}

function sameTimestamp(first, second) {
  const firstTime =
    timestampToMicroseconds(first);

  const secondTime =
    timestampToMicroseconds(second);

  return (
    firstTime !== null &&
    secondTime !== null &&
    firstTime === secondTime
  );
}

function requireTimestamp(value) {
  const timestamp =
    timestampToMicroseconds(value);

  if (timestamp === null) {
    throw new ValidationError(
      "transacted_at must be a valid ISO 8601 timestamp with timezone and up to 6 fractional-second digits."
    );
  }

  return value;
}

function sanitizeTransaction(transaction) {
  if (
    !transaction ||
    typeof transaction !== "object" ||
    Array.isArray(transaction)
  ) {
    throw new Error(
      "Invalid transaction object."
    );
  }

  const requiredUuidFields = [
    "id",
    "portfolio_id",
    "printing_id"
  ];

  for (const field of requiredUuidFields) {
    if (!UUID_PATTERN.test(transaction[field] || "")) {
      throw new Error(
        `Invalid transaction field: ${field}`
      );
    }
  }

  if (
    !["buy", "sell"].includes(
      transaction.transaction_type
    )
  ) {
    throw new Error(
      "Invalid transaction type."
    );
  }

  if (
    !Number.isSafeInteger(transaction.quantity) ||
    transaction.quantity <= 0
  ) {
    throw new Error(
      "Invalid transaction quantity."
    );
  }

  if (
    transaction.currency !== "USD" ||
    (
      typeof transaction.unit_price !== "string" &&
      typeof transaction.unit_price !== "number"
    ) ||
    (
      typeof transaction.fees !== "string" &&
      typeof transaction.fees !== "number"
    )
  ) {
    throw new Error(
      "Invalid transaction monetary data."
    );
  }

  const unitPrice = normalizeMoney(
    transaction.unit_price
  );

  const fees = normalizeMoney(
    transaction.fees
  );

  const transactedAt = requireTimestamp(
    transaction.transacted_at
  );

  return {
    id: transaction.id,
    portfolio_id: transaction.portfolio_id,
    printing_id: transaction.printing_id,
    transaction_type: transaction.transaction_type,
    quantity: transaction.quantity,
    unit_price: unitPrice,
    fees,
    currency: transaction.currency,
    transacted_at: transactedAt,
    notes: transaction.notes ?? null,
    cost_basis: transaction.cost_basis == null
      ? null
      : normalizeMoney(transaction.cost_basis),
    realized_profit: transaction.realized_profit == null
      ? null
      : normalizeMoney(transaction.realized_profit),
    created_at: transaction.created_at
  };
}

function sanitizePosition(
  position,
  userId,
  portfolioId,
  printingId
) {
  if (
    !position ||
    typeof position !== "object" ||
    Array.isArray(position) ||
    position.user_id !== userId ||
    position.portfolio_id !== portfolioId ||
    position.printing_id !== printingId ||
    !UUID_PATTERN.test(position.id || "") ||
    !Number.isSafeInteger(position.quantity) ||
    position.quantity < 0
  ) {
    throw new Error(
      "Invalid transaction position."
    );
  }

  if (
    position.total_cost === null ||
    position.total_cost === undefined
  ) {
    throw new Error(
      "Invalid position cost."
    );
  }

  return {
    id: position.id,
    portfolio_id: position.portfolio_id,
    printing_id: position.printing_id,
    quantity: position.quantity,
    total_cost: normalizeMoney(position.total_cost),
    updated_at: position.updated_at
  };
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

    if (
      error.status === 401 ||
      error.status === 403
    ) {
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
        "id,portfolio_id,printing_id,transaction_type,quantity,unit_price,fees,currency,transacted_at,notes,cost_basis,realized_profit,created_at,user_id"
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
          "Unexpected transaction history response."
        );
      }

      const data = result.data.map(transaction => {
        if (transaction.user_id !== user.id) {
          throw new Error(
            "Transaction ownership mismatch."
          );
        }

        if (transaction.portfolio_id !== portfolioId) {
          throw new Error(
            "Transaction portfolio mismatch."
          );
        }

        return sanitizeTransaction(transaction);
      });

      return jsonResponse({
        success: true,
        data,
        pagination: {
          limit,
          offset,
          returned: data.length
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

      if (
        body.notes !== undefined &&
        body.notes !== null
      ) {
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
        typeof data.replayed !== "boolean"
      ) {
        throw new Error(
          "Unexpected transaction RPC response."
        );
      }

      const transaction = sanitizeTransaction(
        data.transaction
      );

      if (
        data.transaction.user_id !== user.id ||
        transaction.portfolio_id !== portfolioId ||
        transaction.printing_id !== printingId ||
        data.transaction.idempotency_key !== idempotencyKey ||
        transaction.transaction_type !== body.transaction_type ||
        transaction.quantity !== quantity ||
        normalizeMoney(transaction.unit_price) !==
          normalizeMoney(unitPrice) ||
        normalizeMoney(transaction.fees) !==
          normalizeMoney(fees) ||
        !sameTimestamp(
          transaction.transacted_at,
          transactedAt
        )
      ) {
        throw new Error(
          "Transaction response validation failed."
        );
      }

      let position = null;

      if (!data.replayed) {
        position = sanitizePosition(
          data.position,
          user.id,
          portfolioId,
          printingId
        );
      }

      return jsonResponse({
        success: true,
        replayed: data.replayed,
        message: data.replayed
          ? "Transaction was already processed."
          : "Transaction completed successfully.",
        data: {
          transaction,
          position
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
