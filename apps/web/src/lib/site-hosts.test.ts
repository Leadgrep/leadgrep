import { describe, expect, it } from "vitest";
import { isAppPath, resolveSiteHosts, routeRequest, type SiteHosts } from "./site-hosts";

const split = resolveSiteHosts({
  APP_URL: "http://app.localhost:3000",
  MARKETING_URL: "http://localhost:3000",
});
const single = resolveSiteHosts({ APP_URL: "http://localhost:3000" });

function route(
  hosts: SiteHosts | null,
  host: string | null,
  path: string,
  hasSession = true,
): ReturnType<typeof routeRequest> {
  const url = new URL(path, "http://placeholder");
  return routeRequest(hosts, { host, pathname: url.pathname, search: url.search, hasSession });
}

describe("resolveSiteHosts", () => {
  it("splits only when the marketing host differs from the app host", () => {
    expect(split?.marketing?.host).toBe("localhost:3000");
    expect(single?.marketing).toBeNull();
    expect(
      resolveSiteHosts({
        APP_URL: "http://localhost:3000",
        MARKETING_URL: "http://localhost:3000/",
      })?.marketing,
    ).toBeNull();
    expect(resolveSiteHosts({ APP_URL: "", MARKETING_URL: "http://localhost:3000" })).toBeNull();
    expect(
      resolveSiteHosts({ APP_URL: "http://localhost:3000", MARKETING_URL: "not a url" })?.marketing,
    ).toBeNull();
  });

  it("recognises app paths", () => {
    for (const path of [
      "/w",
      "/w/acme/leads",
      "/onboarding",
      "/sign-in",
      "/sign-up",
      "/api/v1/x",
    ]) {
      expect(isAppPath(path)).toBe(true);
    }
    for (const path of ["/", "/pricing", "/wiki", "/sign-income", "/apis"]) {
      expect(isAppPath(path)).toBe(false);
    }
  });
});

describe("routeRequest with a separate marketing host", () => {
  it("sends app paths on the marketing host to the app host, keeping the query", () => {
    expect(route(split, "localhost:3000", "/sign-in?next=%2Fw")).toEqual({
      action: "redirect",
      location: "http://app.localhost:3000/sign-in?next=%2Fw",
    });
    expect(route(split, "localhost:3000", "/w/acme/leads", false)).toEqual({
      action: "redirect",
      location: "http://app.localhost:3000/w/acme/leads",
    });
  });

  it("serves marketing pages on the marketing host", () => {
    expect(route(split, "localhost:3000", "/")).toEqual({ action: "continue" });
    expect(route(split, "localhost:3000", "/pricing")).toEqual({ action: "continue" });
  });

  it("opens the app at / on the app host", () => {
    expect(route(split, "app.localhost:3000", "/")).toEqual({
      action: "redirect",
      location: "http://app.localhost:3000/w",
    });
    expect(route(split, "app.localhost:3000", "/w/acme")).toEqual({ action: "continue" });
  });

  it("never moves health checks or requests on other hosts", () => {
    expect(route(split, "localhost:3000", "/api/health")).toEqual({ action: "continue" });
    expect(route(split, "127.0.0.1:3000", "/sign-in")).toEqual({ action: "continue" });
    expect(route(split, "web:3000", "/")).toEqual({ action: "continue" });
    expect(route(split, null, "/sign-in")).toEqual({ action: "continue" });
  });

  it("cannot be turned into a redirect to another site", () => {
    const result = route(split, "localhost:3000", "/w//evil.example/x");
    expect(result.action === "redirect" && new URL(result.location).host).toBe(
      "app.localhost:3000",
    );
  });
});

describe("routeRequest on one host", () => {
  it("keeps the landing page at / and only checks for a session", () => {
    expect(route(single, "localhost:3000", "/")).toEqual({ action: "continue" });
    expect(route(single, "localhost:3000", "/sign-in")).toEqual({ action: "continue" });
    expect(route(single, "localhost:3000", "/w/acme", false)).toEqual({ action: "sign-in" });
    expect(route(single, "localhost:3000", "/onboarding", false)).toEqual({ action: "sign-in" });
    expect(route(single, "localhost:3000", "/w", false)).toEqual({ action: "continue" });
  });
});
