import type { Logger } from "@leadgrep/core";

const LEVELS = ["trace", "debug", "info", "warn", "error", "fatal", "silent"] as const;
type Level = (typeof LEVELS)[number];

function serializeError(value: unknown): unknown {
  if (value instanceof Error)
    return { type: value.name, message: value.message, stack: value.stack };
  return value;
}

/** Structured JSON logs on stdout/stderr (same shape as the worker's pino output). */
export function createJsonLogger(level: string = "info", name = "leadgrep-web"): Logger {
  const threshold = LEVELS.indexOf(
    (LEVELS as readonly string[]).includes(level) ? (level as Level) : "info",
  );
  const write = (lvl: Level, obj: object, msg?: string) => {
    if (LEVELS.indexOf(lvl) < threshold) return;
    const entry: Record<string, unknown> = { level: lvl, time: new Date().toISOString(), name };
    for (const [key, value] of Object.entries(obj)) entry[key] = serializeError(value);
    if (msg) entry.msg = msg;
    const line = JSON.stringify(entry);
    if (lvl === "error" || lvl === "fatal") console.error(line);
    else console.log(line);
  };
  return {
    debug: (obj, msg) => write("debug", obj, msg),
    info: (obj, msg) => write("info", obj, msg),
    warn: (obj, msg) => write("warn", obj, msg),
    error: (obj, msg) => write("error", obj, msg),
  };
}
