"use client";

import { useActionState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { loginAction } from "../actions";
import { FormMessage } from "../form-message";
import { Field, Input } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/button";

export function LoginForm() {
  const params = useSearchParams();
  const [state, action] = useActionState(loginAction, undefined);
  const notice = params.get("reset")
    ? "Password updated. Sign in with your new password."
    : params.get("welcome")
      ? "Your account is ready. Sign in to continue."
      : undefined;

  return (
    <form action={action} className="space-y-4">
      <FormMessage error={state?.error} message={state?.error ? undefined : notice} />
      <input type="hidden" name="next" value={params.get("next") ?? ""} />
      <Field label="Email" htmlFor="email">
        <Input id="email" name="email" type="email" autoComplete="email" required autoFocus placeholder="you@company.com" />
      </Field>
      <Field label="Password" htmlFor="password">
        <Input id="password" name="password" type="password" autoComplete="current-password" required />
      </Field>
      <div className="flex justify-end">
        <Link href="/forgot-password" className="text-xs font-medium text-brand-600 hover:text-brand-700">
          Forgot password?
        </Link>
      </div>
      <SubmitButton className="w-full" size="lg">
        Continue
      </SubmitButton>
    </form>
  );
}
