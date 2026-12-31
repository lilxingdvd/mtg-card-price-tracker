
const DEFAULT_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff"
};

export function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...DEFAULT_HEADERS,
      ...extraHeaders
    }
  });
}

export function successResponse(data = {}, status = 200) {
  return jsonResponse({
    success: true,
    data
  }, status);
}

export function errorResponse(
  code,
  message,
  status = 400,
  details = undefined
) {
  const body = {
    success: false,
    error: {
      code,
      message
    }
  };

  if (details !== undefined) {
    body.error.details = details;
  }

  return jsonResponse(body, status);
}
