/**
 * Provider-agnostic boolean queries for monitors, e.g.
 *
 *   ("crm" OR "customer database") AND (recommend OR alternative) -hiring
 *
 * Grammar (case-insensitive operators, implicit AND between adjacent terms):
 *   or    := and ("OR" and)*
 *   and   := unary (("AND")? unary)*
 *   unary := ("NOT" | "-") unary | "(" or ")" | TERM | "PHRASE"
 *
 * Providers receive the positive terms (`extractSearchTerms`) to fetch candidates; core then applies the
 * full expression to each post (`matchesBooleanQuery`), so results are consistent across providers.
 */

export type BooleanQueryNode =
  | { type: "term"; value: string }
  | { type: "and"; children: BooleanQueryNode[] }
  | { type: "or"; children: BooleanQueryNode[] }
  | { type: "not"; child: BooleanQueryNode };

export class BooleanQuerySyntaxError extends Error {
  override readonly name = "BooleanQuerySyntaxError";
}

type Token = { kind: "term"; value: string } | { kind: "and" | "or" | "not" | "lparen" | "rparen" };

const MAX_QUERY_LENGTH = 1_000;
const MAX_DEPTH = 20;

function tokenize(query: string): Token[] {
  const tokens: Token[] = [];
  let index = 0;
  while (index < query.length) {
    const char = query[index]!;
    if (/\s/.test(char)) {
      index += 1;
    } else if (char === "(") {
      tokens.push({ kind: "lparen" });
      index += 1;
    } else if (char === ")") {
      tokens.push({ kind: "rparen" });
      index += 1;
    } else if (char === '"') {
      const end = query.indexOf('"', index + 1);
      if (end === -1) throw new BooleanQuerySyntaxError("Unclosed quote");
      const phrase = query
        .slice(index + 1, end)
        .trim()
        .replace(/\s+/g, " ");
      if (phrase) tokens.push({ kind: "term", value: phrase.toLowerCase() });
      index = end + 1;
    } else if (char === "-" && (tokens.length === 0 || /[\s(]/.test(query[index - 1] ?? " "))) {
      tokens.push({ kind: "not" });
      index += 1;
    } else {
      let end = index;
      while (end < query.length && !/[\s()"]/.test(query[end]!)) end += 1;
      const word = query.slice(index, end);
      const upper = word.toUpperCase();
      if (upper === "AND" || upper === "OR" || upper === "NOT") {
        tokens.push({ kind: upper.toLowerCase() as "and" | "or" | "not" });
      } else {
        tokens.push({ kind: "term", value: word.toLowerCase() });
      }
      index = end;
    }
  }
  return tokens;
}

export function parseBooleanQuery(query: string): BooleanQueryNode {
  if (query.length > MAX_QUERY_LENGTH) {
    throw new BooleanQuerySyntaxError(`Query is longer than ${MAX_QUERY_LENGTH} characters`);
  }
  const tokens = tokenize(query);
  if (tokens.length === 0) throw new BooleanQuerySyntaxError("Query is empty");
  let position = 0;

  const peek = () => tokens[position];
  const startsOperand = (token: Token | undefined) =>
    token !== undefined &&
    (token.kind === "term" || token.kind === "lparen" || token.kind === "not");

  function parseOr(depth: number): BooleanQueryNode {
    const children = [parseAnd(depth)];
    while (peek()?.kind === "or") {
      position += 1;
      children.push(parseAnd(depth));
    }
    return children.length === 1 ? children[0]! : { type: "or", children };
  }

  function parseAnd(depth: number): BooleanQueryNode {
    const children = [parseUnary(depth)];
    for (;;) {
      if (peek()?.kind === "and") {
        position += 1;
        children.push(parseUnary(depth));
      } else if (startsOperand(peek())) {
        children.push(parseUnary(depth));
      } else {
        break;
      }
    }
    return children.length === 1 ? children[0]! : { type: "and", children };
  }

  function parseUnary(depth: number): BooleanQueryNode {
    if (depth > MAX_DEPTH) throw new BooleanQuerySyntaxError("Query is nested too deeply");
    const token = peek();
    if (!token) throw new BooleanQuerySyntaxError("Query ends unexpectedly");
    position += 1;
    switch (token.kind) {
      case "not":
        return { type: "not", child: parseUnary(depth + 1) };
      case "lparen": {
        const inner = parseOr(depth + 1);
        if (peek()?.kind !== "rparen")
          throw new BooleanQuerySyntaxError("Missing closing parenthesis");
        position += 1;
        return inner;
      }
      case "term":
        return { type: "term", value: token.value };
      default:
        throw new BooleanQuerySyntaxError(`Unexpected "${token.kind.toUpperCase()}"`);
    }
  }

  const tree = parseOr(0);
  if (position < tokens.length) throw new BooleanQuerySyntaxError("Unexpected closing parenthesis");
  return tree;
}

/** Lowercases and collapses whitespace so phrases match across line breaks. */
export function normalizeForMatching(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ");
}

export function matchesBooleanQuery(node: BooleanQueryNode, normalizedText: string): boolean {
  switch (node.type) {
    case "term":
      return normalizedText.includes(node.value);
    case "and":
      return node.children.every((child) => matchesBooleanQuery(child, normalizedText));
    case "or":
      return node.children.some((child) => matchesBooleanQuery(child, normalizedText));
    case "not":
      return !matchesBooleanQuery(node.child, normalizedText);
  }
}

/** Positive (non-negated) terms: what providers should search for to find candidate posts. */
export function extractSearchTerms(node: BooleanQueryNode): string[] {
  const terms = new Set<string>();
  const visit = (current: BooleanQueryNode, negated: boolean) => {
    if (current.type === "term") {
      if (!negated) terms.add(current.value);
    } else if (current.type === "not") {
      visit(current.child, !negated);
    } else {
      for (const child of current.children) visit(child, negated);
    }
  };
  visit(node, false);
  return [...terms];
}
