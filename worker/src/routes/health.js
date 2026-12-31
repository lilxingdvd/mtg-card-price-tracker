
import { getConfig } from "../config.js";
import { supabaseFetch } from "../supabase.js";
import { jsonResponse } from "../response.js";

export async function handleHealth(request, env) {
  const checkedAt = new Date().toISOString();

  const checks = {
    worker: "connected",
    configuration: "not_checked",
    database: "not_checked"
  };

  try {
    getConfig(env);
    checks.configuration = "valid";
  } catch {
    checks.configuration = "invalid";

    return unhealthyResponse(
      checks,
      checkedAt
    );
  }

  try {
    const result = await supabaseFetch(
      env,
      "/cards?select=oracle_id&limit=1"
    );

    if (!Array.isArray(result.data)) {
      throw new Error("Unexpected database response");
    }

    checks.database = "connected";

    return jsonResponse({
      success: true,
      service: "MTG Card Price Tracker",
      status: "healthy",
      checks,
      database_test: {
        query_successful: true,
        returned_rows: result.data.length
      },
      checked_at: checkedAt
    }, 200);

  } catch (error) {
    checks.database = "unavailable";

    console.error("Health check failed:", {
      code: error?.code || "UNKNOWN",
      status: error?.status || 500
    });

    return unhealthyResponse(
      checks,
      checkedAt
    );
  }
}

function unhealthyResponse(checks, checkedAt) {
  return jsonResponse({
    success: false,
    service: "MTG Card Price Tracker",
    status: "unhealthy",
    checks,
    error: "HEALTH_CHECK_FAILED",
    message: "A required service could not be verified.",
    checked_at: checkedAt
  }, 503);
}
