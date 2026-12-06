import { useCallback } from "react";
import { ApiError } from "../api.js";

// Returns a function that turns an error into a message, and signs the user out if the token is no longer valid.
export function useGuard(onAuthLost) {
  return useCallback(
    (err) => {
      if (err instanceof ApiError && err.code === "UNAUTHENTICATED") onAuthLost();
      return err.message;
    },
    [onAuthLost]
  );
}
