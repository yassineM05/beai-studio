import {
  BarChart3,
  Bot,
  Clapperboard,
  Film,
  LayoutGrid,
  Settings,
  UsersRound,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  shortcut?: string;
}

export const PRIMARY_NAV: NavItem[] = [
  { href: "/dashboard", label: "Home", icon: LayoutGrid, shortcut: "G H" },
  { href: "/videos", label: "Videos", icon: Film, shortcut: "G V" },
  { href: "/studio", label: "Video studio", icon: Clapperboard, shortcut: "G S" },
  { href: "/avatars", label: "Avatars", icon: UsersRound, shortcut: "G A" },
  { href: "/agents", label: "Agents", icon: Bot, shortcut: "G G" },
  { href: "/analytics", label: "Analytics", icon: BarChart3, shortcut: "G N" },
];

export const SECONDARY_NAV: NavItem[] = [{ href: "/settings", label: "Settings", icon: Settings }];

export function titleForPath(pathname: string) {
  const all = [...PRIMARY_NAV, ...SECONDARY_NAV];
  const hit = all.find((n) => pathname === n.href || pathname.startsWith(`${n.href}/`));
  return hit?.label ?? "BEAI Studio";
}
