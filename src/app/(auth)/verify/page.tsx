import { Suspense } from "react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { AuthHeading } from "../form-message";
import { VerifyForm } from "./verify-form";
import { Skeleton } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Verify" };

function mask(email: string) {
  const [user, domain] = email.split("@");
  return `${user.slice(0, 2)}${"•".repeat(Math.max(1, user.length - 2))}@${domain}`;
}

async function Challenge({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const id = (await cookies()).get("crm_challenge")?.value;
  if (!id) redirect("/login");
  const { data } = await createAdminClient().from("login_challenges").select("email").eq("id", id).maybeSingle();
  if (!data) redirect("/login");
  const { next } = await searchParams;
  return (
    <>
      <AuthHeading
        title="Check your email"
        description={
          <>
            We sent a 6-digit code to <span className="font-medium text-zinc-800">{mask(data.email)}</span>.
          </>
        }
      />
      <VerifyForm next={next ?? ""} />
    </>
  );
}

export default function VerifyPage(props: PageProps<"/verify">) {
  return (
    <Suspense fallback={<Skeleton className="h-64" />}>
      <Challenge searchParams={props.searchParams as Promise<{ next?: string }>} />
    </Suspense>
  );
}
