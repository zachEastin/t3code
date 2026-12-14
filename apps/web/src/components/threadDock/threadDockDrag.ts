import type { ScopedThreadRef } from "@t3tools/contracts";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";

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

function applyDockDrop(target: string, refs: ReadonlyArray<ThreadContextDropRef>) {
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
  }
}

/** Drop events don't bubble; a capturing document listener still sees every one. */
export function installThreadDockDropListener(): () => void {
  const listener = (event: Event) => {
    const element = event.target;
    if (!(element instanceof HTMLElement)) return;
    const target = element.getAttribute(DOCK_TARGET_ATTRIBUTE);
    if (target === null) return;
    applyDockDrop(target, (event as CustomEvent<ReadonlyArray<ThreadContextDropRef>>).detail);
  };
  document.addEventListener(THREAD_CONTEXT_DROP_EVENT, listener, { capture: true });
  return () => document.removeEventListener(THREAD_CONTEXT_DROP_EVENT, listener, { capture: true });
}

/** Drag a dock row: onto the sidebar, another tab, or the composer as context. */
export function startDockThreadDrag(event: PointerEvent, thread: ScopedThreadRef, title: string) {
  if (!event.isPrimary || event.button !== 0 || event.pointerType === "touch") return;
  return new SidebarPointerSensor({
    event,
    active: scopedThreadKey(thread),
    options: {
      distance: 6,
      onAttach: () => {},
      onFinish: endThreadContextDrag,
      onDrop: (point) => dropThreadContext(point, [{ ...thread, title }]),
    },
    onStart: () => {},
    onMove: (point) => moveThreadContextDrag(point, { title, count: 1 }),
    onPending: () => {},
    onAbort: () => {},
    onCancel: () => {},
    onEnd: () => {},
  });
}
