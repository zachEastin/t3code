import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { resolveStorage } from "./lib/storage";

/**
 * Thread dock tabs in the bottom of the right panel. A thread assigned to a tab lists there
 * instead of the sidebar's Pinned/Active while idle; working, snoozed and settled threads stay in
 * the sidebar's shelves. Per device, keyed by scoped thread key.
 */
export interface ThreadDockTab {
  readonly id: string;
  readonly name: string;
}

interface ThreadDockState {
  readonly tabs: ReadonlyArray<ThreadDockTab>;
  readonly activeTabId: string | null;
  readonly tabIdByThreadKey: Readonly<Record<string, string>>;
  /** Height of the dock in the right panel, as a fraction of the panel. */
  readonly panelFraction: number;
  /** One-line rows for quick review instead of full sidebar cards. */
  readonly compactRows: boolean;
  /** Mounted, open docks. The floating bar shows when none is visible. Not persisted. */
  readonly visibleDockCount: number;
  /** Where the sidebar portals the active tab's rows. Not persisted. */
  readonly dockListElement: HTMLElement | null;
  /** Mounted sidebars able to render dock rows. Not persisted. */
  readonly rowHostCount: number;
  createTab: (name: string) => string;
  renameTab: (id: string, name: string) => void;
  removeTab: (id: string) => void;
  setActiveTab: (id: string) => void;
  assignThreads: (threadKeys: ReadonlyArray<string>, tabId: string) => void;
  unassignThreads: (threadKeys: ReadonlyArray<string>) => void;
  setPanelFraction: (fraction: number) => void;
  registerVisibleDock: () => () => void;
  setCompactRows: (compact: boolean) => void;
  setDockListElement: (element: HTMLElement | null) => void;
  registerRowHost: () => () => void;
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
      panelFraction: DEFAULT_FRACTION,
      compactRows: false,
      visibleDockCount: 0,
      dockListElement: null,
      rowHostCount: 0,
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
          for (const key of threadKeys) tabIdByThreadKey[key] = tabId;
          return { tabIdByThreadKey };
        }),
      unassignThreads: (threadKeys) =>
        set((state) => {
          if (!threadKeys.some((key) => key in state.tabIdByThreadKey)) return state;
          const tabIdByThreadKey = { ...state.tabIdByThreadKey };
          for (const key of threadKeys) delete tabIdByThreadKey[key];
          return { tabIdByThreadKey };
        }),
      setPanelFraction: (fraction) => set({ panelFraction: clampFraction(fraction) }),
      setCompactRows: (compactRows) => set({ compactRows }),
      setDockListElement: (dockListElement) => set({ dockListElement }),
      registerRowHost: () => {
        set((state) => ({ rowHostCount: state.rowHostCount + 1 }));
        return () => set((state) => ({ rowHostCount: Math.max(0, state.rowHostCount - 1) }));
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
        panelFraction: state.panelFraction,
        compactRows: state.compactRows,
      }),
    },
  ),
);

/** Threads assigned to any tab, for the sidebar to leave out of Pinned/Active. */
export function useDockedThreadKeys(): Readonly<Record<string, string>> {
  return useThreadDockStore((state) => state.tabIdByThreadKey);
}
