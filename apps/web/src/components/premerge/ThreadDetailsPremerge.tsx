import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { useGT } from "gt-react";

import { cn } from "../../lib/utils";
import { useRightPanelStore } from "../../rightPanelStore";
import { useQuietThreadShell } from "../../state/entities";
import { ThreadDetailsSection } from "../chat/ThreadDetailsSection";
import {
  THREAD_DETAILS_PANEL_LABEL_CLASS,
  THREAD_DETAILS_PANEL_ROW_CLASS,
} from "../chat/threadDetailsPanelStyles";
import { PremergeJobIcon, usePremergeJobSummary } from "./PremergePanel";
import {
  type PremergePullRequestRef,
  premergeJobsForPullRequests,
  usePremergeStatus,
} from "./premergeCoordinator";

/** Pull requests the thread links, plus its branch's, each once. */
function threadPullRequestRefs(
  shell: ReturnType<typeof useQuietThreadShell>,
): ReadonlyArray<PremergePullRequestRef> {
  if (shell === null) return [];
  const refs = new Map<string, PremergePullRequestRef>();
  const add = (repository: string, number: number) =>
    refs.set(`${repository.toLowerCase()}#${number}`, { repository, number });
  for (const link of shell.pullRequests) add(link.repository, link.number);
  if (shell.linkedPullRequest)
    add(shell.linkedPullRequest.repository, shell.linkedPullRequest.number);
  if (shell.branchPullRequest)
    add(shell.branchPullRequest.repository, shell.branchPullRequest.number);
  return [...refs.values()];
}

/** Where the thread's pull requests stand in the local pre-merge coordinator. Empty when none has a job. */
export function ThreadDetailsPremerge({
  environmentId,
  threadId,
}: {
  environmentId: EnvironmentId;
  threadId: ThreadId;
}) {
  const gt = useGT();
  const threadRef = scopeThreadRef(environmentId, threadId);
  const shell = useQuietThreadShell(threadRef);
  const pullRequests = threadPullRequestRefs(shell);
  const { snapshot } = usePremergeStatus(pullRequests.length > 0);
  const summarize = usePremergeJobSummary();
  const matches = premergeJobsForPullRequests(snapshot, pullRequests);
  if (snapshot === null || matches.length === 0) return null;
  return (
    <ThreadDetailsSection headingId="thread-details-premerge" title={gt`Pre-merge checks`}>
      <div className="flex flex-col">
        {matches.map(({ job }) => {
          const { detail, time } = summarize(job, snapshot.at);
          return (
            <button
              key={job.id}
              type="button"
              className={cn(THREAD_DETAILS_PANEL_ROW_CLASS, "flex items-center")}
              aria-label={gt`Pull request ${job.pr}: ${detail}. Open the pre-merge queue.`}
              onClick={() => useRightPanelStore.getState().open(threadRef, "premerge")}
            >
              <PremergeJobIcon job={job} />
              <span className={cn("shrink-0 tabular-nums", THREAD_DETAILS_PANEL_LABEL_CLASS)}>
                #{job.pr}
              </span>
              <span
                className={cn(
                  "min-w-0 flex-1 truncate text-muted-foreground",
                  THREAD_DETAILS_PANEL_LABEL_CLASS,
                )}
              >
                {detail}
              </span>
              {time ? (
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{time}</span>
              ) : null}
            </button>
          );
        })}
      </div>
    </ThreadDetailsSection>
  );
}
