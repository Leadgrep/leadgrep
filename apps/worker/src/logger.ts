import { pino } from "pino";

export const logger = pino({
  name: "leadgrep-worker",
  level: process.env.LOG_LEVEL ?? "info",
  redact: {
    paths: ["*.apiKey", "*.apiSecret", "*.password", "*.token", "*.authorization"],
    censor: "[redacted]",
  },
});
