import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { AuthShowcase } from "@/features/auth/showcase";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_1.05fr]">
      <div className="flex flex-col px-5 py-6 sm:px-10">
        <Link href="/" className="w-fit rounded-md" aria-label="BEAI Studio home">
          <Logo />
        </Link>
        <main id="main" className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-[400px]">{children}</div>
        </main>
        <p className="text-xs text-fg-subtle">© 2026 BEAI Studio · Building Ethical AI</p>
      </div>
      <AuthShowcase />
    </div>
  );
}
