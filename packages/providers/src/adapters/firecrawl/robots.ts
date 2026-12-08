/**
 * robots.txt (RFC 9309), so LeadGrep only asks Firecrawl to read pages a site allows robots to
 * read. Rules of the groups naming Firecrawl or LeadGrep apply, else those of `*`; the longest
 * matching rule wins, `Allow` on a tie. A missing robots.txt (4xx) allows everything; an
 * unreachable one (5xx, network error) allows nothing.
 */

interface RobotsRule {
  allow: boolean;
  pattern: string;
  regex: RegExp;
}

interface RobotsGroup {
  agents: string[];
  rules: RobotsRule[];
}

export type RobotsVerdict = "allowed" | "disallowed" | "unreachable";

/** Product tokens checked against `User-agent` lines, besides `*`. */
const OUR_AGENTS = ["firecrawlagent", "firecrawl", "leadgrep"];
const MAX_ROBOTS_BYTES = 500_000;

function toRegex(pattern: string): RegExp {
  const anchored = pattern.endsWith("$");
  const body = (anchored ? pattern.slice(0, -1) : pattern)
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${body}${anchored ? "$" : ""}`);
}

export function parseRobots(text: string): RobotsGroup[] {
  const groups: RobotsGroup[] = [];
  let current: RobotsGroup | undefined;
  let readingAgents = false;
  for (const rawLine of text.slice(0, MAX_ROBOTS_BYTES).split(/\r?\n/)) {
    const match = /^\s*([A-Za-z-]+)\s*:\s*(.*?)\s*$/.exec(rawLine.replace(/#.*/, ""));
    if (!match) continue;
    const field = match[1]!.toLowerCase();
    const value = match[2]!;
    if (field === "user-agent") {
      if (!current || !readingAgents) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      readingAgents = true;
      continue;
    }
    readingAgents = false;
    if ((field === "allow" || field === "disallow") && current && value) {
      current.rules.push({ allow: field === "allow", pattern: value, regex: toRegex(value) });
    }
  }
  return groups;
}

/** Whether the rules allow robots to read `url`. */
export function isAllowedByRobots(groups: RobotsGroup[], url: URL): boolean {
  const ours = groups.filter((group) => group.agents.some((agent) => OUR_AGENTS.includes(agent)));
  const chosen = ours.length > 0 ? ours : groups.filter((group) => group.agents.includes("*"));
  const path = `${url.pathname}${url.search}`;
  if (path === "/robots.txt") return true;
  let best: RobotsRule | undefined;
  for (const rule of chosen.flatMap((group) => group.rules)) {
    if (!rule.regex.test(path)) continue;
    if (
      !best ||
      rule.pattern.length > best.pattern.length ||
      (rule.pattern.length === best.pattern.length && rule.allow)
    ) {
      best = rule;
    }
  }
  return best?.allow ?? true;
}

/**
 * Checks pages against their site's robots.txt, fetching each site's file once per checker.
 * Only `https://<public host>/robots.txt` is fetched (callers pass public URLs).
 */
export function createRobotsChecker(
  options: { fetch?: typeof fetch; signal?: AbortSignal; timeoutMs?: number } = {},
): (url: URL) => Promise<RobotsVerdict> {
  const doFetch = options.fetch ?? fetch;
  const cache = new Map<string, Promise<RobotsGroup[] | null>>();

  async function load(origin: string): Promise<RobotsGroup[] | null> {
    const timeout = AbortSignal.timeout(options.timeoutMs ?? 8_000);
    try {
      const response = await doFetch(`${origin}/robots.txt`, {
        headers: { accept: "text/plain" },
        signal: options.signal ? AbortSignal.any([options.signal, timeout]) : timeout,
      });
      if (response.status >= 400 && response.status < 500) {
        await response.body?.cancel().catch(() => undefined);
        return [];
      }
      if (!response.ok) {
        await response.body?.cancel().catch(() => undefined);
        return null;
      }
      return parseRobots(await response.text());
    } catch {
      if (options.signal?.aborted) throw options.signal.reason;
      return null;
    }
  }

  return async (url) => {
    const origin = `https://${url.host}`;
    let groups = cache.get(origin);
    if (!groups) {
      groups = load(origin);
      cache.set(origin, groups);
    }
    const rules = await groups;
    if (!rules) return "unreachable";
    return isAllowedByRobots(rules, url) ? "allowed" : "disallowed";
  };
}
