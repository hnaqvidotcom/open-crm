import { Suspense } from "react";
import type { Metadata } from "next";
import { resetPasswordAction } from "../../actions";
import { AuthHeading } from "../../form-message";
import { PasswordForm } from "../../password-form";

export const metadata: Metadata = { title: "Choose a new password" };

async function ResetForm({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <PasswordForm action={resetPasswordAction.bind(null, token)} submitLabel="Update password" />;
}

export default function ResetPasswordPage({ params }: PageProps<"/reset-password/[token]">) {
  return (
    <>
      <AuthHeading title="Choose a new password" />
      <Suspense>
        <ResetForm params={params} />
      </Suspense>
    </>
  );
}
