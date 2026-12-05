"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ApiRequestError, type FieldErrors } from "@/lib/api-client";

/**
 * Runs an API call, tracks pending/error state and refreshes server components on success.
 * `fields` holds per-field validation messages from the API.
 */
export function useApiAction() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<FieldErrors>({});

  function run<T>(action: () => Promise<T>, onSuccess?: (result: T) => void) {
    setError(null);
    setFields({});
    startTransition(async () => {
      try {
        const result = await action();
        if (onSuccess) onSuccess(result);
        else router.refresh();
      } catch (caught) {
        if (caught instanceof ApiRequestError) {
          setFields(caught.fields);
          setError(
            Object.keys(caught.fields).length > 0
              ? "Please fix the highlighted fields."
              : caught.message,
          );
        } else {
          setError("Something went wrong. Please try again.");
        }
      }
    });
  }

  return { run, pending, error, fields };
}
