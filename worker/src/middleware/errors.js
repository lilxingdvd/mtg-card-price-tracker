
import { errorResponse } from "../response.js";

export function handleError(error) {
  // Validation errors
  if (error?.name === "ValidationError") {
    return errorResponse(
      error.code || "VALIDATION_ERROR",
      error.message,
      error.status || 400
    );
  }

  // Authentication errors
  if (error?.name === "AuthError") {
    return errorResponse(
      error.code || "AUTHENTICATION_REQUIRED",
      error.message,
      error.status || 401
    );
  }

  // Other controlled errors
  if (
    Number.isInteger(error?.status) &&
    error.status >= 400 &&
    error.status <= 599
  ) {
    const safeMessages = {
      400: "The request contains invalid data.",
      401: "Authentication is required.",
      403: "You do not have permission to perform this action.",
      404: "The requested resource was not found.",
      405: "The requested method is not allowed.",
      413: "The request body is too large.",
      415: "Unsupported content type.",
      429: "Too many requests. Please try again later.",
      503: "A required service is temporarily unavailable."
    };

    return errorResponse(
      error.code || "REQUEST_FAILED",
      safeMessages[error.status] || "The request could not be completed.",
      error.status
    );
  }

  // Unknown errors: do not expose internal details.
  return errorResponse(
    "INTERNAL_SERVER_ERROR",
    "An unexpected server error occurred.",
    500
  );
}
