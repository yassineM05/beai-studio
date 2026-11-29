import { MarketingNav } from "@/features/marketing/nav";
import { Footer } from "@/features/marketing/sections";

/** The marketing site is always dark — it gives the digital-human showcase a cinematic stage. */
export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="dark min-h-dvh bg-canvas text-fg [color-scheme:dark]">
      <MarketingNav />
      <main id="main">{children}</main>
      <Footer />
    </div>
  );
}
