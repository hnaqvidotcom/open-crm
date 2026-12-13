"use client";

import { useActionState } from "react";
import type { FormState } from "./actions";
import { FormMessage } from "./form-message";
import { Field, Input } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/button";

/** Shared form for reset, invite and setup: optional name/email + password twice. */
export function PasswordForm({
  action,
  submitLabel,
  withName,
  email,
  emailEditable,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  submitLabel: string;
  withName?: boolean;
  email?: string;
  emailEditable?: boolean;
}) {
  const [state, formAction] = useActionState(action, undefined);
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage error={state?.error} message={state?.message} />
      {(email !== undefined || emailEditable) && (
        <Field label="Email" htmlFor="email">
          <Input id="email" name="email" type="email" defaultValue={email} readOnly={!emailEditable} required />
        </Field>
      )}
      {withName && (
        <Field label="Full name" htmlFor="full_name">
          <Input id="full_name" name="full_name" autoComplete="name" required autoFocus />
        </Field>
      )}
      <Field label="Password" htmlFor="password" hint="At least 8 characters.">
        <Input id="password" name="password" type="password" autoComplete="new-password" required minLength={8} />
      </Field>
      <Field label="Confirm password" htmlFor="confirm">
        <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required />
      </Field>
      <SubmitButton className="w-full" size="lg">
        {submitLabel}
      </SubmitButton>
    </form>
  );
}
