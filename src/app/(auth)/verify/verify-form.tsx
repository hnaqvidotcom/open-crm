"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { resendCodeAction, verifyAction, type FormState } from "../actions";
import { FormMessage } from "../form-message";
import { Button, SubmitButton } from "@/components/ui/button";

export function VerifyForm({ next }: { next: string }) {
  const [state, action] = useActionState(verifyAction, undefined);
  const [resendState, setResendState] = useState<FormState>();
  const [resending, startResend] = useTransition();
  const [digits, setDigits] = useState<string[]>(Array(6).fill(""));
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  const formRef = useRef<HTMLFormElement>(null);

  function setAt(i: number, v: string) {
    const clean = v.replace(/\D/g, "");
    if (clean.length > 1) {
      // pasted the whole code
      const all = clean.slice(0, 6).split("");
      const nextDigits = Array(6).fill("").map((_, j) => all[j] ?? "");
      setDigits(nextDigits);
      inputs.current[Math.min(all.length, 5)]?.focus();
      if (all.length === 6) setTimeout(() => formRef.current?.requestSubmit(), 0);
      return;
    }
    const nextDigits = [...digits];
    nextDigits[i] = clean;
    setDigits(nextDigits);
    if (clean && i < 5) inputs.current[i + 1]?.focus();
    if (nextDigits.every(Boolean)) setTimeout(() => formRef.current?.requestSubmit(), 0);
  }

  const message = state?.error ? state : resendState;

  return (
    <form ref={formRef} action={action} className="space-y-5">
      <FormMessage error={message?.error} message={message?.message} />
      <input type="hidden" name="code" value={digits.join("")} />
      <input type="hidden" name="next" value={next} />
      <div className="flex justify-between gap-2">
        {digits.map((d, i) => (
          <input
            key={i}
            ref={(el) => {
              inputs.current[i] = el;
            }}
            value={d}
            onChange={(e) => setAt(i, e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Backspace" && !digits[i] && i > 0) inputs.current[i - 1]?.focus();
            }}
            inputMode="numeric"
            autoComplete={i === 0 ? "one-time-code" : "off"}
            autoFocus={i === 0}
            aria-label={`Digit ${i + 1}`}
            className="h-12 w-full rounded-xl border border-zinc-200 bg-white text-center font-mono text-lg font-semibold shadow-xs focus:border-brand-500 focus:ring-3 focus:ring-brand-500/15 focus:outline-none"
          />
        ))}
      </div>
      <SubmitButton className="w-full" size="lg">
        Verify and sign in
      </SubmitButton>
      <div className="flex items-center justify-between text-xs">
        <Link href="/login" className="text-zinc-500 hover:text-zinc-800">
          Use a different account
        </Link>
        <Button
          variant="ghost"
          size="sm"
          loading={resending}
          onClick={() => startResend(async () => setResendState(await resendCodeAction()))}
        >
          Resend code
        </Button>
      </div>
    </form>
  );
}
