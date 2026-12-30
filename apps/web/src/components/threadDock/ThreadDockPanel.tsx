import {
  ChevronsDownUpIcon,
  ChevronsUpDownIcon,
  ListFilterIcon,
  PlusIcon,
  XIcon,
} from "lucide-react";
import { useGT } from "gt-react";
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type Ref,
} from "react";

import { cn } from "~/lib/utils";

import { useThreadDockStore } from "../../threadDockStore";
import { ThreadDockBadges, ThreadDockThreadList } from "./ThreadDockRows";
import { ThreadDockRulesDialog } from "./ThreadDockRulesDialog";
import { useProjects } from "../../state/entities";
import { ProjectFavicon } from "../ProjectFavicon";
import { isEmptyRule } from "./threadDockRules";
import { threadDockTargetProps } from "./threadDockDrag";
import { useThreadDockModel, type ThreadDockTabModel } from "./threadDockModel";
import { useDockRowMotion } from "./useDockRowMotion";

const DROP_HIGHLIGHT =
  "data-[thread-context-over]:bg-accent data-[thread-context-over]:ring-2 data-[thread-context-over]:ring-inset data-[thread-context-over]:ring-ring/60";

function DockTab(props: {
  readonly model: ThreadDockTabModel;
  readonly active: boolean;
  readonly editing: boolean;
  readonly onStartEdit: () => void;
  readonly onEndEdit: () => void;
  readonly onEditRules: () => void;
}) {
  const gt = useGT();
  const { tab } = props.model;
  const setActiveTab = useThreadDockStore((state) => state.setActiveTab);
  const renameTab = useThreadDockStore((state) => state.renameTab);
  const removeTab = useThreadDockStore((state) => state.removeTab);
  const [draft, setDraft] = useState(tab.name);
  const hasRules = (tab.rules ?? []).some((rule) => !isEmptyRule(rule));
  const projects = useProjects();
  const ruleProjectKeys = [
    ...new Set((tab.rules ?? []).flatMap((rule) => (rule.projectKey ? [rule.projectKey] : []))),
  ];
  const ruleProjects = ruleProjectKeys.flatMap((key) => {
    const project = projects.find(
      (candidate) => `${candidate.environmentId}:${candidate.id}` === key,
    );
    return project ? [project] : [];
  });
  const commit = () => {
    renameTab(tab.id, draft);
    props.onEndEdit();
  };

  return (
    <div
      {...threadDockTargetProps(`tab:${tab.id}`)}
      role="tab"
      aria-selected={props.active}
      className={cn(
        "group/dock-tab relative flex h-7 min-w-0 max-w-44 shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-2 text-xs transition-colors",
        props.active
          ? "bg-background text-foreground shadow-xs ring-1 ring-border"
          : "text-muted-foreground hover:bg-foreground/5 hover:text-foreground",
        DROP_HIGHLIGHT,
      )}
      onClick={() => setActiveTab(tab.id)}
      onDoubleClick={props.onStartEdit}
      onContextMenu={(event) => {
        event.preventDefault();
        props.onEditRules();
      }}
    >
      {props.editing ? (
        <input
          autoFocus
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onFocus={(event) => event.target.select()}
          onBlur={commit}
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => {
            if (event.key === "Enter") commit();
            if (event.key === "Escape") {
              setDraft(tab.name);
              props.onEndEdit();
            }
          }}
          className="h-5 w-24 min-w-0 rounded-sm bg-background px-1 text-xs text-foreground outline-none ring-1 ring-inset ring-ring"
        />
      ) : (
        <span className="min-w-0 truncate font-medium">{tab.name}</span>
      )}
      {ruleProjects.length > 0 ? (
        <span className="-order-1 flex shrink-0 -space-x-1">
          {ruleProjects.slice(0, 3).map((project) => (
            <ProjectFavicon
              key={`${project.environmentId}:${project.id}`}
              project={project}
              className="size-3.5"
            />
          ))}
        </span>
      ) : hasRules ? (
        <ListFilterIcon
          aria-label={gt`Auto-sorts threads`}
          className="size-3 shrink-0 text-muted-foreground"
        />
      ) : null}
      <ThreadDockBadges
        needsYouCount={props.model.needsYouCount}
        unreadCount={props.model.unreadCount}
      />
      {!props.editing ? (
        <button
          type="button"
          aria-label={gt`Auto-sort rules for ${{ name: tab.name }}`}
          className="-mr-0.5 hidden size-4 shrink-0 cursor-pointer items-center justify-center rounded-sm text-muted-foreground hover:bg-muted hover:text-foreground group-hover/dock-tab:inline-flex"
          onClick={(event) => {
            event.stopPropagation();
            props.onEditRules();
          }}
        >
          <ListFilterIcon className="size-3" />
        </button>
      ) : null}
      {!props.editing ? (
        <button
          type="button"
          aria-label={gt`Remove tab ${{ name: tab.name }}`}
          className="-mr-1 hidden size-4 shrink-0 cursor-pointer items-center justify-center rounded-sm text-muted-foreground hover:bg-muted hover:text-foreground group-hover/dock-tab:inline-flex"
          onClick={(event) => {
            event.stopPropagation();
            removeTab(tab.id);
          }}
        >
          <XIcon className="size-3" />
        </button>
      ) : null}
    </div>
  );
}

