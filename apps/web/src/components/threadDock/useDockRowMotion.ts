import { useEffect } from "react";

import { observeResize } from "~/lib/observeResize";

const ROW_SELECTOR = "[data-thread-dock-key]";
const DURATION_MS = 320;

/** A row's top inside the scroller's content, ignoring any move animation in flight. */
function rowTops(scroller: HTMLElement): Map<string, number> {
  const base = scroller.getBoundingClientRect().top - scroller.scrollTop;
  const tops = new Map<string, number>();
  for (const row of scroller.querySelectorAll<HTMLElement>(ROW_SELECTOR)) {
    const key = row.dataset.threadDockKey;
    if (!key) continue;
    const transform = getComputedStyle(row).transform;
    const offset = transform && transform !== "none" ? new DOMMatrixReadOnly(transform).m42 : 0;
    tops.set(key, row.getBoundingClientRect().top - offset - base);
  }
  return tops;
}

/**
 * Slides dock rows to their new place when the list changes, such as a thread moving down into
 * the Working area when it starts. The sidebar portals the rows in, so this follows the DOM.
 */
export function useDockRowMotion(scroller: HTMLElement | null): void {
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- mutation and resize observers on the dock's row list while mounted
  useEffect(() => {
    if (scroller === null) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let tops = rowTops(scroller);
    const mutations = new MutationObserver(() => {
      const next = rowTops(scroller);
      if (!reducedMotion.matches) {
        for (const row of scroller.querySelectorAll<HTMLElement>(ROW_SELECTOR)) {
          const key = row.dataset.threadDockKey;
          const before = key === undefined ? undefined : tops.get(key);
          const after = key === undefined ? undefined : next.get(key);
          if (before === undefined || after === undefined) continue;
          const delta = before - after;
          if (Math.abs(delta) < 2) continue;
          row.animate([{ transform: `translateY(${delta}px)` }, { transform: "translateY(0)" }], {
            duration: DURATION_MS,
            easing: "cubic-bezier(0.2, 0, 0, 1)",
          });
        }
      }
      tops = next;
    });
    // Class changes too, such as compact rows, so positions never go stale between list changes.
    mutations.observe(scroller, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class"],
    });
    // A width change rewraps rows; take new positions without animating.
    const stopResizes = observeResize(scroller, () => {
      tops = rowTops(scroller);
    });
    return () => {
      mutations.disconnect();
      stopResizes();
    };
  }, [scroller]);
}
