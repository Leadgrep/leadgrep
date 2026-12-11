/**
 * The sources LeadGrep searches, keyed by provider id, with a monogram tile each (no third-party
 * logo files). Keep in step with the providers in `@leadgrep/providers`.
 */
export const SOURCE_BRANDS = {
  reddit: { name: "Reddit", mark: "r/", tone: "bg-orange-600" },
  linkedin: { name: "LinkedIn", mark: "in", tone: "bg-sky-700" },
  x: { name: "X", mark: "X", tone: "bg-slate-900" },
  hackernews: { name: "Hacker News", mark: "Y", tone: "bg-orange-500" },
  threads: { name: "Threads", mark: "@", tone: "bg-slate-800" },
  bluesky: { name: "Bluesky", mark: "bs", tone: "bg-blue-500" },
  quora: { name: "Quora", mark: "Q", tone: "bg-red-700" },
  stackoverflow: { name: "Stack Overflow", mark: "SO", tone: "bg-amber-600" },
} as const;

export type SourceId = keyof typeof SOURCE_BRANDS;

export function isSourceId(providerId: string): providerId is SourceId {
  return Object.hasOwn(SOURCE_BRANDS, providerId);
}
