import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { setupAction } from "../actions";
import { AuthHeading } from "../form-message";
import { PasswordForm } from "../password-form";
import { Skeleton } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Set up" };

async function Setup() {
  await connection();
  const { count, error } = await createAdminClient()
    .from("profiles")
    .select("id", { count: "exact", head: true })
    .eq("role", "admin");

  if (error) {
    return (
      <AuthHeading
        title="Database not ready"
        description="Run supabase/migrations/0001_init.sql in your Supabase SQL editor, then reload this page."
      />
    );
  }
  if ((count ?? 0) > 0) {
    return (
      <>
        <AuthHeading title="Already set up" description="An admin account exists. New people join by invitation." />
        <Link href="/login" className="text-sm font-medium text-brand-600">
          Go to sign in
        </Link>
      </>
    );
  }
  return (
    <>
      <AuthHeading title="Create the first admin" description="Use the email set in INITIAL_ADMIN_EMAIL. Everyone else joins by invitation." />
      <PasswordForm action={setupAction} submitLabel="Create admin account" withName emailEditable />
    </>
  );
}

export default function SetupPage() {
  return (
    <Suspense fallback={<Skeleton className="h-80" />}>
      <Setup />
    </Suspense>
  );
}
