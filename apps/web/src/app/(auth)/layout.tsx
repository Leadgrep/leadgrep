import Link from "next/link";
import type { ReactNode } from "react";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 px-6 py-16">
      <Link href="/" className="text-xl font-semibold tracking-tight">
        LeadGrep
      </Link>
      <div className="w-full max-w-sm">{children}</div>
    </main>
  );
}
