// Small RFC 4180 CSV parser (quoted fields, escaped quotes, CRLF/LF, ; or , or tab).
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  const firstLine = src.split(/\r?\n/, 1)[0] ?? "";
  const delimiter = [",", ";", "\t"].reduce((best, d) => (firstLine.split(d).length > firstLine.split(best).length ? d : best), ",");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"' && field === "") quoted = true;
    else if (c === delimiter) {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      if (row.some((f) => f.trim() !== "")) rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f.trim() !== "")) rows.push(row);
  return rows;
}

export type ProspectColumn =
  | "full_name"
  | "first_name"
  | "last_name"
  | "linkedin"
  | "email"
  | "phone"
  | "company"
  | "headline"
  | "location"
  | "notes"
  | "social"
  | "tags"
  | "";

export const COLUMN_LABEL: Record<Exclude<ProspectColumn, "">, string> = {
  full_name: "Full name",
  first_name: "First name",
  last_name: "Last name",
  linkedin: "LinkedIn",
  email: "Email",
  phone: "Phone",
  company: "Company",
  headline: "Title / headline",
  location: "Location",
  notes: "Notes",
  social: "Other link",
  tags: "Tags",
};

/** Guesses which prospect field a CSV header holds (works with Sales Navigator / Apollo exports). */
export function guessColumn(header: string): ProspectColumn {
  const h = header.trim().toLowerCase().replace(/[_\-]+/g, " ");
  if (/linked ?in|profile url|li url|person linkedin/.test(h)) return "linkedin";
  if (/e-?mail/.test(h)) return "email";
  if (/phone|mobile|cell|whatsapp|tel/.test(h)) return "phone";
  if (/^first ?name$|^first$|given name/.test(h)) return "first_name";
  if (/^last ?name$|^last$|surname|family name/.test(h)) return "last_name";
  if (/^(full )?name$|contact name|person name|^lead$|^prospect$/.test(h)) return "full_name";
  if (/company|organi[sz]ation|account|employer/.test(h)) return "company";
  if (/title|headline|position|role|designation/.test(h)) return "headline";
  if (/location|city|country|region|address/.test(h)) return "location";
  if (/note|comment|description/.test(h)) return "notes";
  if (/twitter|instagram|facebook|website|url|github|link/.test(h)) return "social";
  if (/tag|label|list/.test(h)) return "tags";
  return "";
}
