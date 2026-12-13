import { NextResponse, type NextRequest } from "next/server";
import { allowedOrigin, loadForm } from "@/lib/submissions";
import { publicFields } from "@/lib/forms";
import { appUrl } from "@/lib/env";

function cors(origin: string | null) {
  return {
    "Access-Control-Allow-Origin": origin ?? "null",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    Vary: "Origin",
  };
}

/** Public form definition, so a website can render the form dynamically. */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/v1/forms/[formId]">) {
  const { formId } = await ctx.params;
  const loaded = await loadForm(formId);
  if (!loaded || !loaded.form.is_active || !loaded.website.is_active) {
    return NextResponse.json({ ok: false, error: "Form not found" }, { status: 404 });
  }
  const origin = allowedOrigin(loaded.website, request.headers.get("origin"));
  return NextResponse.json(
    {
      ok: true,
      form: {
        id: loaded.form.id,
        name: loaded.form.name,
        description: loaded.form.description,
        fields: publicFields(loaded.form.fields),
        successMessage: loaded.form.settings.successMessage || "Thanks! We'll be in touch soon.",
        submitUrl: `${appUrl()}/api/v1/forms/${loaded.form.id}/submit`,
      },
    },
    { headers: cors(origin) },
  );
}

export async function OPTIONS(request: NextRequest, ctx: RouteContext<"/api/v1/forms/[formId]">) {
  const { formId } = await ctx.params;
  const loaded = await loadForm(formId);
  const origin = loaded ? allowedOrigin(loaded.website, request.headers.get("origin")) : null;
  return new NextResponse(null, { status: 204, headers: cors(origin) });
}
