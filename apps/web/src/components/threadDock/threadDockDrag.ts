import type { ScopedThreadRef } from "@t3tools/contracts";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";

import { effectiveSnoozed } from "@t3tools/client-runtime/state/thread-settled";

import { sidebarInboxReturns } from "../../sidebarInboxReturns";
import { readThreadShell } from "../../state/entities";
import { useThreadDockStore } from "../../threadDockStore";
import { SidebarPointerSensor } from "../Sidebar.pointer";
import {
  THREAD_CONTEXT_DROP_EVENT,
  dropThreadContext,
  endThreadContextDrag,
  moveThreadContextDrag,
  threadContextDropTargetProps,
} from "../chat/threadContextDrag";
import type { ThreadContextDropRef } from "../chat/threadContextDrop.logic";

/**
 * Dock drops ride on the thread context drag the sidebar and palette already use: a thread
 * dragged out of the sidebar, the palette or a dock row is dropped on whatever element under the
 * pointer carries `data-thread-context-drop`. Dock targets add `data-thread-dock-target`, either
 * `main` (the sidebar: undock) or `tab:<id>` (dock into that tab).
 */
const DOCK_TARGET_ATTRIBUTE = "data-thread-dock-target";

export type ThreadDockTarget = "main" | `tab:${string}`;

export function threadDockTargetProps(target: ThreadDockTarget) {
  return { ...threadContextDropTargetProps(), [DOCK_TARGET_ATTRIBUTE]: target } as const;
}

/** Threads dropped into a tab that list elsewhere until they need you: snoozed, settled, working. */
export interface ThreadDockHiddenDrop {
  readonly tabName: string;
  readonly snoozed: number;
  readonly other: number;
}

function hiddenDrop(tabId: string, refs: ReadonlyArray<ThreadContextDropRef>) {
  const now = new Date().toISOString();
  let snoozed = 0;
  let other = 0;
  for (const ref of refs) {
    const thread = readThreadShell(ref);
    if (!thread) continue;
    if (effectiveSnoozed(thread, { now })) snoozed++;
    else if (thread.settledOverride === "settled" || sidebarInboxReturns.isWorking(thread)) other++;
  }
  const tab = useThreadDockStore.getState().tabs.find((candidate) => candidate.id === tabId);
  return tab && snoozed + other > 0 ? { tabName: tab.name, snoozed, other } : null;
}

function applyDockDrop(
  target: string,
  refs: ReadonlyArray<ThreadContextDropRef>,
  onHiddenDrop: (drop: ThreadDockHiddenDrop) => void,
) {
  const keys = refs.map((ref) => scopedThreadKey(ref));
  const store = useThreadDockStore.getState();
  if (target === "main") {
    store.unassignThreads(keys);
    return;
  }
  if (target.startsWith("tab:")) {
    const tabId = target.slice("tab:".length);
    store.assignThreads(keys, tabId);
    store.setActiveTab(tabId);
    const hidden = hiddenDrop(tabId, refs);
    if (hidden) onHiddenDrop(hidden);
  }
}

/** Drop events don't bubble; a capturing document listener still sees every one. */
export function installThreadDockDropListener(
  onHiddenDrop: (drop: ThreadDockHiddenDrop) => void,
): () => void {
  const listener = (event: Event) => {
    const element = event.target;
    if (!(element instanceof HTMLElement)) return;
    const target = element.getAttribute(DOCK_TARGET_ATTRIBUTE);
    if (target === null) return;
    applyDockDrop(
      target,
      (event as CustomEvent<ReadonlyArray<ThreadContextDropRef>>).detail,
      onHiddenDrop,
    );
  };
  document.addEventListener(THREAD_CONTEXT_DROP_EVENT, listener, { capture: true });
  return () => document.removeEventListener(THREAD_CONTEXT_DROP_EVENT, listener, { capture: true });
}

/** Drag a dock row: onto the sidebar, another tab, or the composer as context. */
export function startDockThreadDrag(event: PointerEvent, thread: ScopedThreadRef, title: string) {
  return startDockThreadsDrag(event, [{ ...thread, title }], title);
}

/** Drag several dock threads at once, such as a group under its heading. */
export function startDockThreadsDrag(
  event: PointerEvent,
  threads: ReadonlyArray<ThreadContextDropRef>,
  title: string,
) {
  const first = threads[0];
  if (!first || !event.isPrimary || event.button !== 0 || event.pointerType === "touch") return;
  return new SidebarPointerSensor({
    event,
    active: scopedThreadKey(first),
    options: {
      distance: 6,
      onAttach: () => {},
      onFinish: endThreadContextDrag,
      onDrop: (point) => dropThreadContext(point, threads),
    },
    onStart: () => {},
    onMove: (point) => moveThreadContextDrag(point, { title, count: threads.length }),
    onPending: () => {},
    onAbort: () => {},
    onCancel: () => {},
    onEnd: () => {},
  });
}
