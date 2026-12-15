import { useGT } from "gt-react";
import { useEffect, useState } from "react";

import { cn } from "~/lib/utils";

import { useThreadDockStore } from "../../threadDockStore";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { ThreadDockBadges, ThreadDockThreadList } from "./ThreadDockRows";
import { toastManager } from "../ui/toast";
import { installThreadDockDropListener, threadDockTargetProps } from "./threadDockDrag";
import { useThreadDockModel, type ThreadDockTabModel } from "./threadDockModel";

const MAX_TABS = 4;

function FloatingTab({ model }: { readonly model: ThreadDockTabModel }) {
  const [open, setOpen] = useState(false);
  const hasBadge = model.needsYouCount > 0 || model.unreadCount > 0;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        openOnHover
        delay={0}
        closeDelay={200}
        render={
          <button
            type="button"
            {...threadDockTargetProps(`tab:${model.tab.id}`)}
            className={cn(
              "inline-flex h-6 max-w-36 cursor-pointer items-center gap-1.5 rounded-full px-2 text-xs transition-colors",
              hasBadge ? "text-foreground" : "text-muted-foreground",
              "hover:bg-accent data-[popup-open]:bg-accent",
              "data-[thread-context-over]:bg-accent data-[thread-context-over]:ring-2 data-[thread-context-over]:ring-inset data-[thread-context-over]:ring-ring/60",
            )}
          />
        }
      >
        <span className="min-w-0 truncate font-medium">{model.tab.name}</span>
        <ThreadDockBadges needsYouCount={model.needsYouCount} unreadCount={model.unreadCount} />
      </PopoverTrigger>
      <PopoverPopup side="top" align="end" sideOffset={8} className="w-80">
        <div className="flex flex-col">
          <div className="px-2 pt-1 pb-1.5 text-xs font-medium text-muted-foreground">
            {model.tab.name}
          </div>
          <ThreadDockThreadList
            model={model}
            className="max-h-80 overflow-y-auto"
            onOpen={() => setOpen(false)}
          />
        </div>
      </PopoverPopup>
    </Popover>
  );
}

/**
 * Shown while no dock is on screen (the right panel is closed or the page has none): the tabs
 * with the latest activity and their badges. Tabs here take drops too.
 */
export function ThreadDockFloatingBar() {
  const gt = useGT();
  const visibleDockCount = useThreadDockStore((state) => state.visibleDockCount);
  const models = useThreadDockModel();

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- dock drops are handled once for the app
  useEffect(
    () =>
      installThreadDockDropListener(({ tabName, snoozed, other }) => {
        const count = snoozed + other;
        toastManager.add({
          type: "info",
          title:
            count === 1
              ? gt`Added to ${{ name: tabName }}`
              : gt`${{ count }} threads added to ${{ name: tabName }}`,
          description:
            other === 0
              ? count === 1
                ? gt`It's snoozed, so it shows in the tab when it wakes and needs you.`
                : gt`They're snoozed, so they show in the tab when they wake and need you.`
              : count === 1
                ? gt`It shows in the tab once it needs you or finishes.`
                : gt`They show in the tab once they need you or finish.`,
        });
      }),
    [gt],
  );

  if (visibleDockCount > 0 || models.length === 0) return null;
  const shown = models
    .toSorted(
      (a, b) =>
        Number(b.needsYouCount > 0) - Number(a.needsYouCount > 0) ||
        b.latestActivityMs - a.latestActivityMs,
    )
    .slice(0, MAX_TABS);

  return (
    <div
      role="toolbar"
      aria-label={gt`Thread dock`}
      data-thread-dock-floating=""
      className="fixed right-3 bottom-3 z-40 flex items-center gap-0.5 rounded-full border border-border bg-popover/95 p-0.5 text-popover-foreground shadow-lg/5 backdrop-blur-sm [-webkit-app-region:no-drag]"
    >
      {shown.map((model) => (
        <FloatingTab key={model.tab.id} model={model} />
      ))}
    </div>
  );
}
