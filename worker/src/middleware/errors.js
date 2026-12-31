
import { errorResponse } from "../response.js";

export function handleError(error) {
  if (error?.name === "ValidationError") {
    return errorResponse(
      "VALIDATION_ERROR",
      error.message,
      error.status || 400
    );
  }

  if (error?.name === "AuthError") {
    return errorResponse(
      error.status === 503
        ? "AUTH_SERVICE_UNAVAILABLE"
        : "AUTHENTICATION_REQUIRED",
      error.message,
      error.status || 401
    );
  }

  if (
    Number.isInteger(error?.status) &&
    error.status >= 400 &&
    error.status <= 599
  ) {
    const safeErrors = {
      400: ["BAD_REQUEST", "The request contains invalid data."],
      401: ["UNAUTHORIZED", "Authentication is required."],
      403: ["FORBIDDEN", "You do not have permission to perform this action."],
      404: ["NOT_FOUND", "The requested resource was not found."],
      405: ["METHOD_NOT_ALLOWED", "The requested method is not allowed."],
      413: ["PAYLOAD_TOO_LARGE", "The request body is too large."],
      415: ["UNSUPPORTED_MEDIA_TYPE", "Unsupported content type."],
      429: ["RATE_LIMITED", "Too many requests. Please try again later."],
      502: ["BAD_GATEWAY", "An external service returned an invalid response."],
      503: ["SERVICE_UNAVAILABLE", "A required service is temporarily unavailable."]
    };

    const [code, message] = safeErrors[error.status] || [
      "REQUEST_FAILED",
      "The request could not be completed."
    ];

    return errorResponse(code, message, error.status);
  }

  return errorResponse(
    "INTERNAL_SERVER_ERROR",
    "An unexpected server error occurred.",
    500
  );
}
