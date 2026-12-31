
export function isUuid(value) {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
  );
}

export function requireUuid(value, field = "id") {
  if (!isUuid(value)) {
    throw new ValidationError(`${field} must be a valid UUID`);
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
  if (
    value === null ||
    value === undefined ||
    value === "" ||
    (typeof value !== "number" && typeof value !== "string")
  ) {
    throw new ValidationError(`${field} must be a positive integer`);
  }

  const number = Number(value);

  if (!Number.isSafeInteger(number) || number <= 0) {
    throw new ValidationError(`${field} must be a positive integer`);
  }

  return number;
}

export function requireNonNegativeNumber(value, field = "value") {
  if (
    value === null ||
    value === undefined ||
    value === "" ||
    (typeof value !== "number" && typeof value !== "string")
  ) {
    throw new ValidationError(`${field} must be a valid number`);
  }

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

export function parsePagination(
  url,
  { defaultLimit = 20, maxLimit = 100 } = {}
) {
  const rawLimit = url.searchParams.get("limit");
  const rawOffset = url.searchParams.get("offset");

  const limit = rawLimit === null ? defaultLimit : Number(rawLimit);
  const offset = rawOffset === null ? 0 : Number(rawOffset);

  if (
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > maxLimit
  ) {
    throw new ValidationError(
      `limit must be between 1 and ${maxLimit}`
    );
  }

  if (
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    offset > 1000000
  ) {
    throw new ValidationError(
      "offset must be between 0 and 1000000"
    );
  }

  return { limit, offset };
}

export async function parseJsonBody(request, maxBytes = 16384) {
  const contentType = request.headers.get("Content-Type") || "";

  if (!/^application\/json(?:\s*;|$)/i.test(contentType)) {
    throw new ValidationError(
      "Content-Type must be application/json",
      415
    );
  }

  const rawLength = request.headers.get("Content-Length");

  if (rawLength !== null) {
    if (!/^\d+$/.test(rawLength)) {
      throw new ValidationError("Invalid Content-Length", 400);
    }

    if (Number(rawLength) > maxBytes) {
      throw new ValidationError("Request body is too large", 413);
    }
  }

  let text;

  try {
    text = await request.text();
  } catch {
    throw new ValidationError("Could not read request body", 400);
  }

  if (new TextEncoder().encode(text).length > maxBytes) {
    throw new ValidationError("Request body is too large", 413);
  }

  if (!text.trim()) {
    throw new ValidationError("Request body cannot be empty", 400);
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

export class ValidationError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = "ValidationError";
    this.status = status;
    this.code = "VALIDATION_ERROR";
  }
}
