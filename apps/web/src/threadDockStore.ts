import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { resolveStorage } from "./lib/storage";

/**
 * Thread dock tabs in the bottom of the right panel. A thread assigned to a tab lists there
 * instead of the sidebar's Pinned/Active while idle. While working it lists in both the tab's
 * Working area and the sidebar's Working shelf; snoozed and settled threads stay in the sidebar's
 * shelves. Per device, keyed by scoped thread key.
 */
export interface ThreadDockTab {
  readonly id: string;
  readonly name: string;
  /** Auto-sort: threads matching any rule land in this tab unless placed by hand. */
  readonly rules?: ReadonlyArray<ThreadDockRule>;
}

/** Every set field must match; an empty rule matches nothing. */
export interface ThreadDockRule {
  readonly id: string;
  /** `${environmentId}:${projectId}` */
  readonly projectKey: string | null;
  readonly groupId: string | null;
  /** Kept so the rule still reads well after the group goes away. */
  readonly groupName: string | null;
  /** Case-insensitive regular expression tested against the thread title. */
  readonly titlePattern: string;
}

/** The dock card's width beside the chat, in px: narrowest, default and widest. */
export const THREAD_DOCK_CARD_MIN_WIDTH = 240;
export const THREAD_DOCK_CARD_DEFAULT_WIDTH = 320;
const THREAD_DOCK_CARD_MAX_WIDTH = 720;

interface ThreadDockState {
  readonly tabs: ReadonlyArray<ThreadDockTab>;
  readonly activeTabId: string | null;
  /** Threads placed in a tab by hand. They win over rules. */
  readonly tabIdByThreadKey: Readonly<Record<string, string>>;
  /** Threads moved back to the sidebar by hand, so rules leave them there. */
  readonly sidebarThreadKeys: Readonly<Record<string, true>>;
  /** Height of the dock in the right panel, as a fraction of the panel. */
  readonly panelFraction: number;
  /** Thread groups collapsed in the dock, by group id. */
  readonly collapsedGroupIds: Readonly<Record<string, true>>;
  /** One-line rows for quick review instead of full sidebar cards. */
  readonly compactRows: boolean;
  /** The tab's Working area is open. */
  readonly workingExpanded: boolean;
  /** One-line rows in the tab's Working area. */
  readonly workingCompact: boolean;
  /** Mounted, open docks. The floating bar shows when none is visible. Not persisted. */
  readonly visibleDockCount: number;
  /** Where the sidebar portals the active tab's rows. Not persisted. */
  readonly dockListElement: HTMLElement | null;
  /** Mounted sidebars able to render dock rows. Not persisted. */
  readonly rowHostCount: number;
  /**
   * The width the user dragged the dock card to on the chat canvas, in px. Null until then: the
   * card matches an open details card, or takes the default width.
   */
  readonly cardWidth: number | null;
  /** The dock card's measured height on the chat canvas, for the layout around it. Not persisted. */
  readonly cardHeight: number;
  /** Mounted dock cards on a chat canvas. The fixed card shows when none is. Not persisted. */
  readonly canvasCardCount: number;
  createTab: (name: string) => string;
  renameTab: (id: string, name: string) => void;
  removeTab: (id: string) => void;
  setActiveTab: (id: string) => void;
  assignThreads: (threadKeys: ReadonlyArray<string>, tabId: string) => void;
  unassignThreads: (threadKeys: ReadonlyArray<string>) => void;
  setTabRules: (tabId: string, rules: ReadonlyArray<ThreadDockRule>) => void;
  /** Lets rules sort these threads again. */
  releaseSidebarThreads: (threadKeys: ReadonlyArray<string>) => void;
  setPanelFraction: (fraction: number) => void;
  registerVisibleDock: () => () => void;
  setCompactRows: (compact: boolean) => void;
  setWorkingExpanded: (expanded: boolean) => void;
  setWorkingCompact: (compact: boolean) => void;
  toggleGroupCollapsed: (groupId: string) => void;
  /**
   * Makes `element` where the sidebar portals the dock's rows, until the returned release runs.
   * A surface mounting while another unmounts (a route change) keeps the target it set.
   */
  claimDockListElement: (element: HTMLElement) => () => void;
  registerRowHost: () => () => void;
  setCardHeight: (height: number) => void;
  setCardWidth: (width: number | null) => void;
  registerCanvasCard: () => () => void;
}

export const THREAD_DOCK_MIN_FRACTION = 0.18;
export const THREAD_DOCK_MAX_FRACTION = 0.75;
const DEFAULT_FRACTION = 0.34;

