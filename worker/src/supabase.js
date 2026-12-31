
import { getConfig } from "./config.js";

const ALLOWED_METHODS = new Set([
  "GET",
  "POST",
  "DELETE"
]);

const REQUEST_TIMEOUT_MS = 10000;
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;

export class SupabaseError extends Error {
  constructor(status, code, dbCode = null) {
    super("Supabase request failed");
    this.name = "SupabaseError";
    this.status = status;
    this.code = code;
    this.dbCode =
      typeof dbCode === "string" &&
      /^[0-9A-Z]{5}$/.test(dbCode)
        ? dbCode
        : null;
  }
}

export function createSupabaseHeaders(env, accessToken = null) {
  const config = getConfig(env);

  return new Headers({
    "apikey": config.supabasePublishableKey,
    "Authorization": `Bearer ${
      accessToken || config.supabasePublishableKey
    }`,
    "Content-Type": "application/json",
    "Accept": "application/json"
  });
}

async function readLimitedResponse(response) {
  const contentLength = response.headers.get("Content-Length");

  if (
    contentLength !== null &&
    /^\d+$/.test(contentLength) &&
    Number(contentLength) > MAX_RESPONSE_BYTES
  ) {
    throw new SupabaseError(
      502,
      "SUPABASE_RESPONSE_TOO_LARGE"
    );
  }

  if (!response.body) {
    return "";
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

        throw new SupabaseError(
          502,
          "SUPABASE_RESPONSE_TOO_LARGE"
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

  try {
    return new TextDecoder("utf-8", {
      fatal: true
    }).decode(combined);
  } catch {
    throw new SupabaseError(
      502,
      "SUPABASE_INVALID_RESPONSE"
    );
  }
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

  const headers = createSupabaseHeaders(
    env,
    accessToken
  );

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
        signal: AbortSignal.timeout(
          REQUEST_TIMEOUT_MS
        )
      }
    );
  } catch {
    throw new SupabaseError(
      503,
      "SUPABASE_UNAVAILABLE"
    );
  }

  let responseText;

  try {
    responseText = await readLimitedResponse(response);
  } catch (error) {
    if (error instanceof SupabaseError) {
      throw error;
    }

    throw new SupabaseError(
      502,
      "SUPABASE_INVALID_RESPONSE"
    );
  }

  let data = null;

  if (responseText) {
    try {
      data = JSON.parse(responseText);
    } catch {
      throw new SupabaseError(
        502,
        "SUPABASE_INVALID_RESPONSE"
      );
    }
  }

  if (!response.ok) {
    const dbCode =
      data &&
      typeof data === "object" &&
      typeof data.code === "string"
        ? data.code
        : null;

    throw new SupabaseError(
      response.status,
      "SUPABASE_ERROR",
      dbCode
    );
  }

  return {
    data,
    status: response.status,
    headers: response.headers
  };
}
