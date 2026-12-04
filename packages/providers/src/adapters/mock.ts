import type { LeadGrepProvider, NormalizedPost } from "../contracts/provider";

const PROVIDER_ID = "mock";
export const MOCK_LABEL = "[MOCK DATA]";

const TEMPLATES = [
  (keyword: string) =>
    `Does anyone have a recommendation for ${keyword}? Our current setup is too expensive and we're happy to pay for something better.`,
  (keyword: string) =>
    `Comparing options for ${keyword}. We tried two tools and neither handled our team size well. What are you using?`,
  (keyword: string) => `Interesting article about ${keyword} trends this year.`,
];

/**
 * DEVELOPMENT ONLY. Generates clearly labelled fake posts so the pipeline and UI can be exercised
 * without network access. Every post is marked `[MOCK DATA]`, points to example.com and carries
 * `metadata.mock = true`. Register it only when `ENABLE_MOCK_PROVIDER=true`.
 *
 * Posts are deterministic per keyword and hour, so repeated runs within an hour de-duplicate.
 */
export function createMockProvider(options: { now?: () => Date } = {}): LeadGrepProvider {
  const now = options.now ?? (() => new Date());

  return {
    id: PROVIDER_ID,
    displayName: "Mock (development only)",
    capabilities: { search: true, pagination: false, incrementalSync: true },
    requiresCredentials: false,
    metadata: {
      description:
        "Generates labelled fake posts for local development and tests. Never use in production.",
      availability: "experimental",
      credentialFields: [],
      configFields: [],
      setupInstructions: ["Set ENABLE_MOCK_PROVIDER=true for the worker (development only)."],
      notes: ["All posts are fake and labelled [MOCK DATA]."],
    },

    async validateCredentials() {
      return { valid: true };
    },

    async searchPosts(request) {
      const current = now();
      const hour = Math.floor(current.getTime() / 3_600_000);
      const posts: NormalizedPost[] = [];
      const keywords = request.keywords.slice(0, 5);
      keywords.forEach((keyword, keywordIndex) => {
        TEMPLATES.forEach((template, templateIndex) => {
          const id = `mock-${hour}-${keywordIndex}-${templateIndex}`;
          posts.push({
            provider: PROVIDER_ID,
            externalId: id,
            sourceUrl: `https://example.com/leadgrep-mock/${id}`,
            title: `${MOCK_LABEL} ${keyword}`,
            content: `${MOCK_LABEL} ${template(keyword)}`,
            authorName: "Mock author",
            authorHandle: "mock-author",
            publishedAt: new Date(current.getTime() - (keywordIndex * 3 + templateIndex) * 60_000),
            metadata: { mock: true },
          });
        });
      });
      const limited = posts.slice(0, request.limit ?? posts.length);
      return { posts: limited, latestPublishedAt: limited[0]?.publishedAt };
    },
  };
}
