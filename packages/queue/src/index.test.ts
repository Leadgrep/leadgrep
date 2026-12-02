import { describe, expect, it } from "vitest";
import { PACKAGE_NAME } from "./index";

describe("@leadgrep/queue", () => {
  it("exposes its package name", () => {
    expect(PACKAGE_NAME).toBe("@leadgrep/queue");
  });
});
