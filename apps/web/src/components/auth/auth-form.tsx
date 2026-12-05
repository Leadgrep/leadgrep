"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { createLeadGrepAuthClient } from "@leadgrep/auth/client";
import { Field, FormError } from "@/components/app/field";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { safeRedirectPath } from "@/lib/safe-redirect";
import { useFieldIds } from "@/hooks/use-field-ids";

export function AuthForm({ mode }: { mode: "sign-in" | "sign-up" }) {
  const fieldId = useFieldIds();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const isSignUp = mode === "sign-up";

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    setError(null);
    startTransition(async () => {
      const client = createLeadGrepAuthClient();
      const result = isSignUp
        ? await client.signUp({ name: String(form.get("name") ?? "").trim(), email, password })
        : await client.signIn({ email, password });
      if (result.error) {
        setError(result.error);
        return;
      }
      router.push(isSignUp ? "/onboarding" : safeRedirectPath(searchParams.get("next")));
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{isSignUp ? "Create your account" : "Sign in"}</CardTitle>
        <CardDescription>
          {isSignUp ? "Start finding people who need your product." : "Welcome back."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-4">
          {isSignUp ? (
            <Field label="Name" htmlFor={fieldId("name")}>
              <Input
                id={fieldId("name")}
                name="name"
                autoComplete="name"
                required
                maxLength={100}
              />
            </Field>
          ) : null}
          <Field label="Email" htmlFor={fieldId("email")}>
            <Input id={fieldId("email")} name="email" type="email" autoComplete="email" required />
          </Field>
          <Field
            label="Password"
            htmlFor={fieldId("password")}
            hint={isSignUp ? "At least 8 characters." : undefined}
          >
            <Input
              id={fieldId("password")}
              name="password"
              type="password"
              autoComplete={isSignUp ? "new-password" : "current-password"}
              required
              minLength={isSignUp ? 8 : undefined}
              maxLength={128}
            />
          </Field>
          <FormError message={error} />
          <Button type="submit" className="w-full" disabled={pending}>
            {pending ? "Please wait…" : isSignUp ? "Create account" : "Sign in"}
          </Button>
        </form>
        <p className="mt-4 text-center text-sm text-muted-foreground">
          {isSignUp ? "Already have an account? " : "New to LeadGrep? "}
          <Link
            className="font-medium text-foreground underline-offset-4 hover:underline"
            href={isSignUp ? "/sign-in" : "/sign-up"}
          >
            {isSignUp ? "Sign in" : "Create an account"}
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
