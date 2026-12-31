
import { errorResponse } from "../response.js";

const SUPABASE_ERRORS = {
  400: ["BAD_REQUEST", "The request contains invalid data."],
  401: ["UNAUTHORIZED", "Authentication is required."],
  403: ["FORBIDDEN", "You do not have permission to perform this action."],
  404: ["NOT_FOUND", "The requested resource was not found."],
  408: ["UPSTREAM_TIMEOUT", "The external service timed out."],
  409: ["CONFLICT", "The request conflicts with existing data."],
  413: ["UPSTREAM_RESPONSE_TOO_LARGE", "The external response is too large."],
  429: ["RATE_LIMITED", "Too many requests. Please try again later."],
  502: ["BAD_GATEWAY", "An external service returned an invalid response."],
  503: ["SERVICE_UNAVAILABLE", "A required service is temporarily unavailable."]
};

const HTTP_ERRORS = {
  400: ["BAD_REQUEST", "The request contains invalid data."],
  401: ["UNAUTHORIZED", "Authentication is required."],
  403: ["FORBIDDEN", "You do not have permission to perform this action."],
  404: ["NOT_FOUND", "The requested resource was not found."],
  405: ["METHOD_NOT_ALLOWED", "The requested method is not allowed."],
  408: ["REQUEST_TIMEOUT", "The request timed out."],
  413: ["PAYLOAD_TOO_LARGE", "The request body is too large."],
  415: ["UNSUPPORTED_MEDIA_TYPE", "Unsupported content type."],
  429: ["RATE_LIMITED", "Too many requests. Please try again later."],
  500: ["INTERNAL_SERVER_ERROR", "An unexpected server error occurred."],
  502: ["BAD_GATEWAY", "An external service returned an invalid response."],
  503: ["SERVICE_UNAVAILABLE", "A required service is temporarily unavailable."],
  504: ["GATEWAY_TIMEOUT", "An external service timed out."]
};

export function handleError(error) {
  if (error?.name === "ValidationError") {
    return errorResponse(
      error.code || "VALIDATION_ERROR",
      error.message,
      error.status || 400
    );
  }

  if (error?.name === "AuthError") {
    return errorResponse(
      error.code || "AUTHENTICATION_REQUIRED",
      error.message,
      error.status || 401
    );
  }

  if (error?.name === "SupabaseError") {
    const mapped = SUPABASE_ERRORS[error.status];

    if (mapped) {
      return errorResponse(
        mapped[0],
        mapped[1],
        error.status
      );
    }

    return errorResponse(
      "UPSTREAM_ERROR",
      "The external service request failed.",
      502
    );
  }

  if (
    Number.isInteger(error?.status) &&
    error.status >= 400 &&
    error.status <= 599
  ) {
    const mapped = HTTP_ERRORS[error.status];

    if (mapped) {
      return errorResponse(
        mapped[0],
        mapped[1],
        error.status
      );
    }
  }

  return errorResponse(
    "INTERNAL_SERVER_ERROR",
    "An unexpected server error occurred.",
    500
  );
}
