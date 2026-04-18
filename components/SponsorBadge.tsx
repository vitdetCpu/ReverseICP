import type { SponsorCall, SponsorId } from "@/lib/types";

const LABEL: Record<SponsorId, string> = {
  apify: "Apify",
  minds: "Minds AI",
  kalibr: "Kalibr",
};

export function SponsorBadge({
  sponsor,
  call,
}: {
  sponsor: SponsorId;
  call?: SponsorCall;
}) {
  const active = Boolean(call);
  const tone = active
    ? "bg-indigo-50 text-indigo-700 border-indigo-200"
    : "bg-zinc-50 text-zinc-600 border-zinc-200";
  const dot = active ? "bg-indigo-500" : "bg-zinc-300";

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium ${tone}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
      {LABEL[sponsor]}
    </span>
  );
}