/**
 * The thread dock, docked to the bottom of the right panel. Its top edge resizes it.
 */
export function ThreadDockPanel(props: { readonly open: boolean }) {
  return <ThreadDockSurface variant="panel" open={props.open} />;
}

/**
 * The dock's tabs and rows: docked in the right panel, or a floating card while the panel is
 * closed. The docked one resizes from its top edge; a card beside the chat, from its left edge.
 */
export function ThreadDockSurface(props: {
  readonly variant: "panel" | "card";
  readonly open: boolean;
  readonly className?: string;
  readonly style?: CSSProperties;
  readonly cardRef?: Ref<HTMLDivElement>;
  /** The card sits beside the chat, anchored on its right, and its width can be dragged. */
  readonly widthResizable?: boolean;
}) {
  const card = props.variant === "card";
  const gt = useGT();
  const models = useThreadDockModel();
  const activeTabId = useThreadDockStore((state) => state.activeTabId);
  const createTab = useThreadDockStore((state) => state.createTab);
  const panelFraction = useThreadDockStore((state) => state.panelFraction);
  const setPanelFraction = useThreadDockStore((state) => state.setPanelFraction);
  const setCardWidth = useThreadDockStore((state) => state.setCardWidth);
  const registerVisibleDock = useThreadDockStore((state) => state.registerVisibleDock);
  const compactRows = useThreadDockStore((state) => state.compactRows);
  const setCompactRows = useThreadDockStore((state) => state.setCompactRows);
  const rowHostCount = useThreadDockStore((state) => state.rowHostCount);
  const claimDockListElement = useThreadDockStore((state) => state.claimDockListElement);
  const [editingTabId, setEditingTabId] = useState<string | null>(null);
  const [rulesTabId, setRulesTabId] = useState<string | null>(null);
  const rulesTab = models.find((model) => model.tab.id === rulesTabId)?.tab ?? null;
  const rootRef = useRef<HTMLDivElement>(null);
  const [rowScroller, setRowScroller] = useState<HTMLDivElement | null>(null);
  useDockRowMotion(rowScroller);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- an open dock hides the floating bar
  useEffect(
    () => (props.open && !card ? registerVisibleDock() : undefined),
    [props.open, card, registerVisibleDock],
  );

  const active = models.find((model) => model.tab.id === activeTabId) ?? models[0] ?? null;

  const startResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    const root = rootRef.current;
    const container = root?.parentElement;
    if (!root || !container || event.button !== 0) return;
    event.preventDefault();
    const bounds = container.getBoundingClientRect();
    const move = (moveEvent: PointerEvent) =>
      setPanelFraction((bounds.bottom - moveEvent.clientY) / bounds.height);
    const up = () => {
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", up);
      document.body.style.removeProperty("cursor");
    };
    document.body.style.cursor = "row-resize";
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", up);
  };

  const startWidthResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    const root = event.currentTarget.parentElement;
    if (!root || event.button !== 0) return;
    event.preventDefault();
    const right = root.getBoundingClientRect().right;
    const move = (moveEvent: PointerEvent) => setCardWidth(right - moveEvent.clientX);
    const up = () => {
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", up);
      document.body.style.removeProperty("cursor");
    };
    document.body.style.cursor = "col-resize";
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", up);
  };

  return (
    <div
      ref={card ? props.cardRef : rootRef}
      data-thread-dock={props.variant}
      // The sidebar's surface, so the dock reads as the sidebar's overflow, not part of the panel above.
      className={cn(
        "@container/dock relative flex flex-col bg-sidebar surface-grain text-sidebar-foreground",
        card
          ? "min-h-0 overflow-hidden rounded-xl border border-border shadow-lg/10 [-webkit-app-region:no-drag]"
          : "min-h-36 shrink-0 border-t border-border",
        props.className,
      )}
      style={card ? props.style : { height: `${panelFraction * 100}%` }}
    >
      {card && props.widthResizable ? (
        <div
          aria-hidden
          data-thread-dock-width-handle
          className="group/dock-width absolute inset-y-0 left-0 z-10 flex w-2.5 cursor-col-resize items-center justify-center"
          onPointerDown={startWidthResize}
          onDoubleClick={() => setCardWidth(null)}
        >
          <span className="h-10 w-1 rounded-full bg-transparent transition-colors group-hover/dock-width:bg-muted-foreground/60" />
        </div>
      ) : null}
      {card ? null : (
        <div
          aria-hidden
          className="group/dock-resize absolute inset-x-0 -top-1.5 z-10 flex h-3 cursor-row-resize items-center justify-center"
          onPointerDown={startResize}
          onDoubleClick={() => setPanelFraction(0.34)}
        >
          <span className="h-1 w-10 rounded-full bg-border transition-colors group-hover/dock-resize:bg-muted-foreground/60" />
        </div>
      )}
      <div
        role="tablist"
        aria-label={gt`Thread dock`}
        className="flex h-9 shrink-0 items-center gap-1 overflow-x-auto px-2 [scrollbar-width:none]"
      >
        {models.map((model) => (
          <DockTab
            key={model.tab.id}
            model={model}
            active={model.tab.id === active?.tab.id}
            editing={editingTabId === model.tab.id}
            onStartEdit={() => setEditingTabId(model.tab.id)}
            onEditRules={() => setRulesTabId(model.tab.id)}
            onEndEdit={() => setEditingTabId(null)}
          />
        ))}
        <button
          type="button"
          aria-label={gt`New tab`}
          className="inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
          onClick={() => setEditingTabId(createTab(gt`New tab`))}
        >
          <PlusIcon className="size-3.5" />
        </button>
        <span className="flex-1" />
        {models.length > 0 ? (
          <button
            type="button"
            aria-label={compactRows ? gt`Show full thread rows` : gt`Show compact thread rows`}
            aria-pressed={compactRows}
            className="inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
            onClick={() => setCompactRows(!compactRows)}
          >
            {compactRows ? (
              <ChevronsUpDownIcon className="size-3.5" />
            ) : (
              <ChevronsDownUpIcon className="size-3.5" />
            )}
          </button>
        ) : null}
      </div>
      {active ? (
        <div
          {...threadDockTargetProps(`tab:${active.tab.id}`)}
          ref={setRowScroller}
          className={cn(
            "min-h-0 overflow-y-auto px-1.5 pb-1.5",
            card ? "flex-auto" : "flex-1",
            DROP_HIGHLIGHT,
          )}
        >
          {props.open &&
          rowHostCount > 0 &&
          (active.threads.length > 0 || active.working.length > 0) ? (
            // The sidebar renders its own rows here, with their menus and hover cards.
            <div
              ref={(element) => (element ? claimDockListElement(element) : undefined)}
              className="flex min-h-full flex-col gap-px"
            />
          ) : (
            <ThreadDockThreadList model={active} />
          )}
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 px-4 text-center text-xs text-muted-foreground/70">
          <span>{gt`Make a tab, then drag threads from the sidebar onto it.`}</span>
          <button
            type="button"
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border px-2.5 py-1 font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            onClick={() => setEditingTabId(createTab(gt`New tab`))}
          >
            <PlusIcon className="size-3" />
            {gt`New tab`}
          </button>
        </div>
      )}
      {rulesTab ? (
        <ThreadDockRulesDialog
          key={rulesTab.id}
          tab={rulesTab}
          onClose={() => setRulesTabId(null)}
        />
      ) : null}
    </div>
  );
}
