
import { getConfig } from "../config.js";

export class AuthError extends Error {
  constructor(message = "Authentication required", status = 401) {
    super(message);
    this.name = "AuthError";
    this.status = status;
    this.code = "AUTHENTICATION_REQUIRED";
  }
}

export function getBearerToken(request) {
  const authorization = request.headers.get("Authorization");

  if (!authorization) {
    throw new AuthError("Missing authentication token");
  }

  const match = authorization.match(/^Bearer\s+(\S+)$/i);

  if (!match) {
    throw new AuthError("Invalid Authorization header");
  }

  return match[1];
}

export async function requireAuth(request, env) {
  const token = getBearerToken(request);
  const config = getConfig(env);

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
        }
      }
    );
  } catch {
    const error = new Error("Authentication service unavailable");
    error.status = 503;
    error.code = "AUTH_SERVICE_UNAVAILABLE";
    throw error;
  }

  if (response.status === 401 || response.status === 403) {
    throw new AuthError("Invalid or expired login session");
  }

  if (!response.ok) {
    const error = new Error("Could not verify login session");
    error.status = 503;
    error.code = "AUTH_VERIFICATION_FAILED";
    throw error;
  }

  let user;

  try {
    user = await response.json();
  } catch {
    const error = new Error("Invalid authentication response");
    error.status = 503;
    error.code = "AUTH_INVALID_RESPONSE";
    throw error;
  }

  if (
    !user ||
    typeof user.id !== "string" ||
    !user.id
  ) {
    throw new AuthError("Invalid user identity");
  }

  return {
    id: user.id,
    email: typeof user.email === "string" ? user.email : null
  };
}
