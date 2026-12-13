import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";
import { hashSecret } from "@/lib/auth/crypto";
import { ROLE_LABEL, isPast } from "@/lib/utils";
import { acceptInviteAction } from "../../actions";
import { AuthHeading } from "../../form-message";
import { PasswordForm } from "../../password-form";
import { Skeleton } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Accept invitation" };

async function Invite({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const { data: invite } = await createAdminClient()
    .from("invitations")
    .select("email, role, expires_at, accepted_at")
    .eq("token_hash", hashSecret(token))
    .maybeSingle();

  if (!invite || invite.accepted_at || isPast(invite.expires_at)) {
    return (
      <>
        <AuthHeading title="Invitation unavailable" description="This invitation link is invalid, already used or expired. Ask your admin to send a new one." />
        <Link href="/login" className="text-sm font-medium text-brand-600">
          Go to sign in
        </Link>
      </>
    );
  }

  return (
    <>
      <AuthHeading
        title="Join your team"
        description={`You've been invited as ${ROLE_LABEL[invite.role as keyof typeof ROLE_LABEL]}. Set up your account to get started.`}
      />
      <PasswordForm action={acceptInviteAction.bind(null, token)} submitLabel="Create account" withName email={invite.email} />
    </>
  );
}

export default function InvitePage({ params }: PageProps<"/invite/[token]">) {
  return (
    <Suspense fallback={<Skeleton className="h-80" />}>
      <Invite params={params} />
    </Suspense>
  );
}
