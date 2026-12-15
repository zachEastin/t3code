import { createInboxReturnTracker } from "@t3tools/client-runtime/state/thread-inbox";

/**
 * The sidebar's Working-shelf tracker. Shared with the thread dock so both agree, through the
 * shelf's exit grace, on whether a thread is still working.
 */
export const sidebarInboxReturns = createInboxReturnTracker();
