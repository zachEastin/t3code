import { useGT } from "gt-react";
import { useEffect, useState } from "react";

import { observeResize } from "~/lib/observeResize";

import { useThreadDockStore } from "../../threadDockStore";
import { toastManager } from "../ui/toast";
import { installThreadDockDropListener } from "./threadDockDrag";
import { ThreadDockSurface } from "./ThreadDockPanel";

/**
 * Where the chat canvas puts the dock card: its width and tallest height. With no width the
 * canvas is too narrow to share, and the card stacks under the chat across its width.
 */
export interface ThreadDockCardPlacement {
  readonly width: number | null;
  /** The card sits in its own lane beside the chat, so dragging its edge sets its width. */
  readonly resizable: boolean;
  readonly maxHeight: number;
}

function useReportCardHeight(element: HTMLDivElement | null) {
  const setCardHeight = useThreadDockStore((state) => state.setCardHeight);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the canvas lays the chat out around the card's measured height
  useEffect(() => {
    if (!element) return;
    const measure = () => setCardHeight(Math.ceil(element.getBoundingClientRect().height));
    measure();
    return observeResize([element], measure);
  }, [element, setCardHeight]);
}

/**
 * The dock while the right panel is closed: a card in the chat canvas's bottom corner, in the
 * space the canvas leaves for it beside the chat, or under the chat when the canvas is narrow.
 * Full-screen visualizations and dialogs draw over it.
 */
export function ThreadDockCanvasCard(props: { readonly placement: ThreadDockCardPlacement }) {
  const registerCanvasCard = useThreadDockStore((state) => state.registerCanvasCard);
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  useReportCardHeight(element);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a card on the canvas replaces the fixed one
  useEffect(() => registerCanvasCard(), [registerCanvasCard]);
  return (
    <ThreadDockSurface
      variant="card"
      open
      cardRef={setElement}
      widthResizable={props.placement.width !== null && props.placement.resizable}
      className={
        props.placement.width === null
          ? "relative z-[1] mx-3 mb-3 shrink-0"
          : "absolute right-3 bottom-3 z-[1]"
      }
      style={{
        width: props.placement.width ?? undefined,
        maxHeight: props.placement.maxHeight,
      }}
    />
  );
}

/**
 * Mounted once for the app. Announces dock drops, and shows the dock as a fixed card on pages
 * without a chat canvas while no dock is visible.
 */
export function ThreadDockFloatingCard() {
  const gt = useGT();
  const visibleDockCount = useThreadDockStore((state) => state.visibleDockCount);
  const canvasCardCount = useThreadDockStore((state) => state.canvasCardCount);
  const hasTabs = useThreadDockStore((state) => state.tabs.length > 0);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- dock drops are handled once for the app
  useEffect(
    () =>
      installThreadDockDropListener(({ tabName, snoozed, other }) => {
        const count = snoozed + other;
        toastManager.add({
          type: "info",
          title:
            count === 1
              ? gt`Added to ${{ name: tabName }}`
              : gt`${{ count }} threads added to ${{ name: tabName }}`,
          description:
            other === 0
              ? count === 1
                ? gt`It's snoozed, so it shows in the tab when it wakes and needs you.`
                : gt`They're snoozed, so they show in the tab when they wake and need you.`
              : count === 1
                ? gt`It shows in the tab once it needs you or finishes.`
                : gt`They show in the tab once they need you or finish.`,
        });
      }),
    [gt],
  );

  if (visibleDockCount > 0 || canvasCardCount > 0 || !hasTabs) return null;
  return (
    <ThreadDockSurface
      variant="card"
      open
      className="fixed right-3 bottom-3 z-[1] w-80 max-h-[50dvh]"
    />
  );
}
