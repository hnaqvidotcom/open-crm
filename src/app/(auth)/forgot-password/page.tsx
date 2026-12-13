"use client";

import { useActionState } from "react";
import Link from "next/link";
import { forgotPasswordAction } from "../actions";
import { AuthHeading, FormMessage } from "../form-message";
import { Field, Input } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/button";

export default function ForgotPasswordPage() {
  const [state, action] = useActionState(forgotPasswordAction, undefined);
  return (
    <>
      <AuthHeading title="Reset your password" description="Enter your work email and we'll send you a reset link." />
      <form action={action} className="space-y-4">
        <FormMessage error={state?.error} message={state?.message} />
        <Field label="Email" htmlFor="email">
          <Input id="email" name="email" type="email" required autoFocus placeholder="you@company.com" />
        </Field>
        <SubmitButton className="w-full" size="lg">
          Send reset link
        </SubmitButton>
        <p className="text-center text-xs">
          <Link href="/login" className="text-zinc-500 hover:text-zinc-800">
            Back to sign in
          </Link>
        </p>
      </form>
    </>
  );
}
