
import { getConfig } from "./config.js";

const ALLOWED_METHODS = new Set([
  "GET",
  "POST",
  "DELETE"
]);

const REQUEST_TIMEOUT_MS = 10000;
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;

export function createSupabaseHeaders(env, accessToken = null) {
  const config = getConfig(env);

  const headers = new Headers({
    "apikey": config.supabasePublishableKey,
    "Authorization": `Bearer ${
      accessToken || config.supabasePublishableKey
    }`,
    "Content-Type": "application/json",
    "Accept": "application/json"
  });

  return headers;
}

export async function supabaseFetch(
  env,
  path,
  {
    method = "GET",
    accessToken = null,
    body = undefined,
    prefer = undefined
  } = {}
) {
  const config = getConfig(env);

  if (
    typeof path !== "string" ||
    !path.startsWith("/") ||
    path.startsWith("//") ||
    path.includes("..") ||
    path.includes("\\") ||
    path.includes("#") ||
    /[\u0000-\u001F\u007F]/.test(path)
  ) {
    throw new Error("Invalid Supabase API path");
  }

  if (!ALLOWED_METHODS.has(method)) {
    throw new Error("Unsupported Supabase HTTP method");
  }

  if (
    accessToken !== null &&
    (
      typeof accessToken !== "string" ||
      accessToken.length === 0 ||
      accessToken.length > 8192
    )
  ) {
    throw new Error("Invalid Supabase access token");
  }

  const headers = createSupabaseHeaders(env, accessToken);

  if (prefer !== undefined) {
    if (
      typeof prefer !== "string" ||
      prefer.length > 200
    ) {
      throw new Error("Invalid Supabase Prefer header");
    }

    headers.set("Prefer", prefer);
  }

  let response;

  try {
    response = await fetch(
      `${config.supabaseUrl}/rest/v1${path}`,
      {
        method,
        headers,
        body: body === undefined
          ? undefined
          : JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      }
    );
  } catch {
    const error = new Error("Supabase service unavailable");
    error.status = 503;
    error.code = "SUPABASE_UNAVAILABLE";
    throw error;
  }

  const contentLength = response.headers.get("Content-Length");

  if (
    contentLength !== null &&
    /^\d+$/.test(contentLength) &&
    Number(contentLength) > MAX_RESPONSE_BYTES
  ) {
    const error = new Error("Supabase response is too large");
    error.status = 502;
    error.code = "SUPABASE_RESPONSE_TOO_LARGE";
    throw error;
  }

  let responseText;

  try {
    responseText = await response.text();
  } catch {
    const error = new Error("Could not read Supabase response");
    error.status = 502;
    error.code = "SUPABASE_INVALID_RESPONSE";
    throw error;
  }

  if (
    new TextEncoder().encode(responseText).length >
    MAX_RESPONSE_BYTES
  ) {
    const error = new Error("Supabase response is too large");
    error.status = 502;
    error.code = "SUPABASE_RESPONSE_TOO_LARGE";
    throw error;
  }

  let data = null;

  if (responseText) {
    try {
      data = JSON.parse(responseText);
    } catch {
      const error = new Error("Supabase returned invalid JSON");
      error.status = 502;
      error.code = "SUPABASE_INVALID_RESPONSE";
      throw error;
    }
  }

  if (!response.ok) {
    const error = new Error("Supabase request failed");
    error.status = response.status;
    error.code = "SUPABASE_ERROR";
    throw error;
  }

  return {
    data,
    status: response.status,
    headers: response.headers
  };
}
