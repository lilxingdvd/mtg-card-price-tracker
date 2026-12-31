
export function isUuid(value) {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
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
  if (typeof value !== "string") {
    throw new ValidationError(`${field} must be a string`);
  }

  const result = trim ? value.trim() : value;

  if (result.length < min || result.length > max) {
    throw new ValidationError(
      `${field} must contain ${min}-${max} characters`
    );
  }

  return result;
}

export function requirePositiveInteger(value, field = "quantity") {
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
  const number = Number(value);

  if (
    !Number.isFinite(number) ||
    number < 0 ||
    number > 1000000000
  ) {
    throw new ValidationError(
      `${field} must be a valid non-negative number`
    );
  }

  return number;
}

export function requireEnum(value, allowed, field = "value") {
  if (!Array.isArray(allowed) || !allowed.includes(value)) {
    throw new ValidationError(
      `${field} contains an unsupported value`
    );
  }

  return value;
}

export function parsePagination(url, {
  defaultLimit = 20,
  maxLimit = 100
} = {}) {
  const rawLimit = url.searchParams.get("limit");
  const rawOffset = url.searchParams.get("offset");

  const limit = rawLimit === null
    ? defaultLimit
    : Number(rawLimit);

  const offset = rawOffset === null
    ? 0
    : Number(rawOffset);

  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > maxLimit
  ) {
    throw new ValidationError(
      `limit must be between 1 and ${maxLimit}`
    );
  }

  if (
    !Number.isSafeInteger(offset) ||
    offset < 0
  ) {
    throw new ValidationError(
      "offset must be a non-negative integer"
    );
  }

  return { limit, offset };
}

export async function parseJsonBody(request, maxBytes = 16384) {
  const contentType = request.headers.get("Content-Type") || "";

  if (!contentType.toLowerCase().includes("application/json")) {
    throw new ValidationError(
      "Content-Type must be application/json",
      415
    );
  }

  const contentLength = Number(
    request.headers.get("Content-Length") || 0
  );

  if (contentLength > maxBytes) {
    throw new ValidationError(
      "Request body is too large",
      413
    );
  }

  const text = await request.text();

  if (new TextEncoder().encode(text).length > maxBytes) {
    throw new ValidationError(
      "Request body is too large",
      413
    );
  }

  try {
    const data = JSON.parse(text);

    if (
      data === null ||
      typeof data !== "object" ||
      Array.isArray(data)
    ) {
      throw new Error("Expected JSON object");
    }

    return data;
  } catch {
    throw new ValidationError(
      "Request body contains invalid JSON"
    );
  }
}

export class ValidationError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = "ValidationError";
    this.status = status;
    this.code = "VALIDATION_ERROR";
  }
}
