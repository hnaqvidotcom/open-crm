import type { FieldMapping, FieldType, FormField } from "@/lib/types";

export const FIELD_TYPES: { value: FieldType; label: string }[] = [
  { value: "text", label: "Short text" },
  { value: "email", label: "Email" },
  { value: "phone", label: "Phone" },
  { value: "textarea", label: "Long text" },
  { value: "number", label: "Number" },
  { value: "select", label: "Dropdown" },
  { value: "radio", label: "Single choice" },
  { value: "checkbox", label: "Checkbox / multi choice" },
  { value: "date", label: "Date" },
  { value: "url", label: "URL" },
  { value: "hidden", label: "Hidden" },
];

export const FIELD_MAPPINGS: { value: FieldMapping; label: string }[] = [
  { value: "name", label: "Lead name" },
  { value: "first_name", label: "First name" },
  { value: "last_name", label: "Last name" },
  { value: "email", label: "Lead email" },
  { value: "phone", label: "Lead phone" },
  { value: "company", label: "Company" },
  { value: "message", label: "Message" },
  { value: "value", label: "Deal value" },
];

export function defaultFields(): FormField[] {
  return [
    { id: "f_name", key: "name", label: "Full name", type: "text", required: true, placeholder: "Jane Cooper", mapTo: "name" },
    { id: "f_email", key: "email", label: "Work email", type: "email", required: true, placeholder: "jane@company.com", mapTo: "email" },
    { id: "f_phone", key: "phone", label: "Phone", type: "phone", required: false, mapTo: "phone" },
    { id: "f_company", key: "company", label: "Company", type: "text", required: false, mapTo: "company" },
    { id: "f_message", key: "message", label: "How can we help?", type: "textarea", required: false, mapTo: "message" },
  ];
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const META_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "gclid", "fbclid", "page_url", "referrer"];

export interface ParsedSubmission {
  errors: Record<string, string>;
  data: Record<string, string | string[] | number>;
  lead: { name: string; email: string | null; phone: string | null; company: string | null; message: string | null; value: number };
  tracking: Record<string, string>;
}

function asString(v: unknown): string {
  if (v === undefined || v === null) return "";
  if (Array.isArray(v)) return v.map(asString).join(", ");
  return String(v).trim();
}

/** Validates a raw submission against the form definition and maps it onto lead columns. */
export function parseSubmission(fields: FormField[], body: Record<string, unknown>): ParsedSubmission {
  const errors: Record<string, string> = {};
  const data: ParsedSubmission["data"] = {};
  const mapped: Partial<Record<FieldMapping, string>> = {};

  for (const field of fields) {
    const raw = body[field.key];
    let value: string | string[] | number = "";

    if (field.type === "checkbox") {
      const list = (Array.isArray(raw) ? raw : raw === undefined || raw === null || raw === "" ? [] : [raw]).map(asString).filter(Boolean);
      if (field.options?.length) {
        const invalid = list.filter((v) => !field.options!.includes(v));
        if (invalid.length) errors[field.key] = `Invalid option: ${invalid.join(", ")}`;
        value = list;
      } else {
        value = list.some((v) => ["on", "true", "1", "yes"].includes(v.toLowerCase())) ? "yes" : "";
      }
    } else {
      const s = asString(raw).slice(0, field.type === "textarea" ? 5000 : 500);
      value = s;
      if (s) {
        if (field.type === "email" && !EMAIL_RE.test(s)) errors[field.key] = "Enter a valid email address";
        if (field.type === "phone" && !/^[+()\d\s.-]{5,25}$/.test(s)) errors[field.key] = "Enter a valid phone number";
        if (field.type === "number") {
          const n = Number(s);
          if (Number.isNaN(n)) errors[field.key] = "Enter a number";
          else value = n;
        }
        if (field.type === "url" && !/^https?:\/\/\S+$/i.test(s)) errors[field.key] = "Enter a valid URL";
        if (field.type === "date" && Number.isNaN(Date.parse(s))) errors[field.key] = "Enter a valid date";
        if ((field.type === "select" || field.type === "radio") && field.options?.length && !field.options.includes(s)) {
          errors[field.key] = "Choose one of the listed options";
        }
      }
    }

    const empty = Array.isArray(value) ? value.length === 0 : value === "";
    if (field.required && empty && !errors[field.key]) errors[field.key] = `${field.label} is required`;
    if (!empty) data[field.key] = value;
    if (field.mapTo && !empty) mapped[field.mapTo] = Array.isArray(value) ? value.join(", ") : String(value);
  }

  const tracking: Record<string, string> = {};
  for (const k of META_KEYS) {
    const v = asString(body[k]).slice(0, 500);
    if (v) tracking[k] = v;
  }

  const name = (mapped.name || [mapped.first_name, mapped.last_name].filter(Boolean).join(" ")).trim();
  const value = Number(mapped.value ?? 0);

  return {
    errors,
    data,
    tracking,
    lead: {
      name: name || mapped.email || "",
      email: mapped.email?.toLowerCase() || null,
      phone: mapped.phone || null,
      company: mapped.company || null,
      message: mapped.message || null,
      value: Number.isFinite(value) && value > 0 ? value : 0,
    },
  };
}

/** Public, safe subset of a form definition (served to websites). */
export function publicFields(fields: FormField[]) {
  return fields.map(({ key, label, type, required, placeholder, options }) => ({ key, label, type, required, placeholder, options }));
}
