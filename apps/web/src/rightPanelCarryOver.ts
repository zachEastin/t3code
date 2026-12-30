import type { ScopedThreadRef } from "@t3tools/contracts/environment";

import { selectThreadRightPanelState, useRightPanelStore } from "./rightPanelStore";

/**
 * Reads now whether the right panel is open on `from`, for a thread that is about to be left
 * (snoozed or settled). The returned function opens the panel on the thread or draft shown next
 * when it was, so moving on does not close it.
 */
export function planRightPanelCarryOver(from: ScopedThreadRef): (to: ScopedThreadRef) => void {
  const open = selectThreadRightPanelState(useRightPanelStore.getState().byThreadKey, from).isOpen;
  return (to) => {
    if (open) useRightPanelStore.getState().show(to);
  };
}
