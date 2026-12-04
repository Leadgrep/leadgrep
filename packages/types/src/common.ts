/** UUID string identifier. */
export type Id = string;

/** Offset-based pagination request. `page` is 1-based. */
export interface PageRequest {
  page: number;
  pageSize: number;
}

/** A page of results with total count, for list endpoints and inboxes. */
export interface Page<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export type SortDirection = "asc" | "desc";

/** Arbitrary JSON-serializable metadata. */
export type JsonObject = { [key: string]: JsonValue };
export type JsonValue = string | number | boolean | null | JsonValue[] | JsonObject;
