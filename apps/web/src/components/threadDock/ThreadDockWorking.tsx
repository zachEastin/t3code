import { ChevronsDownUpIcon, ChevronsUpDownIcon } from "lucide-react";
import { useGT } from "gt-react";
import type { ReactNode } from "react";

import { useThreadDockStore } from "../../threadDockStore";
import { CollapsibleSectionHeader } from "../ui/collapsible-section-header";

/**
 * The tab's Working area: its working threads, below the rest. Like the sidebar's Working shelf,
 * it folds; its rows are one line until widened.
 */
export function ThreadDockWorkingSection(props: {
  readonly count: number;
  readonly renderRows: (compact: boolean) => ReactNode;
}) {
  const gt = useGT();
  const expanded = useThreadDockStore((state) => state.workingExpanded);
  const setExpanded = useThreadDockStore((state) => state.setWorkingExpanded);
  const compact = useThreadDockStore((state) => state.workingCompact);
  const setCompact = useThreadDockStore((state) => state.setWorkingCompact);
  if (props.count === 0) return null;
  return (
    // Sits at the bottom of the tab, so threads that start working move down into it.
    <section data-thread-dock-working="" className="mt-auto flex flex-col gap-px pt-2">
      <div className="flex items-center gap-0.5">
        <div className="min-w-0 flex-1">
          <CollapsibleSectionHeader
            expanded={expanded}
            onClick={() => setExpanded(!expanded)}
            accessory={<span className="font-normal tabular-nums">{props.count}</span>}
          >
            {gt({ context: "sidebar section" })`Working`}
          </CollapsibleSectionHeader>
        </div>
        {expanded ? (
          <button
            type="button"
            aria-label={compact ? gt`Show full working rows` : gt`Show compact working rows`}
            aria-pressed={compact}
            className="inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
            onClick={() => setCompact(!compact)}
          >
            {compact ? (
              <ChevronsUpDownIcon className="size-3.5" />
            ) : (
              <ChevronsDownUpIcon className="size-3.5" />
            )}
          </button>
        ) : null}
      </div>
      {expanded ? props.renderRows(compact) : null}
    </section>
  );
}
