export type Role = "admin" | "manager" | "rep";
export type StageKind = "open" | "won" | "lost";
export type Priority = "low" | "medium" | "high";
export type ActivityType =
  | "note"
  | "call"
  | "email"
  | "meeting"
  | "stage_change"
  | "assignment"
  | "created"
  | "updated";
export type TargetMetric = "deals_won" | "revenue" | "activities" | "leads_contacted";

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  title: string | null;
  phone: string | null;
  role: Role;
  manager_id: string | null;
  all_websites: boolean;
  is_active: boolean;
  email_notifications: boolean;
  slack_user_id?: string | null;
  created_at: string;
}

export interface Website {
  id: string;
  name: string;
  domain: string | null;
  color: string;
  allowed_origins: string[];
  secret_key_hint: string | null;
  auto_assign: boolean;
  is_active: boolean;
  created_at: string;
  receipt_enabled?: boolean;
  receipt_from?: string | null;
  receipt_reply_to?: string | null;
  booking_url?: string | null;
  slack_channel?: string | null;
}

export type FieldType =
  | "text"
  | "email"
  | "phone"
  | "textarea"
  | "number"
  | "select"
  | "radio"
  | "checkbox"
  | "date"
  | "url"
  | "hidden";

/** Which lead column a form field fills in (everything is also kept in lead.data). */
export type FieldMapping = "name" | "first_name" | "last_name" | "email" | "phone" | "company" | "message" | "value";

export interface FormField {
  id: string;
  key: string;
  label: string;
  type: FieldType;
  required: boolean;
  placeholder?: string;
  options?: string[];
  mapTo?: FieldMapping | null;
}

export interface FormSettings {
  successMessage?: string;
  redirectUrl?: string;
  notifyEmails?: string[];
  defaultTags?: string[];
  /** Cloudflare Turnstile bot check. "log" records the result but never blocks. */
  turnstile?: { mode: TurnstileMode; action?: string };
}

export type TurnstileMode = "off" | "log" | "enforce";

export interface CrmForm {
  id: string;
  website_id: string;
  name: string;
  description: string | null;
  fields: FormField[];
  settings: FormSettings;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Stage {
  id: string;
  name: string;
  kind: StageKind;
  position: number;
  color: string;
}

export interface PersonalStage {
  id: string;
  user_id: string;
  stage_id: string;
  name: string;
  position: number;
}

export interface Lead {
  id: string;
  number: number;
  website_id: string | null;
  form_id: string | null;
  name: string;
  email: string | null;
  phone: string | null;
  company: string | null;
  message: string | null;
  value: number;
  currency: string;
  priority: Priority;
  tags: string[];
  stage_id: string | null;
  personal_stage_id: string | null;
  assigned_to: string | null;
  assigned_at: string | null;
  source: string;
  data: Record<string, unknown>;
  meta: Record<string, unknown>;
  position: number;
  next_follow_up_at: string | null;
  first_contacted_at: string | null;
  won_at: string | null;
  lost_at: string | null;
  lost_reason: string | null;
  socials: string[];
  created_at: string;
  updated_at: string;
}

export interface Activity {
  id: string;
  lead_id: string;
  user_id: string | null;
  type: ActivityType;
  content: string | null;
  meta: Record<string, unknown>;
  created_at: string;
}

export interface Task {
  id: string;
  lead_id: string | null;
  title: string;
  notes: string | null;
  due_at: string | null;
  completed_at: string | null;
  assigned_to: string;
  created_by: string | null;
  created_at: string;
}

export interface Target {
  id: string;
  user_id: string;
  metric: TargetMetric;
  period_start: string;
  period_end: string;
  target_value: number;
  created_at: string;
}

export interface Notification {
  id: string;
  title: string;
  body: string | null;
  link: string | null;
  read_at: string | null;
  created_at: string;
}

export type ActionResult<T = undefined> =
  | { ok: true; data?: T; message?: string }
  | { ok: false; error: string };

export interface LeadDelivery {
  id: string;
  lead_id: string;
  channel: "receipt" | "slack";
  status: "sending" | "sent" | "skipped" | "failed";
  recipient: string | null;
  detail: string | null;
  created_at: string;
}

// --- Outreach -----------------------------------------------------------------
export type OutreachEvent = "connection_sent" | "connected" | "message_sent" | "replied" | "meeting_booked";
export type OutreachActivityType = OutreachEvent | "note" | "stage_change" | "assignment" | "created" | "converted";
export type OutreachMetric = "connection_sent" | "message_sent" | "replied" | "meeting_booked";

export interface OutreachStage {
  id: string;
  name: string;
  kind: StageKind;
  position: number;
  color: string;
  event: OutreachEvent | null;
}

export interface Prospect {
  id: string;
  number: number;
  full_name: string;
  linkedin: string | null;
  headline: string | null;
  company: string | null;
  location: string | null;
  emails: string[];
  phones: string[];
  socials: string[];
  notes: string | null;
  tags: string[];
  stage_id: string | null;
  owner_id: string | null;
  position: number;
  next_follow_up_at: string | null;
  last_contacted_at: string | null;
  converted_lead_id: string | null;
  converted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProspectActivity {
  id: string;
  prospect_id: string;
  user_id: string | null;
  type: OutreachActivityType;
  content: string | null;
  meta: Record<string, unknown>;
  created_at: string;
}

export interface OutreachTarget {
  user_id: string;
  metric: OutreachMetric;
  daily_target: number;
}

// --- LinkedIn content -----------------------------------------------------------
export interface ContentProfile {
  user_id: string;
  enabled: boolean;
  website_id: string | null;
  niche: string;
  audience: string;
  offer: string;
  voice: string;
  experience: string;
  avoid: string;
  sample_posts: string;
  time_zone: string;
  post_times: string[];
  post_days: number[];
  updated_at: string;
}

export interface ContentNote {
  id: string;
  user_id: string;
  body: string;
  used_at: string | null;
  created_at: string;
}

export interface ContentPost {
  id: string;
  user_id: string;
  post_date: string;
  slot: number;
  scheduled_at: string;
  format: string;
  body: string;
  graphic: { kind: "quote" | "checklist" | "stat"; title: string; items?: string[]; value?: string } | null;
  photo_idea: string | null;
  photo_path: string | null;
  status: "ready" | "posted" | "skipped";
  posted_at: string | null;
  posted_url: string | null;
}
