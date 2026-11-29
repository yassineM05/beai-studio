"use client";

import * as React from "react";
import { MotionConfig } from "motion/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TooltipProvider } from "@/components/ui/overlay";
import { Toaster } from "@/components/ui/toaster";
import { useSettingsStore } from "@/stores/settings";

export type ThemePreference = "light" | "dark" | "system";

const ThemeContext = React.createContext<{
  theme: ThemePreference;
  resolved: "light" | "dark";
  setTheme: (t: ThemePreference) => void;
}>({ theme: "system", resolved: "light", setTheme: () => {} });

export const useTheme = () => React.useContext(ThemeContext);

/** Inline script that applies the stored theme before first paint (no flash). */
export const themeScript = `(function(){try{var t=localStorage.getItem('beai.theme')||'system';var d=t==='dark'||(t==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',d);}catch(e){}})();`;

function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = React.useState<ThemePreference>("system");
  const [resolved, setResolved] = React.useState<"light" | "dark">("light");

  React.useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read the stored preference after mount (SSR-safe)
      setThemeState((localStorage.getItem("beai.theme") as ThemePreference) || "system");
    } catch {
      /* ignore */
    }
  }, []);

  React.useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const dark = theme === "dark" || (theme === "system" && mq.matches);
      document.documentElement.classList.toggle("dark", dark);
      setResolved(dark ? "dark" : "light");
    };
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [theme]);

  const setTheme = React.useCallback((t: ThemePreference) => {
    setThemeState(t);
    try {
      localStorage.setItem("beai.theme", t);
    } catch {
      /* ignore */
    }
  }, []);

  return (
    <ThemeContext.Provider value={{ theme, resolved, setTheme }}>{children}</ThemeContext.Provider>
  );
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = React.useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { staleTime: 30_000, refetchOnWindowFocus: false, retry: 1 },
        },
      }),
  );
  const reduceMotion = useSettingsStore((s) => s.reduceMotion);
  React.useEffect(() => {
    document.documentElement.classList.toggle("reduce-motion", reduceMotion === "always");
  }, [reduceMotion]);
  return (
    <QueryClientProvider client={client}>
      <ThemeProvider>
        <MotionConfig
          reducedMotion={reduceMotion === "always" ? "always" : "user"}
          transition={{ ease: [0.22, 1, 0.36, 1] }}
        >
          <TooltipProvider>
            {children}
            <Toaster />
          </TooltipProvider>
        </MotionConfig>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
