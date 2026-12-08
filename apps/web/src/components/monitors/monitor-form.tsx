"use client";

import { POLLING_INTERVALS_MINUTES, type Monitor } from "@leadgrep/types";
import { useRouter } from "next/navigation";
import type { FormEvent } from "react";
import { Field, FormError, selectClassName } from "@/components/app/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useApiAction } from "@/hooks/use-api-action";
import { apiRequest } from "@/lib/api-client";
import { formatInterval, textOrNull, toList } from "@/lib/format";
import { useFieldIds } from "@/hooks/use-field-ids";

export interface MonitorFormOptions {
  projects: { id: string; name: string; keywords: string[] }[];
  providers: { id: string; displayName: string; ready: boolean; note?: string }[];
}

export function MonitorForm({
  workspaceId,
  slug,
  monitor,
  options,
  defaultProjectId,
  onboarding = false,
}: {
  workspaceId: string;
  slug: string;
  monitor?: Monitor;
  options: MonitorFormOptions;
  defaultProjectId?: string;
  onboarding?: boolean;
}) {
  const fieldId = useFieldIds();
  const router = useRouter();
  const { run, pending, error, fields } = useApiAction();
  const defaultProject =
    options.projects.find((p) => p.id === defaultProjectId) ?? options.projects[0];

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = {
      name: String(form.get("name") ?? ""),
      keywords: toList(form.get("keywords")),
      matchKeywords: toList(form.get("matchKeywords")),
      domains: toList(form.get("domains")),
      excludedKeywords: toList(form.get("excludedKeywords")),
      booleanQuery: textOrNull(form.get("booleanQuery")),
      platforms: form.getAll("platforms").map(String),
      pollingIntervalMinutes: Number(form.get("pollingIntervalMinutes")),
    };
    if (monitor) {
      run(() =>
        apiRequest(`/workspaces/${workspaceId}/monitors/${monitor.id}`, { method: "PATCH", body }),
      );
    } else {
      run(
        () =>
          apiRequest<Monitor>(`/workspaces/${workspaceId}/monitors`, {
            method: "POST",
            body: {
              ...body,
              projectId: String(form.get("projectId")),
              isActive: form.get("isActive") === "on",
            },
          }),
        (created) =>
          router.push(`/w/${slug}/monitors/${created.id}${onboarding ? "?onboarding=1" : ""}`),
      );
    }
  }

  return (
    <form onSubmit={onSubmit} className="max-w-2xl space-y-5">
      {monitor ? null : (
        <Field label="Project" htmlFor={fieldId("projectId")} errors={fields.projectId}>
          <select
            id={fieldId("projectId")}
            name="projectId"
            className={selectClassName}
            defaultValue={defaultProject?.id}
          >
            {options.projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
        </Field>
      )}
      <Field label="Monitor name" htmlFor={fieldId("name")} errors={fields.name}>
        <Input
          id={fieldId("name")}
          name="name"
          required
          maxLength={120}
          defaultValue={monitor?.name}
          placeholder="CRM recommendations"
        />
      </Field>
      <Field
        label="Keywords"
        htmlFor={fieldId("keywords")}
        errors={fields.keywords}
        hint="One per line. Posts must contain at least one exact phrase, e.g. “crm alternative”."
      >
        <Textarea
          id={fieldId("keywords")}
          name="keywords"
          rows={4}
          defaultValue={(monitor?.keywords ?? defaultProject?.keywords ?? []).join("\n")}
        />
      </Field>
      <Field
        label="Match keywords (optional)"
        htmlFor={fieldId("matchKeywords")}
        errors={fields.matchKeywords}
        hint="When set, keep posts that mention any of these instead of an exact keyword above. Not searched. For sources that match loosely, like LinkedIn: search “recommend a crm”, match “crm”. One per line."
      >
        <Textarea
          id={fieldId("matchKeywords")}
          name="matchKeywords"
          rows={2}
          defaultValue={monitor?.matchKeywords.join("\n")}
        />
      </Field>
      <Field
        label="Exclude"
        htmlFor={fieldId("excludedKeywords")}
        errors={fields.excludedKeywords}
        hint="Skip posts containing any of these. One per line."
      >
        <Textarea
          id={fieldId("excludedKeywords")}
          name="excludedKeywords"
          rows={3}
          defaultValue={monitor?.excludedKeywords.join("\n")}
        />
      </Field>
      <Field
        label="Boolean query (optional)"
        htmlFor={fieldId("booleanQuery")}
        errors={fields.booleanQuery}
        hint={
          <>
            Overrides the keyword match. Supports AND, OR, NOT, -word, &quot;phrases&quot; and
            parentheses, e.g.{" "}
            <code>(&quot;crm&quot; OR &quot;customer database&quot;) recommend -hiring</code>
          </>
        }
      >
        <Input
          id={fieldId("booleanQuery")}
          name="booleanQuery"
          maxLength={500}
          defaultValue={monitor?.booleanQuery ?? ""}
          className="font-mono"
        />
      </Field>
      <Field
        label="Websites (optional, open web only)"
        htmlFor={fieldId("domains")}
        errors={fields.domains}
        hint="The open web source searches only these sites, e.g. indiehackers.com or community.hubspot.com. Empty: the whole web, except social networks with their own source. One per line."
      >
        <Textarea
          id={fieldId("domains")}
          name="domains"
          rows={2}
          defaultValue={monitor?.domains.join("\n")}
        />
      </Field>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Sources</legend>
        {options.providers.map((provider) => (
          <label key={provider.id} className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              name="platforms"
              value={provider.id}
              defaultChecked={
                monitor ? monitor.platforms.includes(provider.id) : options.providers.length === 1
              }
              disabled={!provider.ready}
              className="mt-0.5 size-4"
            />
            <span>
              {provider.displayName}
              {provider.note ? (
                <span className="block text-xs text-muted-foreground">{provider.note}</span>
              ) : null}
            </span>
          </label>
        ))}
        {fields.platforms?.map((message) => (
          <p key={message} className="text-xs text-destructive">
            {message}
          </p>
        ))}
      </fieldset>
      <Field
        label="Check for new posts"
        htmlFor={fieldId("pollingIntervalMinutes")}
        errors={fields.pollingIntervalMinutes}
      >
        <select
          id={fieldId("pollingIntervalMinutes")}
          name="pollingIntervalMinutes"
          className={selectClassName}
          defaultValue={monitor?.pollingIntervalMinutes ?? 60}
        >
          {POLLING_INTERVALS_MINUTES.map((minutes) => (
            <option key={minutes} value={minutes}>
              {formatInterval(minutes)}
            </option>
          ))}
        </select>
      </Field>
      {monitor ? null : (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="isActive" defaultChecked className="size-4" />
          Start monitoring right away
        </label>
      )}
      <FormError message={error} />
      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : monitor ? "Save changes" : "Create monitor"}
      </Button>
    </form>
  );
}
