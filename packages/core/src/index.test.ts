import { describe, expect, it } from "vitest";
import { PACKAGE_NAME } from "./index";

describe("@leadgrep/core", () => {
  it("exposes its package name", () => {
    expect(PACKAGE_NAME).toBe("@leadgrep/core");
  });
});
