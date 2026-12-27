import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import type { ContentPost } from "@/lib/types";

/** A post's graphic as a PNG sized for the LinkedIn feed (4:5). */
export async function contentGraphic(
  g: NonNullable<ContentPost["graphic"]>,
  { person, brand, color, headers }: { person: string; brand: string; color: string; headers?: Record<string, string> },
) {
  const titleSize = g.kind === "quote" ? (g.title.length > 90 ? 68 : 84) : g.title.length > 70 ? 56 : 68;
  const [regular, semibold] = await Promise.all([
    readFile(join(process.cwd(), "src/assets/fonts/inter-latin-400-normal.woff")),
    readFile(join(process.cwd(), "src/assets/fonts/inter-latin-600-normal.woff")),
  ]);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#fafaf9", color: "#18181b", padding: 96, fontFamily: "Inter" }}>
        <div style={{ display: "flex", width: 96, height: 12, borderRadius: 6, background: color }} />
        <div style={{ display: "flex", flexDirection: "column", flex: 1, justifyContent: "center" }}>
          {g.kind === "stat" && <div style={{ display: "flex", fontSize: 220, fontWeight: 600, letterSpacing: -8, lineHeight: 1, color, marginBottom: 40 }}>{g.value}</div>}
          <div style={{ display: "flex", fontSize: titleSize, fontWeight: 600, lineHeight: 1.2, letterSpacing: -1.5 }}>{g.title}</div>
          {g.kind === "checklist" && (
            <div style={{ display: "flex", flexDirection: "column", marginTop: 56 }}>
              {(g.items ?? []).map((item, i) => (
                <div key={i} style={{ display: "flex", alignItems: "flex-start", padding: "26px 0", borderTop: "2px solid #e7e5e4" }}>
                  <div style={{ display: "flex", width: 72, fontSize: 40, lineHeight: 1.35, color }}>{i + 1}</div>
                  <div style={{ display: "flex", flex: 1, fontSize: 40, lineHeight: 1.35, color: "#3f3f46" }}>{item}</div>
                </div>
              ))}
            </div>
          )}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 32, color: "#71717a" }}>
          <div style={{ display: "flex" }}>{person}</div>
          <div style={{ display: "flex" }}>{brand}</div>
        </div>
      </div>
    ),
    {
      width: 1080,
      height: 1350,
      headers,
      fonts: [
        { name: "Inter", data: regular, weight: 400, style: "normal" },
        { name: "Inter", data: semibold, weight: 600, style: "normal" },
      ],
    },
  );
}
