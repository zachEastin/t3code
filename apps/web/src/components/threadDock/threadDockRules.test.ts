import { describe, expect, it } from "vite-plus/test";

import type { ThreadDockRule, ThreadDockTab } from "../../threadDockStore";
import { resolveDockAssignments, threadDockKey } from "./threadDockRules";

const rule = (patch: Partial<ThreadDockRule>): ThreadDockRule => ({
  id: "r",
  projectKey: null,
  groupId: null,
  groupName: null,
  titlePattern: "",
  ...patch,
});

const thread = (id: string, title: string, projectId = "p1", groupId?: string) =>
  ({
    environmentId: "env",
    id,
    projectId,
    title,
    group: groupId ? { id: groupId, name: groupId } : null,
  }) as never;

describe("resolveDockAssignments", () => {
  const tabs: ThreadDockTab[] = [
    { id: "bugs", name: "Bugs", rules: [rule({ titlePattern: "^fix|bug" })] },
    { id: "p2", name: "P2", rules: [rule({ projectKey: "env:p2" })] },
    { id: "g", name: "G", rules: [rule({ groupId: "g1", titlePattern: "deploy" })] },
    { id: "plain", name: "Plain" },
  ];
  const threads = [
    thread("a", "Fix the login"),
    thread("b", "New feature", "p2"),
    thread("c", "Deploy app", "p1", "g1"),
    thread("d", "Deploy app", "p1"),
    thread("e", "fix in p2", "p2"),
  ];

  it("sorts by rule, first tab wins, manual placement and sidebar moves win", () => {
    const result = resolveDockAssignments({
      threads,
      tabs,
      tabIdByThreadKey: { [threadDockKey(threads[3] as never)]: "plain" },
      sidebarThreadKeys: { [threadDockKey(threads[1] as never)]: true },
    });
    expect(result).toEqual({
      [threadDockKey(threads[0] as never)]: "bugs",
      [threadDockKey(threads[2] as never)]: "g",
      [threadDockKey(threads[3] as never)]: "plain",
      [threadDockKey(threads[4] as never)]: "bugs",
    });
  });

  it("ignores invalid patterns", () => {
    const bad: ThreadDockTab[] = [{ id: "x", name: "X", rules: [rule({ titlePattern: "(" })] }];
    expect(
      resolveDockAssignments({ threads, tabs: bad, tabIdByThreadKey: {}, sidebarThreadKeys: {} }),
    ).toEqual({});
  });
});

describe("dragging threads against rules", () => {
  it("drops any thread into any tab, and back to the sidebar, whatever the rules say", async () => {
    const { useThreadDockStore } = await import("../../threadDockStore");
    const store = useThreadDockStore.getState();
    const a = store.createTab("A");
    const b = store.createTab("B");
    store.setTabRules(a, [rule({ titlePattern: "fix" })]);
    const fixThread = thread("t1", "Fix login");
    const otherThread = thread("t2", "Unrelated");
    const fixKey = threadDockKey(fixThread);
    const otherKey = threadDockKey(otherThread);
    const resolve = () => {
      const state = useThreadDockStore.getState();
      return resolveDockAssignments({
        threads: [fixThread, otherThread],
        tabs: state.tabs,
        tabIdByThreadKey: state.tabIdByThreadKey,
        sidebarThreadKeys: state.sidebarThreadKeys,
      });
    };
    expect(resolve()).toEqual({ [fixKey]: a });
    // A matching thread dragged to another tab, and a non-matching one into the ruled tab.
    store.assignThreads([fixKey], b);
    store.assignThreads([otherKey], a);
    expect(resolve()).toEqual({ [fixKey]: b, [otherKey]: a });
    // Dragged back to the sidebar: rules leave both there.
    store.unassignThreads([fixKey, otherKey]);
    expect(resolve()).toEqual({});
    // Dragged into a tab again after that.
    store.assignThreads([fixKey], a);
    expect(resolve()).toEqual({ [fixKey]: a });
  });
});
