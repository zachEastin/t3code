import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { asLaunchingThread } from "@t3tools/client-runtime/state/thread-inbox";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { type ComponentProps, type ReactNode, useEffect } from "react";
import { createPortal } from "react-dom";

import { useThreadShell } from "../../state/entities";
import { useThreadDockStore } from "../../threadDockStore";
import { SidebarThreadRow } from "../sidebar/SidebarThreadRow";
import { startDockThreadDrag, startDockThreadsDrag } from "./threadDockDrag";
import { useThreadDockModel } from "./threadDockModel";
import { threadDockKey } from "./threadDockRules";
import { ThreadDockWorkingSection } from "./ThreadDockWorking";

type RowProps = ComponentProps<typeof SidebarThreadRow>;

/**
 * A sidebar row living in the dock: same menu, hover card, rename and actions, without the
 * sidebar's sorting. Dragging it moves the thread between tabs or back to the sidebar.
 */
/** A group heading in the dock: dragging it moves every thread listed under it. */
export function DockedGroupHeading(props: {
  readonly members: ReadonlyArray<EnvironmentThreadShell>;
  readonly name: string;
  readonly children: ReactNode;
}) {
  return (
    <div
      data-thread-dock-group=""
      onPointerDown={(event) => {
        // The heading toggles on click; its menu button and the menu stay clickable.
        if ((event.target as HTMLElement).closest("[aria-haspopup],input,a,[role=menuitem]"))
          return;
        startDockThreadsDrag(
          event.nativeEvent,
          props.members.map((member) => ({
            ...scopeThreadRef(member.environmentId, member.id),
            title: member.title,
          })),
          props.name,
        );
      }}
    >
      {props.children}
    </div>
  );
}

export function DockedThreadRow(props: Omit<RowProps, "sortable">) {
  // Like the sidebar's sortable row: the list arranges quiet shells; the live one re-renders here.
  const liveThread = useThreadShell(scopeThreadRef(props.thread.environmentId, props.thread.id));
  const thread =
    liveThread === null
      ? props.thread
      : props.thread.runtime !== null
        ? asLaunchingThread(liveThread)
        : liveThread;
  const title = thread.title.trim() || "Thread";
  return (
    <div
      data-thread-dock-row=""
      data-thread-dock-key={threadDockKey(thread)}
      onPointerDown={(event) => {
        if (props.isRenaming) return;
        if ((event.target as HTMLElement).closest("button,input,a,[role=menuitem]")) return;
        startDockThreadDrag(
          event.nativeEvent,
          scopeThreadRef(thread.environmentId, thread.id),
          title,
        );
      }}
    >
      <SidebarThreadRow {...props} thread={thread} />
    </div>
  );
}

/**
 * Rendered by the sidebar, which owns the row handlers: portals the active dock tab's rows into
 * the dock. While no sidebar is mounted the dock falls back to its own compact rows.
 */
export function ThreadDockSidebarRows(props: {
  readonly renderRows: (
    threads: ReadonlyArray<EnvironmentThreadShell>,
    compact: boolean,
  ) => ReadonlyArray<ReactNode>;
  /** Rows as the sidebar's Working shelf shows them. */
  readonly renderWorkingRows: (
    threads: ReadonlyArray<EnvironmentThreadShell>,
    compact: boolean,
  ) => ReadonlyArray<ReactNode>;
}) {
  const element = useThreadDockStore((state) => state.dockListElement);
  const compact = useThreadDockStore((state) => state.compactRows);
  const activeTabId = useThreadDockStore((state) => state.activeTabId);
  const registerRowHost = useThreadDockStore((state) => state.registerRowHost);
  const models = useThreadDockModel();

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- tells the dock a sidebar can render its rows
  useEffect(() => registerRowHost(), [registerRowHost]);

  const active = models.find((model) => model.tab.id === activeTabId) ?? models[0];
  if (element === null || active === undefined) return null;
  return createPortal(
    <>
      {props.renderRows(
        active.threads.map((entry) => entry.thread),
        compact,
      )}
      <ThreadDockWorkingSection
        count={active.working.length}
        renderRows={(workingCompact) =>
          props.renderWorkingRows(
            active.working.map((entry) => entry.thread),
            workingCompact,
          )
        }
      />
    </>,
    element,
  );
}
