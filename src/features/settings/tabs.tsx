"use client";

import { ProfileSettings, SecuritySettings } from "./account";
import { BillingSettings } from "./billing";
import { ApiSettings } from "./api-keys";
import { NotificationSettings, PreferenceSettings } from "./preferences";
import type { SettingsTabId } from "./config";

export function SettingsTab({ tab }: { tab: SettingsTabId }) {
  switch (tab) {
    case "profile":
      return <ProfileSettings />;
    case "security":
      return <SecuritySettings />;
    case "notifications":
      return <NotificationSettings />;
    case "billing":
      return <BillingSettings />;
    case "api":
      return <ApiSettings />;
    case "preferences":
      return <PreferenceSettings />;
  }
}
