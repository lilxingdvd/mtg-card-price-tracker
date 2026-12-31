
import { getConfig } from "../config.js";

const REQUEST_TIMEOUT_MS = 10000;
const MAX_RESPONSE_BYTES = 64 * 1024;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export class AuthError extends Error {
  constructor(
    message = "Authentication required",
    status = 401,
    code = "AUTHENTICATION_REQUIRED"
  ) {
    super(message);
    this.name = "AuthError";
    this.status = status;
    this.code = code;
  }
}

export function getBearerToken(request) {
  const authorization =
    request.headers.get("Authorization");

  if (!authorization) {
    throw new AuthError(
      "Missing authentication token"
    );
  }

  const match = authorization.match(
    /^Bearer\s+(\S+)$/i
  );

  if (!match || match[1].length > 8192) {
    throw new AuthError(
      "Invalid Authorization header"
    );
  }

  return match[1];
}

async function readAuthResponse(response) {
  const contentLength =
    response.headers.get("Content-Length");

  if (
    contentLength !== null &&
    /^\d+$/.test(contentLength) &&
    Number(contentLength) > MAX_RESPONSE_BYTES
  ) {
    throw new AuthError(
      "Authentication response too large",
      503,
      "AUTH_INVALID_RESPONSE"
    );
  }

  const contentType =
    response.headers.get("Content-Type") || "";

  if (
    !/^application\/json(?:\s*;|$)/i.test(contentType)
  ) {
    throw new AuthError(
      "Invalid authentication response",
      503,
      "AUTH_INVALID_RESPONSE"
    );
  }

  if (!response.body) {
    throw new AuthError(
      "Empty authentication response",
      503,
      "AUTH_INVALID_RESPONSE"
    );
  }

  const reader = response.body.getReader();
  const chunks = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) break;

      totalBytes += value.byteLength;

      if (totalBytes > MAX_RESPONSE_BYTES) {
        await reader.cancel();

        throw new AuthError(
          "Authentication response too large",
          503,
          "AUTH_INVALID_RESPONSE"
        );
      }

      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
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
    throw new AuthError(
      "Invalid authentication response",
      503,
      "AUTH_INVALID_RESPONSE"
    );
  }

  try {
    return JSON.parse(text);
  } catch {
    throw new AuthError(
      "Invalid authentication response",
      503,
      "AUTH_INVALID_RESPONSE"
    );
  }
}

export async function requireAuth(request, env) {
  const token = getBearerToken(request);

  let config;

  try {
    config = getConfig(env);
  } catch {
    throw new AuthError(
      "Authentication service is not configured",
      503,
      "AUTH_SERVICE_UNAVAILABLE"
    );
  }

  let response;

  try {
    response = await fetch(
      `${config.supabaseUrl}/auth/v1/user`,
      {
        method: "GET",
        headers: {
          "apikey": config.supabasePublishableKey,
          "Authorization": `Bearer ${token}`,
          "Accept": "application/json"
        },
        signal: AbortSignal.timeout(
          REQUEST_TIMEOUT_MS
        )
      }
    );
  } catch {
    throw new AuthError(
      "Authentication service unavailable",
      503,
      "AUTH_SERVICE_UNAVAILABLE"
    );
  }

  if (
    response.status === 401 ||
    response.status === 403
  ) {
    throw new AuthError(
      "Invalid or expired login session"
    );
  }

  if (!response.ok) {
    throw new AuthError(
      "Could not verify login session",
      503,
      "AUTH_VERIFICATION_FAILED"
    );
  }

  const user = await readAuthResponse(response);

  if (
    !user ||
    typeof user !== "object" ||
    Array.isArray(user) ||
    typeof user.id !== "string" ||
    !UUID_PATTERN.test(user.id)
  ) {
    throw new AuthError(
      "Invalid user identity"
    );
  }

  return {
    id: user.id,
    email: typeof user.email === "string"
      ? user.email
      : null
  };
}
