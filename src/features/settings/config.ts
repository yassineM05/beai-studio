import {
  Bell,
  CreditCard,
  KeyRound,
  ShieldCheck,
  SlidersHorizontal,
  UserRound,
} from "lucide-react";

export const SETTINGS_TABS = [
  { id: "profile", label: "Profile", icon: UserRound },
  { id: "security", label: "Security", icon: ShieldCheck },
  { id: "notifications", label: "Notifications", icon: Bell },
  { id: "billing", label: "Billing & plan", icon: CreditCard },
  { id: "api", label: "API keys", icon: KeyRound },
  { id: "preferences", label: "Preferences", icon: SlidersHorizontal },
] as const;

export type SettingsTabId = (typeof SETTINGS_TABS)[number]["id"];
export const isSettingsTab = (v: string): v is SettingsTabId =>
  SETTINGS_TABS.some((t) => t.id === v);
