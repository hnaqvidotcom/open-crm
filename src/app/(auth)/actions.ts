"use server";

import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createAdminClient, createStatelessClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { decrypt, encrypt, generateOtp, generateToken, hashSecret, safeEqual } from "@/lib/auth/crypto";
import { otpEmail, resetEmail, sendEmail } from "@/lib/email";

export type FormState = { error?: string; message?: string } | undefined;

const CHALLENGE_COOKIE = "crm_challenge";
const OTP_TTL_MS = 10 * 60 * 1000;
const RESEND_COOLDOWN_MS = 30 * 1000;
const MAX_ATTEMPTS = 5;

function safeNext(next: FormDataEntryValue | null): string {
  const n = typeof next === "string" ? next : "";
  return n.startsWith("/") && !n.startsWith("//") ? n : "/dashboard";
}

/** Find a Supabase Auth user by email (the admin API has no direct lookup). */
async function findAuthUserByEmail(email: string) {
  const admin = createAdminClient();
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) return null;
    const match = data.users.find((u) => u.email?.toLowerCase() === email);
    if (match) return match;
    if (data.users.length < 200) return null;
  }
  return null;
}

const credentials = z.object({
  email: z.email("Enter a valid email address").transform((e) => e.trim().toLowerCase()),
  password: z.string().min(1, "Enter your password"),
});

// -----------------------------------------------------------------------------
// Step 1: email + password, then email a one-time code
// -----------------------------------------------------------------------------
export async function loginAction(_: FormState, formData: FormData): Promise<FormState> {
  const parsed = credentials.safeParse({ email: formData.get("email"), password: formData.get("password") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const stateless = createStatelessClient();
  const { data, error } = await stateless.auth.signInWithPassword(parsed.data);
  if (error?.code === "email_provider_disabled") {
    return {
      error:
        "Email sign-in is turned off in Supabase. Enable it under Authentication → Sign In / Providers → Email (keep “Allow new users to sign up” off).",
    };
  }
  if (error && error.code !== "invalid_credentials" && error.status !== 400) {
    console.error("[login] Supabase sign-in error:", error.code, error.message);
    return { error: "Sign-in is unavailable right now. Check the server logs." };
  }
  if (error || !data.session) return { error: "Invalid email or password." };

  const admin = createAdminClient();
  const { data: profile } = await admin.from("profiles").select("id, is_active").eq("id", data.user.id).maybeSingle();
  if (!profile || !profile.is_active) {
    await admin.auth.admin.signOut(data.session.access_token, "local");
    return { error: "This account is disabled. Contact your administrator." };
  }

  const id = randomUUID();
  const code = generateOtp();
  await admin.from("login_challenges").delete().eq("user_id", data.user.id);
  const { error: insertError } = await admin.from("login_challenges").insert({
    id,
    user_id: data.user.id,
    email: parsed.data.email,
    code_hash: hashSecret(`${id}:${code}`),
    payload: encrypt(JSON.stringify({ a: data.session.access_token, r: data.session.refresh_token })),
    expires_at: new Date(Date.now() + OTP_TTL_MS).toISOString(),
  });
  if (insertError) return { error: "Could not start sign-in. Please try again." };

  const mail = await sendEmail({ to: parsed.data.email, ...otpEmail(code) });
  if (!mail.ok) return { error: "We couldn't send your login code. Please try again shortly." };

  (await cookies()).set(CHALLENGE_COOKIE, id, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 15 * 60,
  });

  const next = safeNext(formData.get("next"));
  redirect(next === "/dashboard" ? "/verify" : `/verify?next=${encodeURIComponent(next)}`);
}

// -----------------------------------------------------------------------------
// Step 2: confirm the code and only then hand the session to the browser
// -----------------------------------------------------------------------------
export async function verifyAction(_: FormState, formData: FormData): Promise<FormState> {
  const jar = await cookies();
  const id = jar.get(CHALLENGE_COOKIE)?.value;
  const code = String(formData.get("code") ?? "").replace(/\D/g, "");
  if (!id) return { error: "Your sign-in expired. Please sign in again." };
  if (code.length !== 6) return { error: "Enter the 6-digit code from your email." };

  const admin = createAdminClient();
  const { data: challenge } = await admin.from("login_challenges").select("*").eq("id", id).maybeSingle();

  if (!challenge || new Date(challenge.expires_at).getTime() < Date.now()) {
    if (challenge) await admin.from("login_challenges").delete().eq("id", id);
    jar.delete(CHALLENGE_COOKIE);
    return { error: "This code has expired. Please sign in again." };
  }
  if (challenge.attempts >= MAX_ATTEMPTS) {
    await admin.from("login_challenges").delete().eq("id", id);
    jar.delete(CHALLENGE_COOKIE);
    return { error: "Too many incorrect attempts. Please sign in again." };
  }
  if (!safeEqual(hashSecret(`${id}:${code}`), challenge.code_hash)) {
    await admin.from("login_challenges").update({ attempts: challenge.attempts + 1 }).eq("id", id);
    const left = MAX_ATTEMPTS - challenge.attempts - 1;
    return { error: left > 0 ? `Incorrect code. ${left} attempt${left === 1 ? "" : "s"} left.` : "Incorrect code." };
  }

  const tokens = JSON.parse(decrypt(challenge.payload)) as { a: string; r: string };
  await admin.from("login_challenges").delete().eq("id", id);
  jar.delete(CHALLENGE_COOKIE);

  const supabase = await createClient();
  const { error } = await supabase.auth.setSession({ access_token: tokens.a, refresh_token: tokens.r });
  if (error) return { error: "Your sign-in expired. Please sign in again." };

  redirect(safeNext(formData.get("next")));
}

export async function resendCodeAction(): Promise<FormState> {
  const id = (await cookies()).get(CHALLENGE_COOKIE)?.value;
  if (!id) return { error: "Your sign-in expired. Please sign in again." };

  const admin = createAdminClient();
  const { data: challenge } = await admin.from("login_challenges").select("*").eq("id", id).maybeSingle();
  if (!challenge) return { error: "Your sign-in expired. Please sign in again." };

  const wait = new Date(challenge.last_sent_at).getTime() + RESEND_COOLDOWN_MS - Date.now();
  if (wait > 0) return { error: `Please wait ${Math.ceil(wait / 1000)}s before requesting a new code.` };

  const code = generateOtp();
  await admin
    .from("login_challenges")
    .update({
      code_hash: hashSecret(`${id}:${code}`),
      attempts: 0,
      last_sent_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + OTP_TTL_MS).toISOString(),
    })
    .eq("id", id);

  const mail = await sendEmail({ to: challenge.email, ...otpEmail(code) });
  return mail.ok ? { message: "A new code is on its way." } : { error: "We couldn't send the code. Try again shortly." };
}

