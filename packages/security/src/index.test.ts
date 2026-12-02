import { describe, expect, it } from "vitest";
import { PACKAGE_NAME } from "./index";

describe("@leadgrep/security", () => {
  it("exposes its package name", () => {
    expect(PACKAGE_NAME).toBe("@leadgrep/security");
  });
});
