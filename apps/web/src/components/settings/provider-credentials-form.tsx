"use client";

import type { ProviderConfigField, ProviderCredentialField } from "@leadgrep/providers";
import type { FormEvent } from "react";
import { Field, FormError, selectClassName } from "@/components/app/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useApiAction } from "@/hooks/use-api-action";
import { apiRequest } from "@/lib/api-client";

/**
 * Credential form. Secrets are write-only: saved values are never sent back to the browser,
 * so the inputs always start empty and saving replaces what is stored.
 */
export function ProviderCredentialsForm({
  workspaceId,
  providerId,
  connected,
  credentialFields,
  configFields,
  configuration,
}: {
  workspaceId: string;
  providerId: string;
  connected: boolean;
  credentialFields: ProviderCredentialField[];
  configFields: ProviderConfigField[];
  configuration: Record<string, unknown>;
}) {
  const save = useApiAction();
  const check = useApiAction();
  const path = `/workspaces/${workspaceId}/providers/${providerId}`;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    const config: Record<string, string> = {};
    for (const field of configFields) {
      const value = String(form.get(`config.${field.key}`) ?? "").trim();
      if (value) config[field.key] = value;
    }
    const body: Record<string, unknown> = { configuration: config };
    for (const field of credentialFields) {
      const value = String(form.get(field.key) ?? "");
      if (value) body[field.key] = value;
    }
    save.run(async () => {
      await apiRequest(`${path}/credentials`, { method: "PUT", body });
      element.reset();
    });
  }

  function renderConfigField(field: ProviderConfigField) {
    const id = `${providerId}-${field.key}`;
    const stored = configuration[field.key];
    const value = typeof stored === "string" ? stored : (field.defaultValue ?? "");
    return (
      <Field key={field.key} label={field.label} htmlFor={id} hint={field.description}>
        {field.options ? (
          <select
            id={id}
            name={`config.${field.key}`}
            className={selectClassName}
            required={field.required}
            defaultValue={value}
          >
            {field.options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        ) : (
          <Input
            id={id}
            name={`config.${field.key}`}
            required={field.required}
            placeholder={field.placeholder}
            defaultValue={value}
          />
        )}
      </Field>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {/* Choices (e.g. which service) first: the key fields below depend on them. */}
      {configFields.filter((field) => field.options).map(renderConfigField)}
      {credentialFields.map((field) => (
        <Field
          key={field.key}
          label={field.label}
          htmlFor={`${providerId}-${field.key}`}
          hint={field.description}
          errors={save.fields[field.key]}
        >
          <Input
            id={`${providerId}-${field.key}`}
            name={field.key}
            type="password"
            autoComplete="new-password"
            required={field.key === "apiKey"}
            placeholder={connected ? "Saved (enter a new value to replace)" : undefined}
          />
        </Field>
      ))}
      {configFields.filter((field) => !field.options).map(renderConfigField)}
      <FormError message={save.error ?? check.error} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={save.pending}>
          {save.pending ? "Saving…" : connected ? "Replace credentials" : "Save credentials"}
        </Button>
        {connected ? (
          <>
            <Button
              type="button"
              variant="outline"
              disabled={check.pending}
              onClick={() => check.run(() => apiRequest(`${path}/validate`, { method: "POST" }))}
            >
              {check.pending ? "Checking…" : "Test connection"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={save.pending}
              onClick={() => {
                if (
                  window.confirm(
                    "Remove these credentials? Monitors using this source will fail until you add new ones.",
                  )
                ) {
                  save.run(() => apiRequest(`${path}/credentials`, { method: "DELETE" }));
                }
              }}
            >
              Remove
            </Button>
          </>
        ) : null}
      </div>
    </form>
  );
}
