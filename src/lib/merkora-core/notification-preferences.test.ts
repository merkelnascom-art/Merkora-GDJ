import { describe, expect, it } from "vitest";
import { DEFAULT_NOTIFICATION_PREFERENCES, normalizeNotificationPreferences } from "./notification-preferences";

describe("normalizeNotificationPreferences", () => {
  it("keeps the five supported categories and defaults missing values to enabled", () => {
    expect(normalizeNotificationPreferences({ financial: false, projects: false })).toEqual({
      financial: false, security: true, projects: false, subscription: true, inApp: true,
    });
  });

  it("ignores unknown keys and rejects non-boolean values", () => {
    expect(normalizeNotificationPreferences({ financial: "off", marketing: false })).toEqual(DEFAULT_NOTIFICATION_PREFERENCES);
  });

  it("does not allow disabling the in-app channel through malformed values", () => {
    expect(normalizeNotificationPreferences({ inApp: null })).toEqual(DEFAULT_NOTIFICATION_PREFERENCES);
  });
});
