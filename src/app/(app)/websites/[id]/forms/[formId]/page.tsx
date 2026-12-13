import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireRole } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { appUrl } from "@/lib/env";
import type { CrmForm } from "@/lib/types";
import { FormBuilder } from "./form-builder";

export const metadata: Metadata = { title: "Form builder" };

export default async function FormPage({ params }: PageProps<"/websites/[id]/forms/[formId]">) {
  await requireRole("admin");
  const { id, formId } = await params;
  const supabase = await createClient();
  const [{ data: form }, { data: website }] = await Promise.all([
    supabase.from("forms").select("*").eq("id", formId).eq("website_id", id).maybeSingle(),
    supabase.from("websites").select("id, name, domain").eq("id", id).maybeSingle(),
  ]);
  if (!form || !website) notFound();

  return (
    <>
      <Link href={`/websites/${id}`} className="mb-3 inline-flex items-center gap-1 text-xs text-zinc-500 hover:text-zinc-800">
        <ArrowLeft className="size-3.5" /> {website.name}
      </Link>
      <FormBuilder
        form={form as CrmForm}
        websiteName={website.name}
        apiBase={`${appUrl()}/api/v1`}
        turnstileConfigured={Boolean(process.env.TURNSTILE_SECRET_KEY)}
      />
    </>
  );
}
