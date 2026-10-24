import { describe, expect, it } from "vitest";
import { historicalAccess } from "@/mentor/context/historical-access";
import { productionTarget } from "@/mentor/core/production-target";

const owner = "11111111-1111-4111-8111-111111111111";
export const productionEnv = {
  NODE_ENV: "production", VERCEL_ENV: "production", VERCEL_PROJECT_ID: "prj_production",
  VERCEL_URL: "mentor-build.vercel.app", VERCEL_PROJECT_PRODUCTION_URL: "mentor.vercel.app",
  MENTOR_PRODUCTION_PROJECT_ID: "prj_production", MENTOR_PRODUCTION_OWNER_ID: owner,
  MENTOR_PRODUCTION_SUPABASE_REF: "abcdefghijklmnopqrst", NEXT_PUBLIC_SUPABASE_URL: "https://abcdefghijklmnopqrst.supabase.co",
  MENTOR_APP_ORIGIN: "https://mentor.vercel.app", MENTOR_HISTORICAL_PRODUCTION_ENABLED: "true",
};

describe("historical display on the separate Production target", () => {
  it("allows the configured session owner without enabling AI or upgrading fixture review", () => {
    expect(historicalAccess(owner, productionEnv)).toBe(true);
    expect(historicalAccess(null, productionEnv)).toBe(false);
    expect(historicalAccess("22222222-2222-4222-8222-222222222222", productionEnv)).toBe(false);
  });
  it.each([
    { MENTOR_HISTORICAL_PRODUCTION_ENABLED: undefined }, { VERCEL_ENV: "preview" },
    { VERCEL_PROJECT_ID: "prj_other" }, { MENTOR_PRODUCTION_PROJECT_ID: undefined },
    { MENTOR_PRODUCTION_OWNER_ID: "invalid" }, { MENTOR_PRODUCTION_SUPABASE_REF: undefined },
    { NEXT_PUBLIC_SUPABASE_URL: "https://previewpreviewprevie.supabase.co" },
    { MENTOR_APP_ORIGIN: "https://evil.example" }, { NODE_ENV: "development" },
    { VERCEL_PROJECT_ID: "prj_ypcJsNwfuQ1plJI9Nn7iRGmxoHY4", MENTOR_PRODUCTION_PROJECT_ID: "prj_ypcJsNwfuQ1plJI9Nn7iRGmxoHY4" },
    { MENTOR_PRODUCTION_SUPABASE_REF: "nsjyakdlrlmhcoliqddo", NEXT_PUBLIC_SUPABASE_URL: "https://nsjyakdlrlmhcoliqddo.supabase.co" },
  ])("denies a missing or mismatched target %j", change => {
    expect(historicalAccess(owner, { ...productionEnv, ...change })).toBe(false);
  });
});

// D-85: the supervisor is a member by verified Auth UUID from server env; a third account and a bad list stay closed.
describe("Production members (owner + supervisor)", () => {
  const sup = "33333333-3333-4333-8333-333333333333", third = "22222222-2222-4222-8222-222222222222";
  const withSup = { ...productionEnv, MENTOR_PRODUCTION_MEMBER_IDS: sup.toUpperCase() };
  it("lists the owner and the supervisor; chart display for both; a third account and no session are denied", () => {
    expect(productionTarget(withSup)?.memberIds).toEqual([owner, sup]);
    expect(productionTarget(productionEnv)?.memberIds).toEqual([owner]);
    expect([historicalAccess(owner, withSup), historicalAccess(sup, withSup), historicalAccess(third, withSup), historicalAccess(null, withSup)])
      .toEqual([true, true, false, false]);
    expect(historicalAccess(sup, productionEnv)).toBe(false); // not configured → not a member
  });
  it.each(["not-a-uuid", `${sup},${third}`, `${sup},`])("an invalid or over-long member list disables the target %j", (ids) => {
    expect(productionTarget({ ...productionEnv, MENTOR_PRODUCTION_MEMBER_IDS: ids })).toBeNull();
    expect(historicalAccess(owner, { ...productionEnv, MENTOR_PRODUCTION_MEMBER_IDS: ids })).toBe(false);
  });
});
