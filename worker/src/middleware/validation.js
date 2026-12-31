
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const INTEGER_PATTERN = /^(?:0|[1-9]\d*)$/;

const MAX_BODY_BYTES = 16384;
const MAX_NUMERIC_VALUE = 1000000000;

export class ValidationError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = "ValidationError";
    this.status = status;
    this.code = "VALIDATION_ERROR";
  }
}

export function isUuid(value) {
  return (
    typeof value === "string" &&
    UUID_PATTERN.test(value)
  );
}

export function requireUuid(value, field = "id") {
  if (!isUuid(value)) {
    throw new ValidationError(
      `${field} must be a valid UUID`
    );
  }

  return value;
}

export function requireString(
  value,
  field,
  { min = 1, max = 200, trim = true } = {}
) {
  if (
    typeof value !== "string" ||
    !Number.isSafeInteger(min) ||
    !Number.isSafeInteger(max) ||
    min < 0 ||
    max < min
  ) {
    throw new ValidationError(
      `${field} must be a valid string`
    );
  }

  const result = trim ? value.trim() : value;

  if (
    result.length < min ||
    result.length > max
  ) {
    throw new ValidationError(
      `${field} must contain ${min}-${max} characters`
    );
  }

  return result;
}

export function requirePositiveInteger(
  value,
  field = "quantity"
) {
  if (
    typeof value !== "number" &&
    typeof value !== "string"
  ) {
    throw new ValidationError(
      `${field} must be a positive integer`
    );
  }

  if (
    typeof value === "string" &&
    !/^[1-9]\d*$/.test(value)
  ) {
    throw new ValidationError(
      `${field} must be a positive integer`
    );
  }

  const number = Number(value);

  if (
    !Number.isSafeInteger(number) ||
    number <= 0
  ) {
    throw new ValidationError(
      `${field} must be a positive integer`
    );
  }

  return number;
}

export function requireNonNegativeNumber(
  value,
  field = "value"
) {
  if (
    typeof value !== "number" &&
    typeof value !== "string"
  ) {
    throw new ValidationError(
      `${field} must be a valid number`
    );
  }

  if (
    typeof value === "string" &&
    !/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value)
  ) {
    throw new ValidationError(
      `${field} must be a valid non-negative number`
    );
  }

  const number = Number(value);

  if (
    !Number.isFinite(number) ||
    number < 0 ||
    number > MAX_NUMERIC_VALUE
  ) {
    throw new ValidationError(
      `${field} must be a valid non-negative number`
    );
  }

  return number;
}

export function requireEnum(
  value,
  allowed,
  field = "value"
) {
  if (
    !Array.isArray(allowed) ||
    !allowed.includes(value)
  ) {
    throw new ValidationError(
      `${field} contains an unsupported value`
    );
  }

  return value;
}

function parseIntegerParameter(
  value,
  defaultValue,
  field
) {
  if (value === null) {
    return defaultValue;
  }

  if (
    typeof value !== "string" ||
    !INTEGER_PATTERN.test(value)
  ) {
    throw new ValidationError(
      `${field} must be a non-negative integer`
    );
  }

  const number = Number(value);

  if (!Number.isSafeInteger(number)) {
    throw new ValidationError(
      `${field} is outside the supported range`
    );
  }

  return number;
}

export function parsePagination(
  url,
  { defaultLimit = 20, maxLimit = 100 } = {}
) {
  if (
    !Number.isSafeInteger(defaultLimit) ||
    !Number.isSafeInteger(maxLimit) ||
    defaultLimit < 1 ||
    maxLimit < defaultLimit
  ) {
    throw new ValidationError(
      "Invalid pagination configuration",
      500
    );
  }

  const limit = parseIntegerParameter(
    url.searchParams.get("limit"),
    defaultLimit,
    "limit"
  );

  const offset = parseIntegerParameter(
    url.searchParams.get("offset"),
    0,
    "offset"
  );

  if (limit < 1 || limit > maxLimit) {
    throw new ValidationError(
      `limit must be between 1 and ${maxLimit}`
    );
  }

  if (offset > 1000000) {
    throw new ValidationError(
      "offset must be between 0 and 1000000"
    );
  }

  return { limit, offset };
}

export async function parseJsonBody(
  request,
  maxBytes = MAX_BODY_BYTES
) {
  if (
    !Number.isSafeInteger(maxBytes) ||
    maxBytes < 1 ||
    maxBytes > MAX_BODY_BYTES
  ) {
    throw new ValidationError(
      "Invalid request body size configuration",
      500
    );
  }

  const contentType =
    request.headers.get("Content-Type") || "";

  if (
    !/^application\/json(?:\s*;|$)/i.test(contentType)
  ) {
    throw new ValidationError(
      "Content-Type must be application/json",
      415
    );
  }

  const rawLength =
    request.headers.get("Content-Length");

  if (rawLength !== null) {
    if (!/^\d+$/.test(rawLength)) {
      throw new ValidationError(
        "Invalid Content-Length",
        400
      );
    }

    const declaredLength = Number(rawLength);

    if (
      !Number.isSafeInteger(declaredLength) ||
      declaredLength > maxBytes
    ) {
      throw new ValidationError(
        "Request body is too large",
        413
      );
    }
  }

  if (!request.body) {
    throw new ValidationError(
      "Request body cannot be empty",
      400
    );
  }

  const reader = request.body.getReader();
  const chunks = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) break;

      totalBytes += value.byteLength;

      if (totalBytes > maxBytes) {
        await reader.cancel();

        throw new ValidationError(
          "Request body is too large",
          413
        );
      }

      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  if (totalBytes === 0) {
    throw new ValidationError(
      "Request body cannot be empty",
      400
    );
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;

  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  let text;

  try {
    text = new TextDecoder("utf-8", {
      fatal: true
    }).decode(combined);
  } catch {
    throw new ValidationError(
      "Request body contains invalid UTF-8",
      400
    );
  }

  let data;

  try {
    data = JSON.parse(text);
  } catch {
    throw new ValidationError(
      "Request body contains invalid JSON",
      400
    );
  }

  if (
    data === null ||
    typeof data !== "object" ||
    Array.isArray(data)
  ) {
    throw new ValidationError(
      "Request body must be a JSON object",
      400
    );
  }

  return data;
}
