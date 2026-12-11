ALTER TABLE "leads" ADD COLUMN "monitor_run_id" uuid;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_monitor_run_id_monitor_runs_id_fk" FOREIGN KEY ("monitor_run_id") REFERENCES "public"."monitor_runs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "leads_monitor_run_id_idx" ON "leads" USING btree ("monitor_run_id");--> statement-breakpoint
-- Link existing leads to the run that found them, from the run id stored on their "created" event.
UPDATE "leads" AS l
SET "monitor_run_id" = r."id"
FROM "lead_events" AS e, "monitor_runs" AS r
WHERE e."lead_id" = l."id"
  AND e."event_type" = 'created'
  AND r."id"::text = e."metadata"->>'runId'
  AND r."workspace_id" = l."workspace_id"
  AND l."monitor_run_id" IS NULL;
--> statement-breakpoint
-- Leads found before "created" events stored the run: match the one run of the same monitor and
-- source that created leads and whose window covers the discovery time (leads are saved just
-- before the run completes). Leads with no single such run stay unlinked.
UPDATE "leads" AS l
SET "monitor_run_id" = m."run_id"
FROM (
  SELECT l2."id" AS "lead_id", min(r."id"::text)::uuid AS "run_id"
  FROM "leads" AS l2
  JOIN "monitor_runs" AS r
    ON r."monitor_id" = l2."monitor_id"
   AND r."provider" = l2."provider"
   AND r."status" = 'succeeded'
   AND r."leads_created" > 0
   AND l2."discovered_at" BETWEEN r."started_at" AND r."completed_at" + interval '5 seconds'
  WHERE l2."monitor_run_id" IS NULL
  GROUP BY l2."id"
  HAVING count(*) = 1
) AS m
WHERE l."id" = m."lead_id";
