import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { contentGraphic } from "@/lib/content-graphic";
import type { ContentPost } from "@/lib/types";

/** Renders a post's graphic as a PNG. */
export async function GET(request: Request, { params }: RouteContext<"/outreach/content/graphic/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
  const supabase = await createClient();
  const { data } = await supabase.from("content_posts").select("user_id, graphic, post_date, slot").eq("id", id).maybeSingle();
  const post = data as Pick<ContentPost, "user_id" | "graphic" | "post_date" | "slot"> | null;
  if (!post?.graphic) return new Response("Not found", { status: 404 });

  // Access to the post is checked above. The brand may be a website the viewer isn't a member of.
  const admin = createAdminClient();
  const [{ data: person }, { data: profile }] = await Promise.all([
    admin.from("profiles").select("full_name").eq("id", post.user_id).maybeSingle(),
    admin.from("content_profiles").select("websites(name, color)").eq("user_id", post.user_id).maybeSingle(),
  ]);
  const site = profile?.websites as unknown as { name: string; color: string | null } | null;
  const color = /^#[0-9a-f]{6}$/i.test(site?.color ?? "") ? site!.color! : "#4f46e5";
  return contentGraphic(post.graphic, {
    person: person?.full_name ?? "",
    brand: site?.name ?? "",
    color,
    headers: {
      "Cache-Control": "private, no-store",
      ...(new URL(request.url).searchParams.has("download")
        ? { "Content-Disposition": `attachment; filename="linkedin-${post.post_date}-${post.slot}.png"` }
        : {}),
    },
  });
}
