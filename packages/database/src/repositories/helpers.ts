import type { Page, PageRequest } from "@leadgrep/types";

export async function paginate<T>(
  page: PageRequest,
  fetchItems: (limit: number, offset: number) => Promise<T[]>,
  fetchTotal: () => Promise<number>,
): Promise<Page<T>> {
  const [items, total] = await Promise.all([
    fetchItems(page.pageSize, (page.page - 1) * page.pageSize),
    fetchTotal(),
  ]);
  return {
    items,
    page: page.page,
    pageSize: page.pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / page.pageSize)),
  };
}

/** Escapes LIKE/ILIKE wildcards so user search text matches literally. */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/** PostgreSQL error code from a (possibly drizzle-wrapped) driver error. */
export function pgErrorCode(error: unknown): string | undefined {
  const candidate = error as { code?: unknown; cause?: { code?: unknown } };
  const code = candidate?.cause?.code ?? candidate?.code;
  return typeof code === "string" ? code : undefined;
}

export const PG_UNIQUE_VIOLATION = "23505";

export function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}
