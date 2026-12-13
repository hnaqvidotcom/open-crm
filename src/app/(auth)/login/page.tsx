import { Suspense } from "react";
import type { Metadata } from "next";
import { LoginForm } from "./login-form";
import { AuthHeading } from "../form-message";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <>
      <AuthHeading title="Welcome back" description="Sign in with your work email. We'll email you a one-time code." />
      <Suspense>
        <LoginForm />
      </Suspense>
    </>
  );
}
