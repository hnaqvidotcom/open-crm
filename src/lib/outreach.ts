// Outreach constants shared by server and client.
import type { OutreachActivityType, OutreachEvent, OutreachMetric } from "@/lib/types";

export const OUTREACH_METRICS: { key: OutreachMetric; label: string; short: string }[] = [
  { key: "connection_sent", label: "Connection requests", short: "Connections" },
  { key: "message_sent", label: "Messages sent", short: "Messages" },
  { key: "replied", label: "Replies", short: "Replies" },
  { key: "meeting_booked", label: "Meetings booked", short: "Meetings" },
];

export const OUTREACH_EVENTS: { key: OutreachEvent; label: string; verb: string }[] = [
  { key: "connection_sent", label: "Connection sent", verb: "sent a connection request" },
  { key: "connected", label: "Connected", verb: "connected" },
  { key: "message_sent", label: "Message sent", verb: "sent a message" },
  { key: "replied", label: "Replied", verb: "got a reply" },
  { key: "meeting_booked", label: "Meeting booked", verb: "booked a meeting" },
];

export const ACTIVITY_LABEL: Record<OutreachActivityType, string> = {
  note: "Note",
  connection_sent: "Connection request sent",
  connected: "Connected",
  message_sent: "Message sent",
  replied: "Replied",
  meeting_booked: "Meeting booked",
  stage_change: "Stage changed",
  assignment: "Owner changed",
  created: "Added",
  converted: "Converted to lead",
};

export function prospectName(p: { full_name: string; linkedin: string | null; number: number }) {
  return p.full_name || p.linkedin || `Prospect #${p.number}`;
}
