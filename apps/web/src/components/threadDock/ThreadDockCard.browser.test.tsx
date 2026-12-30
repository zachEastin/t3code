import { scopeThreadRef, scopedThreadKey } from "@t3tools/client-runtime/environment";
import type * as Context from "effect/Context";
import { expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import "~/index.css";
import "~/components/ChatView";
import { useRightPanelStore } from "~/rightPanelStore";
import { useThreadDockStore } from "~/threadDockStore";
import {
  ENVIRONMENT_ID,
  installFakeEnvironment,
  threadWithHistory,
  type FakeDriver,
} from "../../../test/fakeEnvironment";
import { openApp } from "../../../test/openApp";
import { act } from "../../../test/render";

// The socket is the only fake layer.
vi.mock(
  "../../../../../packages/client-runtime/src/connection/driver.ts",
  async (importOriginal) => {
    const [actual, { fakeDriver }, Layer] = await Promise.all([
      importOriginal<{ readonly ConnectionDriver: Context.Key<unknown, FakeDriver> }>(),
      import("../../../test/fakeEnvironment"),
      import("effect/Layer"),
    ]);
    return { ...actual, layer: Layer.succeed(actual.ConnectionDriver, fakeDriver) };
  },
);

function seedDock(threadKey: string) {
  const store = useThreadDockStore.getState();
  for (const tab of store.tabs) store.removeTab(tab.id);
  const review = store.createTab("Review");
  store.createTab("Later");
  store.assignThreads([threadKey], review);
  store.setActiveTab(review);
  store.setCardWidth(null);
}

/** Drags the card's left edge by `dx` pixels. */
function dragCardEdge(dx: number) {
  const handle = document.querySelector<HTMLElement>("[data-thread-dock-width-handle]")!;
  const box = handle.getBoundingClientRect();
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  const init = { bubbles: true, button: 0, clientY: y, pointerId: 1 };
  act(() => {
    handle.dispatchEvent(new PointerEvent("pointerdown", { ...init, clientX: x }));
    document.dispatchEvent(new PointerEvent("pointermove", { ...init, clientX: x + dx }));
    document.dispatchEvent(new PointerEvent("pointerup", { ...init, clientX: x + dx }));
  });
}

function card() {
  return document.querySelector<HTMLElement>("[data-thread-dock='card']");
}

/** The chat's own boxes: the composer and the timeline's message lane. */
function chatBoxes() {
  return [
    document.querySelector<HTMLElement>("[data-testid='composer-editor']"),
    ...document.querySelectorAll<HTMLElement>("[data-timeline-row-id]"),
  ].flatMap((element) => (element ? [element.getBoundingClientRect()] : []));
}

function overlaps(a: DOMRect, b: DOMRect) {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

async function expectCardClearOfChat() {
  await vi.waitFor(() => {
    const element = card();
    expect(element).not.toBeNull();
    const box = element!.getBoundingClientRect();
    expect(box.width).toBeGreaterThanOrEqual(240);
    expect(box.right).toBeLessThanOrEqual(window.innerWidth);
    for (const chat of chatBoxes()) expect(overlaps(box, chat)).toBe(false);
  });
}

it("shows the dock as a card beside the chat while the right panel is closed", async () => {
  const thread = threadWithHistory("thread-dock-card", 3);
  using _environment = installFakeEnvironment([thread]);
  act(() => seedDock(scopedThreadKey(scopeThreadRef(ENVIRONMENT_ID, thread.id))));

  await page.viewport(1600, 900);
  await using _app = await openApp(`/${ENVIRONMENT_ID}/${thread.id}`);
  await expect.element(page.getByTestId("composer-editor")).toBeVisible();
  await expectCardClearOfChat();
  await expect.element(page.getByRole("tab", { name: /Review/ })).toBeVisible();
  await page.screenshot({ path: "__screenshots__/dock-card-wide.png" });

  // Dragging the left edge widens the card, and the chat moves over to keep clear of it.
  dragCardEdge(-200);
  await vi.waitFor(() => expect(card()!.getBoundingClientRect().width).toBeGreaterThanOrEqual(460));
  await expectCardClearOfChat();
  await page.screenshot({ path: "__screenshots__/dock-card-wide-dragged.png" });

  // Where the wider card would squeeze the chat too far, the card narrows instead.
  await page.viewport(1100, 800);
  await expectCardClearOfChat();
  await vi.waitFor(() => {
    const composer = document
      .querySelector<HTMLElement>("[data-testid='composer-editor']")!
      .getBoundingClientRect();
    expect(composer.width).toBeGreaterThanOrEqual(380);
  });
  await page.screenshot({ path: "__screenshots__/dock-card-narrow-dragged.png" });
  await page.viewport(1600, 900);
  act(() => useThreadDockStore.getState().setCardWidth(null));

  // Too little room beside the chat: the chat moves over rather than run under the card.
  await page.viewport(1100, 800);
  await expectCardClearOfChat();
  await page.screenshot({ path: "__screenshots__/dock-card-narrow.png" });

  // Visualizations open full screen in a portaled dialog layer, which draws over the card.
  await page.viewport(1600, 900);
  await expectCardClearOfChat();
  const box = card()!.getBoundingClientRect();
  const visual = document.createElement("div");
  visual.className = "fixed inset-0 z-50";
  document.body.append(visual);
  expect(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)).toBe(
    visual,
  );
  visual.remove();

  // With the right panel open, the dock sits in the panel and the card goes away.
  act(() => useRightPanelStore.getState().open(scopeThreadRef(ENVIRONMENT_ID, thread.id), "diff"));
  await vi.waitFor(() =>
    expect(document.querySelector("[data-thread-dock='panel']")).not.toBeNull(),
  );
  await vi.waitFor(() => expect(card()).toBeNull());
  await page.screenshot({ path: "__screenshots__/dock-card-panel-open.png" });
  act(() => useRightPanelStore.getState().close(scopeThreadRef(ENVIRONMENT_ID, thread.id)));

  // On a phone-sized canvas the card stacks under the composer, across the chat's width.
  await page.viewport(390, 844);
  await vi.waitFor(() => {
    const box = card()!.getBoundingClientRect();
    const composer = document
      .querySelector<HTMLElement>("[data-testid='composer-editor']")!
      .getBoundingClientRect();
    expect(box.width).toBeGreaterThan(300);
    expect(box.bottom).toBeLessThanOrEqual(window.innerHeight);
    expect(box.top).toBeGreaterThanOrEqual(composer.bottom);
    expect(composer.width).toBeGreaterThan(250);
  });
  await page.screenshot({ path: "__screenshots__/dock-card-mobile.png" });
});

/** The dock's rows for `title`, inside the dock surface `variant`. */
async function expectDockRow(variant: "card" | "panel", title: string) {
  await vi.waitFor(() => {
    const surface = document.querySelector<HTMLElement>(`[data-thread-dock='${variant}']`);
    expect(surface?.textContent ?? "").toContain(title);
  });
}

it("keeps the dock's threads when the chat moves on to a new draft", async () => {
  const thread = threadWithHistory("thread-dock-draft", 3);
  using _environment = installFakeEnvironment([thread]);
  act(() => seedDock(scopedThreadKey(scopeThreadRef(ENVIRONMENT_ID, thread.id))));
  await page.viewport(1600, 900);
  await using app = await openApp(`/${ENVIRONMENT_ID}/${thread.id}`);
  await expect.element(page.getByTestId("composer-editor")).toBeVisible();
  await expectDockRow("card", thread.title);

  // Snoozing or settling the open thread, with no other thread to show, opens a new draft. The
  // card for the new screen mounts before the old one goes, and must keep the sidebar's rows.
  await act(() =>
    app.router.navigate({ to: "/draft/$draftId", params: { draftId: "draft-dock" } }),
  );
  await expect.element(page.getByTestId("composer-editor")).toBeVisible();
  await expectCardClearOfChat();
  await expectDockRow("card", thread.title);
  await page.screenshot({ path: "__screenshots__/dock-card-draft.png" });

  // The same holds for the dock in the right panel.
  await act(() =>
    app.router.navigate({
      to: "/$environmentId/$threadId",
      params: { environmentId: ENVIRONMENT_ID, threadId: thread.id },
    }),
  );
  act(() => useRightPanelStore.getState().open(scopeThreadRef(ENVIRONMENT_ID, thread.id), "diff"));
  await expectDockRow("panel", thread.title);
  await act(() =>
    app.router.navigate({ to: "/draft/$draftId", params: { draftId: "draft-dock-2" } }),
  );
  await expect.element(page.getByTestId("composer-editor")).toBeVisible();
  await expectDockRow(card() ? "card" : "panel", thread.title);
  await page.screenshot({ path: "__screenshots__/dock-panel-draft.png" });
});

it("keeps the right panel open when settling the open thread moves on to a new draft", async () => {
  const thread = threadWithHistory("thread-panel-settle", 2);
  using _environment = installFakeEnvironment([thread], { acceptCommands: true });
  act(() => seedDock("environment-render:some-other-thread"));
  await page.viewport(1600, 900);
  await using app = await openApp(`/${ENVIRONMENT_ID}/${thread.id}`);
  await expect.element(page.getByTestId("composer-editor")).toBeVisible();
  act(() => useRightPanelStore.getState().open(scopeThreadRef(ENVIRONMENT_ID, thread.id), "diff"));
  await vi.waitFor(() =>
    expect(document.querySelector("[data-thread-dock='panel']")).not.toBeNull(),
  );

  const row = document.querySelector<HTMLElement>(
    `[data-sidebar-row="${scopedThreadKey(scopeThreadRef(ENVIRONMENT_ID, thread.id))}"]`,
  );
  expect(row, "the thread's sidebar row").not.toBeNull();
  await page.elementLocator(row!).hover();
  const settle = row!.querySelector<HTMLElement>('button[aria-label="Settle thread"]');
  expect(settle, `settle button in: ${row!.innerHTML.slice(0, 400)}`).not.toBeNull();
  await page.elementLocator(settle!).click({ force: true });

  await vi.waitFor(() => expect(app.router.state.location.pathname).toMatch(/^\/draft\//));
  await expect.element(page.getByTestId("composer-editor")).toBeVisible();
  await vi.waitFor(() =>
    expect(document.querySelector("[data-thread-dock='panel']")).not.toBeNull(),
  );
  expect(card()).toBeNull();
  await page.screenshot({ path: "__screenshots__/panel-after-settle.png" });
});
