"use client";

import { AI_PROVIDER_IDS, type AIProviderId } from "@leadgrep/types";
import { useState, type FormEvent } from "react";
import { Field, FormError, selectClassName } from "@/components/app/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useApiAction } from "@/hooks/use-api-action";
import { useFieldIds } from "@/hooks/use-field-ids";
import { apiRequest } from "@/lib/api-client";

const PROVIDER_LABELS: Record<AIProviderId, string> = {
  gemini: "Google Gemini",
  openai: "OpenAI",
};

const KEY_HINTS: Record<AIProviderId, string> = {
  gemini: "Create one in Google AI Studio (aistudio.google.com).",
  openai: "Create one in the OpenAI dashboard (platform.openai.com).",
};

/**
 * The workspace's own AI key. Write-only: a saved key is never sent back to the browser, so the
 * key input always starts empty and saving replaces what is stored. The server checks the key with
 * one small request before saving it.
 */
export function AIKeyForm({
  workspaceId,
  saved,
  defaultModels,
}: {
  workspaceId: string;
  saved: { provider: AIProviderId; model: string | null } | null;
  defaultModels: Record<AIProviderId, string>;
}) {
  const fieldId = useFieldIds();
  const save = useApiAction();
  const [provider, setProvider] = useState<AIProviderId>(saved?.provider ?? "gemini");
  const path = `/workspaces/${workspaceId}/ai`;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    const body = {
      provider,
      apiKey: String(form.get("apiKey") ?? ""),
      model: String(form.get("model") ?? "").trim() || null,
    };
    save.run(async () => {
      await apiRequest(path, { method: "PUT", body });
      // Clear the key from the page as soon as it is stored.
      element.reset();
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <Field label="Provider" htmlFor={fieldId("provider")} errors={save.fields.provider}>
        <select
          id={fieldId("provider")}
          className={selectClassName}
          value={provider}
          onChange={(event) => setProvider(event.target.value as AIProviderId)}
        >
          {AI_PROVIDER_IDS.map((id) => (
            <option key={id} value={id}>
              {PROVIDER_LABELS[id]}
            </option>
          ))}
        </select>
      </Field>
      <Field
        label="API key"
        htmlFor={fieldId("apiKey")}
        hint={KEY_HINTS[provider]}
        errors={save.fields.apiKey}
      >
        <Input
          id={fieldId("apiKey")}
          name="apiKey"
          type="password"
          autoComplete="new-password"
          spellCheck={false}
          required
          placeholder={saved ? "Saved (enter a new key to replace it)" : undefined}
        />
      </Field>
      <Field
        label="Model (optional)"
        htmlFor={fieldId("model")}
        hint={`Leave empty for the default, ${defaultModels[provider]}.`}
        errors={save.fields.model}
      >
        <Input
          // A new provider means a different model list: start that field over.
          key={provider}
          id={fieldId("model")}
          name="model"
          maxLength={100}
          spellCheck={false}
          placeholder={defaultModels[provider]}
          defaultValue={saved?.provider === provider ? (saved.model ?? "") : ""}
        />
      </Field>
      <FormError message={save.error} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={save.pending}>
          {save.pending ? "Checking key…" : saved ? "Replace key" : "Save key"}
        </Button>
        {saved ? (
          <Button
            type="button"
            variant="ghost"
            disabled={save.pending}
            onClick={() => {
              if (
                window.confirm(
                  "Remove this workspace's AI key? Scoring and reply drafts then use the server's key, if there is one.",
                )
              ) {
                save.run(() => apiRequest(path, { method: "DELETE" }));
              }
            }}
          >
            Remove key
          </Button>
        ) : null}
      </div>
    </form>
  );
}
