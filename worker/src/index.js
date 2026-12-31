
import { handleRequest } from "./router.js";
import { applyCors } from "./cors.js";
import { handleError } from "./middleware/errors.js";

export default {
  async fetch(request, env, ctx) {
    try {
      const response = await handleRequest(request, env, ctx);
      return applyCors(request, response);
    } catch (error) {
      console.error("Worker error:", {
        name: error?.name || "Error",
        code: error?.code || "UNKNOWN",
        status: error?.status || 500
      });

      const response = handleError(error);

      return applyCors(request, response);
    }
  }
};
