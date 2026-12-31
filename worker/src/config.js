
export function getConfig(env) {
  const config = {
    supabaseUrl: env.SUPABASE_URL,
    supabasePublishableKey: env.SUPABASE_PUBLISHABLE_KEY
  };

  const missing = [];

  if (!config.supabaseUrl) {
    missing.push("SUPABASE_URL");
  }

  if (!config.supabasePublishableKey) {
    missing.push("SUPABASE_PUBLISHABLE_KEY");
  }

  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variables: ${missing.join(", ")}`
    );
  }

  let parsedUrl;

  try {
    parsedUrl = new URL(config.supabaseUrl);
  } catch {
    throw new Error("SUPABASE_URL is not a valid URL");
  }

  if (
    parsedUrl.protocol !== "https:" ||
    !parsedUrl.hostname.endsWith(".supabase.co")
  ) {
    throw new Error("SUPABASE_URL must be a valid Supabase HTTPS URL");
  }

  return {
    supabaseUrl: parsedUrl.origin,
    supabasePublishableKey: config.supabasePublishableKey
  };
}
