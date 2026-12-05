import type { AIResolver, AIServices, IntentScorer, ReplyGenerator } from "../interfaces/services";

const unused = (feature: string) => async () => {
  throw new Error(`No fake ${feature} was given to createStaticAIResolver`);
};

/** An `AIResolver` that gives every workspace the same fake AI services (tests only). */
export function createStaticAIResolver(
  services: Partial<Omit<AIServices, "scorer" | "replies">> & {
    scorer?: IntentScorer;
    replies?: ReplyGenerator;
  } = {},
): AIResolver & { services: AIServices } {
  const resolved: AIServices = {
    provider: services.provider ?? "gemini",
    model: services.model ?? "test-model",
    source: services.source ?? "server",
    scorer: services.scorer ?? { scorePosts: unused("scorer") },
    replies: services.replies ?? { generateReply: unused("reply generator") },
  };
  return { services: resolved, resolve: async () => resolved };
}