export async function logoutAction() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

// -----------------------------------------------------------------------------
// Password reset
// -----------------------------------------------------------------------------
export async function forgotPasswordAction(_: FormState, formData: FormData): Promise<FormState> {
  const parsed = z.email().safeParse(String(formData.get("email") ?? "").trim().toLowerCase());
  if (!parsed.success) return { error: "Enter a valid email address." };

  const admin = createAdminClient();
  const { data: profile } = await admin
    .from("profiles")
    .select("id, is_active")
    .eq("email", parsed.data)
    .maybeSingle();

  if (profile?.is_active) {
    const token = generateToken();
    await admin.from("password_resets").insert({
      user_id: profile.id,
      token_hash: hashSecret(token),
      expires_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    });
    await sendEmail({ to: parsed.data, ...resetEmail(token) });
  }
  return { message: "If that email belongs to an account, a reset link is on its way." };
}

const newPassword = z
  .object({
    password: z.string().min(8, "Use at least 8 characters").max(72, "Use at most 72 characters"),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { message: "Passwords don't match", path: ["confirm"] });

export async function resetPasswordAction(token: string, _: FormState, formData: FormData): Promise<FormState> {
  const parsed = newPassword.safeParse({ password: formData.get("password"), confirm: formData.get("confirm") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const admin = createAdminClient();
  const { data: reset } = await admin
    .from("password_resets")
    .select("*")
    .eq("token_hash", hashSecret(token))
    .is("used_at", null)
    .maybeSingle();
  if (!reset || new Date(reset.expires_at).getTime() < Date.now()) {
    return { error: "This reset link is invalid or has expired." };
  }

  const { error } = await admin.auth.admin.updateUserById(reset.user_id, { password: parsed.data.password });
  if (error) return { error: error.message };
  await admin.from("password_resets").update({ used_at: new Date().toISOString() }).eq("id", reset.id);
  redirect("/login?reset=1");
}

// -----------------------------------------------------------------------------
// Accept an invitation
// -----------------------------------------------------------------------------
export async function acceptInviteAction(token: string, _: FormState, formData: FormData): Promise<FormState> {
  const fullName = String(formData.get("full_name") ?? "").trim();
  if (fullName.length < 2) return { error: "Enter your full name." };
  const parsed = newPassword.safeParse({ password: formData.get("password"), confirm: formData.get("confirm") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const admin = createAdminClient();
  const { data: invite } = await admin
    .from("invitations")
    .select("*")
    .eq("token_hash", hashSecret(token))
    .is("accepted_at", null)
    .maybeSingle();
  if (!invite || new Date(invite.expires_at).getTime() < Date.now()) {
    return { error: "This invitation is invalid or has expired. Ask for a new one." };
  }

  const { data: created, error } = await admin.auth.admin.createUser({
    email: invite.email,
    password: parsed.data.password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });
  if (error || !created.user) {
    return { error: error?.message.includes("already") ? "An account with this email already exists. Sign in instead." : error?.message || "Could not create your account." };
  }

  const { error: profileError } = await admin.from("profiles").insert({
    id: created.user.id,
    email: invite.email,
    full_name: fullName,
    role: invite.role,
    manager_id: invite.manager_id,
    all_websites: invite.all_websites,
  });
  if (profileError) {
    await admin.auth.admin.deleteUser(created.user.id);
    return { error: "Could not create your profile. Please try again." };
  }

  if (invite.website_ids?.length && !invite.all_websites) {
    await admin
      .from("website_members")
      .insert(invite.website_ids.map((website_id: string) => ({ website_id, user_id: created.user!.id })));
  }
  await admin.from("invitations").update({ accepted_at: new Date().toISOString() }).eq("id", invite.id);
  redirect("/login?welcome=1");
}

// -----------------------------------------------------------------------------
// First-run setup: create the first admin
// -----------------------------------------------------------------------------
export async function setupAction(_: FormState, formData: FormData): Promise<FormState> {
  const allowed = (process.env.INITIAL_ADMIN_EMAIL || "").trim().toLowerCase();
  if (!allowed) return { error: "Set INITIAL_ADMIN_EMAIL in your environment first." };

  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const fullName = String(formData.get("full_name") ?? "").trim();
  if (email !== allowed) return { error: "Only the email in INITIAL_ADMIN_EMAIL can create the first admin." };
  if (fullName.length < 2) return { error: "Enter your full name." };
  const parsed = newPassword.safeParse({ password: formData.get("password"), confirm: formData.get("confirm") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const admin = createAdminClient();
  const { count } = await admin.from("profiles").select("id", { count: "exact", head: true }).eq("role", "admin");
  if ((count ?? 0) > 0) return { error: "Setup is already complete. Sign in instead." };

  // A login account for this email may already exist without a CRM profile
  // (for example after an interrupted setup). Reuse it instead of failing.
  const orphan = await findAuthUserByEmail(email);
  let userId: string;
  let createdNow = false;
  if (orphan) {
    const { error } = await admin.auth.admin.updateUserById(orphan.id, {
      password: parsed.data.password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });
    if (error) return { error: error.message };
    userId = orphan.id;
  } else {
    const { data: created, error } = await admin.auth.admin.createUser({
      email,
      password: parsed.data.password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });
    if (error || !created.user) return { error: error?.message || "Could not create the account." };
    userId = created.user.id;
    createdNow = true;
  }

  const { error: profileError } = await admin.from("profiles").upsert({
    id: userId,
    email,
    full_name: fullName,
    role: "admin",
    all_websites: true,
    is_active: true,
  });
  if (profileError) {
    console.error("[setup] profile insert failed:", profileError.code, profileError.message);
    if (createdNow) {
      const { error: deleteError } = await admin.auth.admin.deleteUser(userId);
      if (deleteError) console.error("[setup] cleanup failed:", deleteError.message);
    }
    return { error: `Could not create the profile: ${profileError.message}. Did you run the SQL migration?` };
  }
  redirect("/login?welcome=1");
}
