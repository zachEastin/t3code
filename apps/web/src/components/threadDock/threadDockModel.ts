import { useSyncExternalStore } from "react";
import { effectiveSnoozed } from "@t3tools/client-runtime/state/thread-settled";
import { resolveThreadActivityTimestamp } from "@t3tools/client-runtime/state/thread-sort";
import {
  hasUnseenCompletion,
  resolveThreadListRowStatus,
  type ThreadListStatus,
} from "@t3tools/client-runtime/state/thread-status";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";

import { useNowMinute } from "../../hooks/useNowMinute";
import { sidebarInboxReturns } from "../../sidebarInboxReturns";
import { useQuietThreadShells } from "../../state/entities";
import { useThreadDockStore, type ThreadDockTab } from "../../threadDockStore";
import { useUiStateStore } from "../../uiStateStore";
import { resolveThreadLastVisitedAt } from "../Sidebar.logic";
import { resolveDockAssignments, threadDockKey } from "./threadDockRules";

export interface ThreadDockThread {
  readonly key: string;
  readonly thread: EnvironmentThreadShell;
  readonly status: ThreadListStatus;
  /** Approval, input or a guest request: the thread is waiting on the user. */
  readonly needsYou: boolean;
  /** Finished since the user last opened it. */
  readonly unread: boolean;
  readonly activityAt: string;
  readonly activityMs: number;
}

export interface ThreadDockTabModel {
  readonly tab: ThreadDockTab;
  readonly threads: ReadonlyArray<ThreadDockThread>;
  /** The tab's threads that are working, newest activity first. They also list in the sidebar. */
  readonly working: ReadonlyArray<ThreadDockThread>;
  readonly needsYouCount: number;
  readonly unreadCount: number;
  /** Latest activity among the tab's listed threads; 0 when it lists none. */
  readonly latestActivityMs: number;
}

function rank(thread: ThreadDockThread): number {
  if (thread.needsYou) return 0;
  if (thread.unread) return 1;
  return 2;
}

/**
 * The threads each dock tab lists. A docked thread lists in its tab when it is not snoozed or
 * settled; the sidebar lists it in those shelves otherwise (see Sidebar.tsx). A working thread
 * lists in the tab's Working area and in the sidebar's Working shelf.
 */
export function useThreadDockModel(): ReadonlyArray<ThreadDockTabModel> {
  const tabs = useThreadDockStore((state) => state.tabs);
  const manualTabIdByThreadKey = useThreadDockStore((state) => state.tabIdByThreadKey);
  const sidebarThreadKeys = useThreadDockStore((state) => state.sidebarThreadKeys);
  const threads = useQuietThreadShells();
  const tabIdByThreadKey = resolveDockAssignments({
    threads,
    tabs,
    tabIdByThreadKey: manualTabIdByThreadKey,
    sidebarThreadKeys,
  });
  const lastVisitedById = useUiStateStore((state) => state.threadLastVisitedAtById);
  const nowMinute = useNowMinute();
  // The Working shelf's exit grace ends on a timer; re-read when it does.
  useSyncExternalStore(sidebarInboxReturns.subscribe, sidebarInboxReturns.getSnapshot);

  const now = nowMinute;
  const byTab = new Map<string, ThreadDockThread[]>();
  const workingByTab = new Map<string, ThreadDockThread[]>();
  for (const thread of threads) {
    const key = threadDockKey(thread);
    const tabId = tabIdByThreadKey[key];
    if (tabId === undefined) continue;
    if (thread.archivedAt != null || thread.deletedAt != null) continue;
    if (effectiveSnoozed(thread, { now })) continue;
    if (thread.settledOverride === "settled") continue;
    const lastVisitedAt = resolveThreadLastVisitedAt(thread.lastVisitedAt, lastVisitedById[key]);
    const status = resolveThreadListRowStatus({ ...thread, lastVisitedAt });
    const activity = resolveThreadActivityTimestamp(thread) ?? thread.updatedAt ?? thread.createdAt;
    const entry: ThreadDockThread = {
      key,
      thread,
      status,
      needsYou: status === "approval" || status === "input" || status === "request",
      unread: hasUnseenCompletion({ ...thread, lastVisitedAt }),
      activityAt: activity,
      activityMs: Date.parse(activity) || 0,
    };
    const lists = sidebarInboxReturns.isWorking(thread) ? workingByTab : byTab;
    const list = lists.get(tabId);
    if (list) list.push(entry);
    else lists.set(tabId, [entry]);
  }

  return tabs.map((tab) => {
    const listed = (byTab.get(tab.id) ?? []).toSorted(
      (a, b) => rank(a) - rank(b) || b.activityMs - a.activityMs,
    );
    let needsYouCount = 0;
    let unreadCount = 0;
    let latestActivityMs = 0;
    for (const entry of listed) {
      if (entry.needsYou) needsYouCount++;
      else if (entry.unread) unreadCount++;
      latestActivityMs = Math.max(latestActivityMs, entry.activityMs);
    }
    const working = (workingByTab.get(tab.id) ?? []).toSorted(
      (a, b) => b.activityMs - a.activityMs,
    );
    return { tab, threads: listed, working, needsYouCount, unreadCount, latestActivityMs };
  });
}
