import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/brand/logo";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="relative flex flex-1 flex-col items-center justify-center gap-8 overflow-hidden px-6 py-16">
      <div
        aria-hidden
        className="bg-grid absolute inset-0 mask-[radial-gradient(ellipse_at_center,black,transparent_70%)]"
      />
      <div
        aria-hidden
        className="absolute top-1/4 left-1/2 h-80 w-[40rem] -translate-x-1/2 rounded-full bg-linear-to-br from-primary/15 via-emerald-500/5 to-transparent blur-3xl"
      />
      <Link href="/" className="relative rounded-lg" aria-label="LeadGrep home">
        <Logo className="text-xl" />
      </Link>
      <div className="relative w-full max-w-sm">{children}</div>
    </main>
  );
}
