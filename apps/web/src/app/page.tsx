import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function HomePage() {
  return (
    <main className="flex flex-1 items-center justify-center px-6 py-24">
      <div className="max-w-2xl space-y-6 text-center">
        <h1 className="text-4xl font-semibold tracking-tight">LeadGrep</h1>
        <p className="text-lg text-muted-foreground">
          Find people publicly describing the problems your product solves. LeadGrep monitors public
          conversations, scores buying intent with AI, and collects qualified leads in one inbox.
        </p>
        <div className="flex justify-center gap-3">
          <Button size="lg" asChild>
            <Link href="/sign-up">Create an account</Link>
          </Button>
          <Button size="lg" variant="outline" asChild>
            <Link href="/sign-in">Sign in</Link>
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Open source (AGPL-3.0) and self-hosted: your data and API keys stay on your server.
        </p>
      </div>
    </main>
  );
}
