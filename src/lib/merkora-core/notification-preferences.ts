export type NotificationPreferences = {
  financial: boolean;
  security: boolean;
  projects: boolean;
  subscription: boolean;
  inApp: boolean;
};

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  financial: true,
  security: true,
  projects: true,
  subscription: true,
  inApp: true,
};

export function normalizeNotificationPreferences(value: unknown): NotificationPreferences {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ...DEFAULT_NOTIFICATION_PREFERENCES };
  }
  const input = value as Record<string, unknown>;
  return {
    financial: typeof input.financial === "boolean" ? input.financial : true,
    security: typeof input.security === "boolean" ? input.security : true,
    projects: typeof input.projects === "boolean" ? input.projects : true,
    subscription: typeof input.subscription === "boolean" ? input.subscription : true,
    inApp: typeof input.inApp === "boolean" ? input.inApp : true,
  };
}
