import { scopeThreadRef, scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import {
  moveSidebarRowToken,
  type SidebarRowLayout,
} from "@t3tools/client-runtime/thread-row-layout";

import { useQuietThreadShells } from "../../state/entities";
import { useThreadDockStore, type ThreadDockRule, type ThreadDockTab } from "../../threadDockStore";

type RuleThread = Pick<
  EnvironmentThreadShell,
  "environmentId" | "id" | "projectId" | "title" | "group"
>;

const patternCache = new Map<string, RegExp | null>();

/** The rule's title pattern as a case-insensitive RegExp; null when it does not compile. */
export function compileTitlePattern(pattern: string): RegExp | null {
  let compiled = patternCache.get(pattern);
  if (compiled === undefined) {
    try {
      compiled = new RegExp(pattern, "i");
    } catch {
      compiled = null;
    }
    patternCache.set(pattern, compiled);
  }
  return compiled;
}

export function isEmptyRule(rule: ThreadDockRule): boolean {
  return rule.projectKey === null && rule.groupId === null && rule.titlePattern.trim() === "";
}

export function threadMatchesRule(thread: RuleThread, rule: ThreadDockRule): boolean {
  if (isEmptyRule(rule)) return false;
  if (rule.projectKey !== null && rule.projectKey !== `${thread.environmentId}:${thread.projectId}`)
    return false;
  if (rule.groupId !== null && thread.group?.id !== rule.groupId) return false;
  const pattern = rule.titlePattern.trim();
  if (pattern !== "") {
    const regex = compileTitlePattern(pattern);
    if (!regex || !regex.test(thread.title)) return false;
  }
  return true;
}

export function threadMatchesTab(thread: RuleThread, tab: ThreadDockTab): boolean {
  return (tab.rules ?? []).some((rule) => threadMatchesRule(thread, rule));
}

export function threadDockKey(thread: Pick<EnvironmentThreadShell, "environmentId" | "id">) {
  return scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id));
}

/**
 * The tab each docked thread belongs to: placed by hand first, else the first tab whose rules
 * match, unless the thread was moved back to the sidebar by hand.
 */
export function resolveDockAssignments(input: {
  readonly threads: ReadonlyArray<RuleThread>;
  readonly tabs: ReadonlyArray<ThreadDockTab>;
  readonly tabIdByThreadKey: Readonly<Record<string, string>>;
  readonly sidebarThreadKeys: Readonly<Record<string, true>>;
}): Readonly<Record<string, string>> {
  const tabIds = new Set(input.tabs.map((tab) => tab.id));
  const ruled = input.tabs.filter((tab) => (tab.rules ?? []).some((rule) => !isEmptyRule(rule)));
  const result: Record<string, string> = {};
  for (const thread of input.threads) {
    const key = threadDockKey(thread);
    const manual = input.tabIdByThreadKey[key];
    if (manual !== undefined && tabIds.has(manual)) {
      result[key] = manual;
      continue;
    }
    if (ruled.length === 0 || input.sidebarThreadKeys[key]) continue;
    const tab = ruled.find((candidate) => threadMatchesTab(thread, candidate));
    if (tab) result[key] = tab.id;
  }
  return result;
}

/** Thread key to tab id for every docked thread, by hand or by rule. */
export function useDockedThreadKeys(): Readonly<Record<string, string>> {
  const threads = useQuietThreadShells();
  const tabs = useThreadDockStore((state) => state.tabs);
  const tabIdByThreadKey = useThreadDockStore((state) => state.tabIdByThreadKey);
  const sidebarThreadKeys = useThreadDockStore((state) => state.sidebarThreadKeys);
  return resolveDockAssignments({ threads, tabs, tabIdByThreadKey, sidebarThreadKeys });
}

/** The sidebar's row layout with the project icon and name shown, for docked rows. */
export function withDockProjectItems(layout: SidebarRowLayout): SidebarRowLayout {
  let next = layout;
  for (const [index, id] of (["projectIcon", "projectName"] as const).entries()) {
    const hidden = next.hidden.find((token) => token.id === id);
    if (hidden) next = moveSidebarRowToken(next, hidden.key, "top", index);
  }
  return next;
}
