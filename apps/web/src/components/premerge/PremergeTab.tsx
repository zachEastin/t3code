import { msg } from "gt-react";
import { ListChecksIcon } from "lucide-react";

import { cn } from "../../lib/utils";
import { usePremergeStatus } from "./premergeCoordinator";

export const PREMERGE_TAB_TITLE = msg("Pre-merge");

/** The add-tab menu entry, for the right panel's "+" menu and its empty state. */
export function premergeSurfaceActions(onAdd: (() => void) | undefined) {
  return onAdd
    ? [
        {
          label: PREMERGE_TAB_TITLE,
          description: msg("Watch the local pre-merge coordinator's queue live."),
          icon: ListChecksIcon,
          shortcut: "Q",
          available: true,
          disabledReason: "",
          onClick: onAdd,
        },
      ]
    : [];
}

/** A dot shows while the coordinator runs a check; it turns amber when the coordinator is unreachable. */
export function PremergeTabIcon() {
  const { snapshot, reachable, loaded } = usePremergeStatus();
  const running = snapshot?.jobs.some((job) => job.status === "running") ?? false;
  return (
    <>
      <ListChecksIcon className="size-3 shrink-0" />
      {loaded && (!reachable || running) ? (
        <span
          aria-hidden
          className={cn(
            "absolute -top-0.5 -right-0.5 size-1.5 rounded-full",
            reachable ? "bg-info" : "bg-warning",
          )}
        />
      ) : null}
    </>
  );
}
