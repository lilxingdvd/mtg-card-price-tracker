
import { handleRequest } from "./router.js";
import { applyCors } from "./cors.js";

export default {
  async fetch(request, env, ctx) {
    try {
      const response = await handleRequest(request, env, ctx);
      return applyCors(request, response);
    } catch (error) {
      // Log technical details for server-side diagnosis.
      console.error("Worker error:", error);

      const response = new Response(
        JSON.stringify({
          error: "internal_server_error",
          message: "An unexpected server error occurred."
        }),
        {
          status: 500,
          headers: {
            "Content-Type": "application/json; charset=utf-8"
          }
        }
      );

      return applyCors(request, response);
    }
  }
};
