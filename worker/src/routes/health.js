
import { getConfig } from "../config.js";
import { supabaseFetch } from "../supabase.js";
import { jsonResponse } from "../response.js";

export async function handleHealth(request, env) {
  const checkedAt = new Date().toISOString();

  try {
    // Verify required environment variables.
    getConfig(env);

    // Verify actual database connectivity.
    const result = await supabaseFetch(
      env,
      "/cards?select=oracle_id&limit=1"
    );

    return jsonResponse({
      success: true,
      service: "MTG Card Price Tracker",
      status: "healthy",
      checks: {
        worker: "connected",
        configuration: "valid",
        database: "connected"
      },
      database_test: {
        query_successful: true,
        returned_rows: Array.isArray(result.data)
          ? result.data.length
          : null
      },
      checked_at: checkedAt
    }, 200);

  } catch (error) {
    console.error("Health check failed:", error);

    return jsonResponse({
      success: false,
      service: "MTG Card Price Tracker",
      status: "unhealthy",
      checks: {
        worker: "connected",
        configuration: "unknown",
        database: "unavailable"
      },
      error: "HEALTH_CHECK_FAILED",
      message: "A required service could not be verified.",
      checked_at: checkedAt
    }, 503);
  }
}
