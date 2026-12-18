import { CircleCheck, Clock3, RotateCw, CircleAlert, Ban } from "lucide-react";

type Run = {
  state: string;
  attempts?: number;
  failure?: string;
};

export function RunStatus({
  run,
  pending,
  roster,
}: {
  run: Run;
  pending: number;
  roster: boolean;
}) {
  const retry = run.state === "QUEUED" && !!run.attempts;
  const states: Record<
    string,
    readonly [typeof CircleCheck, string, string | undefined, string]
  > = {
    COMPLETED: [
      CircleCheck,
      roster
        ? "Roster checked"
        : pending
          ? "Ready for review"
          : "Review complete",
      roster
        ? "Check the roster results below."
        : pending
          ? `${pending} ${pending === 1 ? "row needs" : "rows need"} a decision`
          : "No unresolved rows",
      "ready",
    ],
    FAILED: [CircleAlert, "Run stopped", run.failure, "warning"],
    CANCELLED: [Ban, "Run cancelled", "The original file is saved.", "paused"],
    QUEUED: retry
      ? [
          RotateCw,
          "Retry scheduled",
          "Your import is saved. Matching will restart automatically.",
          "warning",
        ]
      : [Clock3, "Waiting to start", "Your import is saved.", "paused"],
    PROCESSING: [
      RotateCw,
      roster ? "Checking members" : "Matching transactions",
      "You can leave this page and return later.",
      "active",
    ],
  } as const;
  const [Icon, title, note, tone] = states[
    run.state as keyof typeof states
  ] ?? [Clock3, "Checking status", "", "paused"];
  return (
    <div className={"runStatus " + tone} role="status" aria-live="polite">
      <span className="runIcon">
        <Icon size={20} aria-hidden />
      </span>
      <div>
        <strong>{title}</strong>
        <span>{note}</span>
      </div>
      {!!run.attempts && (
        <small>Attempt {Math.min(3, run.attempts)} of 3</small>
      )}
    </div>
  );
}
