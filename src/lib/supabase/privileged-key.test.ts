import { describe, expect, it } from "vitest";
import { resolveSupabasePrivilegedKey } from "./privileged-key";

describe("resolveSupabasePrivilegedKey", () => {
  it("uses only the Production secret key in Production", () => {
    expect(resolveSupabasePrivilegedKey({
      VERCEL_ENV: "production",
      SUPABASE_PROD_SECRET_KEY: " prod-secret ",
      SUPABASE_TEST_SERVICE_ROLE_KEY: "test-service-role",
      SUPABASE_SERVICE_ROLE_KEY: "legacy-test-key",
    })).toBe("prod-secret");
  });

  it("never falls back to a Test key when the Production key is missing", () => {
    expect(resolveSupabasePrivilegedKey({
      VERCEL_ENV: "production",
      SUPABASE_TEST_SERVICE_ROLE_KEY: "test-service-role",
      SUPABASE_SERVICE_ROLE_KEY: "legacy-test-key",
    })).toBeNull();
  });

  it("prefers the explicitly named Test service-role key in Preview", () => {
    expect(resolveSupabasePrivilegedKey({
      VERCEL_ENV: "preview",
      SUPABASE_TEST_SERVICE_ROLE_KEY: "test-service-role",
      SUPABASE_SERVICE_ROLE_KEY: "legacy-test-key",
    })).toBe("test-service-role");
  });

  it("supports the existing legacy Test Preview variable during migration", () => {
    expect(resolveSupabasePrivilegedKey({
      VERCEL_ENV: "preview",
      SUPABASE_SERVICE_ROLE_KEY: "legacy-test-key",
    })).toBe("legacy-test-key");
  });

  it("uses the Test credential for local development", () => {
    expect(resolveSupabasePrivilegedKey({
      SUPABASE_TEST_SERVICE_ROLE_KEY: "test-service-role",
    })).toBe("test-service-role");
  });
});
