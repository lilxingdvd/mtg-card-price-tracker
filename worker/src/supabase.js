
import { getConfig } from "./config.js";

export function createSupabaseHeaders(env, accessToken = null) {
  const config = getConfig(env);

  const headers = new Headers({
    "apikey": config.supabasePublishableKey,
    "Authorization": `Bearer ${accessToken || config.supabasePublishableKey}`,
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
    path.includes("\\")
  ) {
    throw new Error("Invalid Supabase API path");
  }

  const headers = createSupabaseHeaders(env, accessToken);

  if (prefer) {
    headers.set("Prefer", prefer);
  }

  const response = await fetch(
    `${config.supabaseUrl}/rest/v1${path}`,
    {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body)
    }
  );

  const responseText = await response.text();

  let data = null;

  if (responseText) {
    try {
      data = JSON.parse(responseText);
    } catch {
      throw new Error("Supabase returned an invalid JSON response");
    }
  }

  if (!response.ok) {
    const error = new Error("Supabase request failed");
    error.status = response.status;
    error.code =
      data && typeof data.code === "string"
        ? data.code
        : "SUPABASE_ERROR";

    throw error;
  }

  return {
    data,
    status: response.status,
    headers: response.headers
  };
}
