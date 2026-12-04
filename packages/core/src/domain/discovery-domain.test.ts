import type { NormalizedPost } from "@leadgrep/types";
import { describe, expect, it } from "vitest";
import {
  BooleanQuerySyntaxError,
  extractSearchTerms,
  matchesBooleanQuery,
  normalizeForMatching,
  parseBooleanQuery,
} from "./boolean-query";
import { filterPosts, MAX_LEAD_CONTENT_LENGTH } from "./post-filter";

const matches = (query: string, text: string) =>
  matchesBooleanQuery(parseBooleanQuery(query), normalizeForMatching(text));

describe("boolean queries", () => {
  it("supports AND, OR, NOT, '-', phrases, parentheses and implicit AND", () => {
    const query = '("crm" OR "customer database") AND (recommend OR alternative) -hiring';
    expect(matches(query, "Can anyone recommend a CRM?")).toBe(true);
    expect(matches(query, "Looking for a customer   database alternative")).toBe(true);
    expect(matches(query, "We are hiring: CRM alternative experts")).toBe(false);
    expect(matches(query, "I love my CRM")).toBe(false);
    expect(matches("crm alternative", "an alternative to our crm")).toBe(true);
    expect(matches("crm NOT salesforce", "crm like Salesforce")).toBe(false);
    expect(matches("self-hosted", "a self-hosted tool")).toBe(true);
  });

  it("gives OR lower precedence than AND", () => {
    expect(matches("a b OR c", "c")).toBe(true);
    expect(matches("a b OR c", "a")).toBe(false);
  });

  it("extracts only positive terms for providers", () => {
    expect(
      extractSearchTerms(
        parseBooleanQuery('("crm" OR "customer db") recommend -hiring NOT (jobs)'),
      ),
    ).toEqual(["crm", "customer db", "recommend"]);
    expect(extractSearchTerms(parseBooleanQuery("NOT (NOT crm)"))).toEqual(["crm"]);
  });

  it.each(['"unclosed', "(crm", "crm)", "AND crm", "crm OR", "", "()"])(
    "rejects invalid query %j",
    (query) => {
      expect(() => parseBooleanQuery(query)).toThrow(BooleanQuerySyntaxError);
    },
  );

  it("bounds query size and nesting", () => {
    expect(() => parseBooleanQuery("a ".repeat(600))).toThrow(/longer than/);
    expect(() => parseBooleanQuery(`${"(".repeat(30)}a${")".repeat(30)}`)).toThrow(/nested/);
  });
});

function post(externalId: string, content: string, title?: string): NormalizedPost {
  return {
    provider: "hackernews",
    externalId,
    sourceUrl: `https://x.test/${externalId}`,
    content,
    title,
  };
}

describe("filterPosts", () => {
  it("drops empty, duplicate, excluded and non-matching posts", () => {
    const result = filterPosts(
      [
        post("1", "Need a CRM recommendation"),
        post("1", "Need a CRM recommendation"),
        post("2", "   "),
        post("3", "We're HIRING a CRM admin"),
        post("4", "Unrelated"),
        post("5", "body", "CRM recommend thread"),
      ],
      { excludedKeywords: ["hiring", " "], booleanQuery: parseBooleanQuery("crm recommend") },
    );
    expect(result.accepted.map((p) => p.externalId)).toEqual(["1", "5"]);
    expect(result.rejected.map((r) => [r.post.externalId, r.reason])).toEqual([
      ["1", "duplicate"],
      ["2", "empty"],
      ["3", "excluded_keyword"],
      ["4", "query_mismatch"],
    ]);
  });

  it("requires a keyword phrase when there is no boolean query", () => {
    const result = filterPosts(
      [post("1", "Is there an alternative to Notion?"), post("2", "No alternative, sorry to say")],
      { excludedKeywords: [], keywords: ["Alternative to"] },
    );
    expect(result.accepted.map((p) => p.externalId)).toEqual(["1"]);
    expect(result.rejected[0]?.reason).toBe("query_mismatch");
  });

  it("truncates oversized content", () => {
    const [accepted] = filterPosts([post("1", "x".repeat(MAX_LEAD_CONTENT_LENGTH + 50))], {
      excludedKeywords: [],
    }).accepted;
    expect(accepted?.content).toHaveLength(MAX_LEAD_CONTENT_LENGTH);
  });
});
