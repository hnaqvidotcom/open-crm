import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/dal";
import { getOutreachStages, getPersonalStages, getStages } from "@/lib/data";
import { PageHeader } from "@/components/ui/misc";
import { OutreachStagesEditor } from "./outreach-stages";
import { PasswordCard, PersonalStagesCard, PipelineEditor, ProfileCard } from "./settings-forms";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const me = await requireUser();
  const [stages, personal, outreachStages] = await Promise.all([getStages(), getPersonalStages(me.id), getOutreachStages()]);

  return (
    <>
      <PageHeader title="Settings" />
      <div className="grid max-w-5xl gap-6 lg:grid-cols-2">
        <ProfileCard profile={me} />
        <PasswordCard />
        <PersonalStagesCard stages={stages} personal={personal} />
        {me.role === "admin" && <PipelineEditor stages={stages} />}
        {me.role === "admin" && <OutreachStagesEditor stages={outreachStages} />}
      </div>
    </>
  );
}