function newTabId(): string {
  return `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function clampFraction(fraction: number): number {
  if (!Number.isFinite(fraction)) return DEFAULT_FRACTION;
  return Math.min(THREAD_DOCK_MAX_FRACTION, Math.max(THREAD_DOCK_MIN_FRACTION, fraction));
}

export const useThreadDockStore = create<ThreadDockState>()(
  persist(
    (set) => ({
      tabs: [],
      activeTabId: null,
      tabIdByThreadKey: {},
      sidebarThreadKeys: {},
      panelFraction: DEFAULT_FRACTION,
      compactRows: false,
      workingExpanded: true,
      workingCompact: true,
      collapsedGroupIds: {},
      visibleDockCount: 0,
      dockListElement: null,
      rowHostCount: 0,
      cardHeight: 0,
      cardWidth: null,
      canvasCardCount: 0,
      createTab: (name) => {
        const id = newTabId();
        set((state) => ({
          tabs: [...state.tabs, { id, name: name.trim() || "Tab" }],
          activeTabId: id,
        }));
        return id;
      },
      renameTab: (id, name) =>
        set((state) => ({
          tabs: state.tabs.map((tab) =>
            tab.id === id ? { ...tab, name: name.trim() || tab.name } : tab,
          ),
        })),
      removeTab: (id) =>
        set((state) => {
          const index = state.tabs.findIndex((tab) => tab.id === id);
          if (index === -1) return state;
          const tabs = state.tabs.filter((tab) => tab.id !== id);
          // Threads in a removed tab go back to the sidebar.
          const tabIdByThreadKey = Object.fromEntries(
            Object.entries(state.tabIdByThreadKey).filter(([, tabId]) => tabId !== id),
          );
          const activeTabId =
            state.activeTabId === id
              ? (tabs[Math.min(index, tabs.length - 1)]?.id ?? null)
              : state.activeTabId;
          return { tabs, tabIdByThreadKey, activeTabId };
        }),
      setActiveTab: (id) => set({ activeTabId: id }),
      assignThreads: (threadKeys, tabId) =>
        set((state) => {
          if (!state.tabs.some((tab) => tab.id === tabId) || threadKeys.length === 0) return state;
          const tabIdByThreadKey = { ...state.tabIdByThreadKey };
          const sidebarThreadKeys = { ...state.sidebarThreadKeys };
          for (const key of threadKeys) {
            tabIdByThreadKey[key] = tabId;
            delete sidebarThreadKeys[key];
          }
          return { tabIdByThreadKey, sidebarThreadKeys };
        }),
      unassignThreads: (threadKeys) =>
        set((state) => {
          if (threadKeys.length === 0) return state;
          const tabIdByThreadKey = { ...state.tabIdByThreadKey };
          const sidebarThreadKeys = { ...state.sidebarThreadKeys };
          for (const key of threadKeys) {
            delete tabIdByThreadKey[key];
            sidebarThreadKeys[key] = true;
          }
          return { tabIdByThreadKey, sidebarThreadKeys };
        }),
      setTabRules: (tabId, rules) =>
        set((state) => ({
          tabs: state.tabs.map((tab) => (tab.id === tabId ? { ...tab, rules } : tab)),
        })),
      releaseSidebarThreads: (threadKeys) =>
        set((state) => {
          if (!threadKeys.some((key) => key in state.sidebarThreadKeys)) return state;
          const sidebarThreadKeys = { ...state.sidebarThreadKeys };
          for (const key of threadKeys) delete sidebarThreadKeys[key];
          return { sidebarThreadKeys };
        }),
      setPanelFraction: (fraction) => set({ panelFraction: clampFraction(fraction) }),
      setCompactRows: (compactRows) => set({ compactRows }),
      setWorkingExpanded: (workingExpanded) => set({ workingExpanded }),
      setWorkingCompact: (workingCompact) => set({ workingCompact }),
      toggleGroupCollapsed: (groupId) =>
        set((state) => {
          const collapsedGroupIds = { ...state.collapsedGroupIds };
          if (collapsedGroupIds[groupId]) delete collapsedGroupIds[groupId];
          else collapsedGroupIds[groupId] = true;
          return { collapsedGroupIds };
        }),
      claimDockListElement: (dockListElement) => {
        set({ dockListElement });
        return () =>
          set((state) =>
            state.dockListElement === dockListElement ? { dockListElement: null } : state,
          );
      },
      registerRowHost: () => {
        set((state) => ({ rowHostCount: state.rowHostCount + 1 }));
        return () => set((state) => ({ rowHostCount: Math.max(0, state.rowHostCount - 1) }));
      },
      setCardWidth: (width) =>
        set({
          cardWidth:
            width === null
              ? null
              : Math.round(
                  Math.min(THREAD_DOCK_CARD_MAX_WIDTH, Math.max(THREAD_DOCK_CARD_MIN_WIDTH, width)),
                ),
        }),
      setCardHeight: (cardHeight) =>
        set((state) => (state.cardHeight === cardHeight ? state : { cardHeight })),
      registerCanvasCard: () => {
        set((state) => ({ canvasCardCount: state.canvasCardCount + 1 }));
        return () => set((state) => ({ canvasCardCount: Math.max(0, state.canvasCardCount - 1) }));
      },
      registerVisibleDock: () => {
        set((state) => ({ visibleDockCount: state.visibleDockCount + 1 }));
        return () =>
          set((state) => ({ visibleDockCount: Math.max(0, state.visibleDockCount - 1) }));
      },
    }),
    {
      name: "t3code:thread-dock:v1",
      version: 1,
      storage: createJSONStorage(() =>
        resolveStorage(typeof window !== "undefined" ? window.localStorage : undefined),
      ),
      partialize: (state) => ({
        tabs: state.tabs,
        activeTabId: state.activeTabId,
        tabIdByThreadKey: state.tabIdByThreadKey,
        sidebarThreadKeys: state.sidebarThreadKeys,
        panelFraction: state.panelFraction,
        cardWidth: state.cardWidth,
        compactRows: state.compactRows,
        workingExpanded: state.workingExpanded,
        workingCompact: state.workingCompact,
        collapsedGroupIds: state.collapsedGroupIds,
      }),
    },
  ),
);

export function newThreadDockRuleId(): string {
  return `rule-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * The dock card's height while it shows on a chat canvas: the right panel, which holds the dock,
 * is closed and there is a tab. Null when there is no card.
 */
export function selectThreadDockCardHeight(
  state: Pick<ThreadDockState, "tabs" | "cardHeight">,
  rightPanelOpen: boolean,
): number | null {
  return rightPanelOpen || state.tabs.length === 0 ? null : state.cardHeight;
}
