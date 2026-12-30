import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useGT } from "gt-react";
import {
  BanIcon,
  CircleCheckIcon,
  CircleXIcon,
  ClockIcon,
  CpuIcon,
  LoaderCircleIcon,
  MonitorIcon,
} from "lucide-react";
import type { ReactNode } from "react";

import { useOpenPrLink } from "../../lib/openPullRequestLink";
import { cn } from "../../lib/utils";
import {
  formatPremergeDuration,
  type PremergeJob,
  type PremergeSnapshot,
  splitPremergeJobs,
  usePremergeStatus,
} from "./premergeCoordinator";

export function premergeJobUrl(snapshot: PremergeSnapshot | null, job: PremergeJob) {
  const repository = snapshot?.repositories?.[job.repo];
  return repository && job.pr > 0 ? `https://github.com/${repository}/pull/${job.pr}` : null;
}

export function PremergeJobIcon({ job, className }: { job: PremergeJob; className?: string }) {
  const base = cn("size-3.5 shrink-0", className);
  switch (job.status) {
    case "running":
    case "cancelling":
      return <LoaderCircleIcon aria-hidden className={cn(base, "animate-spin text-info")} />;
    case "queued":
      return <ClockIcon aria-hidden className={cn(base, "text-muted-foreground")} />;
    case "passed":
      return <CircleCheckIcon aria-hidden className={cn(base, "text-success")} />;
    case "failed":
    case "interrupted":
      return <CircleXIcon aria-hidden className={cn(base, "text-destructive")} />;
    case "cancelled":
      return <BanIcon aria-hidden className={cn(base, "text-muted-foreground")} />;
  }
}

/** One line on where a job stands: its stage, queue place, or result. */
export function usePremergeJobSummary() {
  const gt = useGT();
  return (job: PremergeJob, now: number): { detail: string; time: string | null } => {
    switch (job.status) {
      case "running":
        return {
          detail: job.stage ?? gt`Running`,
          time: job.start ? formatPremergeDuration(now - job.start) : null,
        };
      case "cancelling":
        return { detail: gt`Cancelling`, time: null };
      case "queued":
        return {
          detail: job.position !== undefined ? gt`Queued · position ${job.position}` : gt`Queued`,
          time: job.wait != null ? gt`~${formatPremergeDuration(job.wait)}` : gt`Learning`,
        };
      case "passed":
        return { detail: gt`Passed`, time: duration(job) };
      case "failed":
        return { detail: job.error ?? gt`Failed`, time: duration(job) };
      case "interrupted":
        return { detail: gt`Interrupted`, time: duration(job) };
      case "cancelled":
        return { detail: gt`Cancelled`, time: duration(job) };
    }
  };
}

const duration = (job: PremergeJob) =>
  job.start && job.end ? formatPremergeDuration(job.end - job.start) : null;

function Section({
  title,
  aside,
  children,
}: {
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-1 px-2 pt-3">
      <div className="flex items-center justify-between gap-2 px-2">
        <h3 className="text-2xs font-medium text-muted-foreground select-none">{title}</h3>
        {aside ? <div className="text-2xs text-muted-foreground tabular-nums">{aside}</div> : null}
      </div>
      <div className="flex flex-col">{children}</div>
    </section>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <div className="px-2 py-1.5 text-xs text-muted-foreground">{children}</div>;
}

function JobRow({
  job,
  snapshot,
  threadRef,
}: {
  job: PremergeJob;
  snapshot: PremergeSnapshot;
  threadRef: ScopedThreadRef | undefined;
}) {
  const gt = useGT();
  const summarize = usePremergeJobSummary();
  const openPr = useOpenPrLink(threadRef);
  const url = premergeJobUrl(snapshot, job);
  const { detail, time } = summarize(job, snapshot.at);
  const name = job.probe ? gt`Worker probe` : job.verify ? gt`Verification` : `#${job.pr}`;
  const content = (
    <>
      <PremergeJobIcon job={job} />
      <span className="shrink-0 font-medium text-foreground tabular-nums">{name}</span>
      <span className="min-w-0 flex-1 truncate text-muted-foreground">{detail}</span>
      {job.worker ? (
        <span className="flex shrink-0 items-center gap-1 text-muted-foreground">
          <MonitorIcon aria-hidden className="size-3" />
          {job.worker}
        </span>
      ) : null}
      {time ? <span className="shrink-0 text-muted-foreground tabular-nums">{time}</span> : null}
    </>
  );
  const className =
    "flex min-h-7 w-full min-w-0 items-center gap-2 rounded-md px-2 text-left text-xs";
  return url ? (
    <a
      href={url}
      className={cn(
        className,
        "hover:bg-accent focus-visible:bg-accent focus-visible:outline-none",
      )}
      onClick={(event) => openPr(event, url, threadRef)}
    >
      {content}
    </a>
  ) : (
    <div className={className}>{content}</div>
  );
}

/** The coordinator's queue, shared Mac checks, workers and recent results, refreshed live. */
export function PremergePanel({ threadRef }: { threadRef?: ScopedThreadRef | undefined }) {
  const gt = useGT();
  const { snapshot, reachable, loaded } = usePremergeStatus();

  if (!loaded) {
    return (
      <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
        <LoaderCircleIcon aria-hidden className="size-4 animate-spin" />
      </div>
    );
  }
  if (snapshot === null) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-1 px-6 text-center">
        <p className="text-sm text-foreground">{gt`Can't reach the pre-merge coordinator`}</p>
        <p className="text-xs text-muted-foreground">
          {gt`It should be listening on 127.0.0.1:47632. Check it with premerge status.`}
        </p>
      </div>
    );
  }

  const { active, recent } = splitPremergeJobs(snapshot.jobs);
  const running = active.filter((job) => job.status !== "queued").length;
  const machine = snapshot.machine;

  return (
    <div className="h-full overflow-y-auto pb-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border/65 px-4 py-2 text-2xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span
            aria-hidden
            className={cn("size-1.5 rounded-full", reachable ? "bg-success" : "bg-warning")}
          />
          {reachable
            ? gt`Live · ${new Date(snapshot.at).toLocaleTimeString()}`
            : gt`Disconnected · last seen ${new Date(snapshot.at).toLocaleTimeString()}`}
        </span>
        <span className="tabular-nums">{gt`${running} of ${snapshot.slots} PR slots in use`}</span>
        {machine ? (
          <span className={cn(machine.stressed && "text-warning")}>
            {machine.stressed ? gt`Memory pressure elevated` : gt`Memory pressure normal`}
          </span>
        ) : null}
        {machine?.guard ? (
          <span className={cn(!machine.guard.online && "text-warning")}>
            {machine.guard.online
              ? gt`Memory guard on · ${machine.guard.limitGiB ?? "?"} GiB per process`
              : gt`Memory guard unavailable`}
          </span>
        ) : null}
      </div>

      <Section title={gt`Queue`} aside={active.length}>
        {active.length === 0 ? (
          <Empty>{gt`Nothing running or queued.`}</Empty>
        ) : (
          active.map((job) => (
            <JobRow key={job.id} job={job} snapshot={snapshot} threadRef={threadRef} />
          ))
        )}
      </Section>

      {machine ? (
        <Section title={gt`Shared Mac checks`} aside={machine.checks.length}>
          {machine.checks.length === 0 ? (
            <Empty>{gt`No checks holding a slot.`}</Empty>
          ) : (
            machine.checks.map((check) => (
              <div
                // Checks have no id; label and queue time identify one while it lives.
                key={`${check.label}:${check.queued}`}
                className="flex min-h-7 min-w-0 items-center gap-2 px-2 text-xs"
              >
                {check.started ? (
                  <LoaderCircleIcon
                    aria-hidden
                    className="size-3.5 shrink-0 animate-spin text-info"
                  />
                ) : (
                  <ClockIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                )}
                <span className="min-w-0 flex-1 truncate text-foreground">{check.label}</span>
                <span className="flex shrink-0 items-center gap-1 text-muted-foreground tabular-nums">
                  <CpuIcon aria-hidden className="size-3" />
                  {check.threads}
                  {check.browsers > 0 ? (
                    <>
                      <MonitorIcon aria-hidden className="ml-1 size-3" />
                      {check.browsers}
                    </>
                  ) : null}
                </span>
                <span className="shrink-0 text-muted-foreground tabular-nums">
                  {check.started
                    ? formatPremergeDuration(snapshot.at - check.started)
                    : gt`#${check.position ?? "?"}`}
                </span>
              </div>
            ))
          )}
        </Section>
      ) : null}

      {snapshot.workers.length > 0 ? (
        <Section title={gt`Workers`}>
          {snapshot.workers.map((worker) => (
            <div key={worker.id} className="flex min-h-7 min-w-0 items-center gap-2 px-2 text-xs">
              <span
                aria-hidden
                className={cn(
                  "size-1.5 shrink-0 rounded-full",
                  worker.status === "ready"
                    ? "bg-success"
                    : worker.status === "busy"
                      ? "bg-info"
                      : worker.status === "offline"
                        ? "bg-warning"
                        : "bg-muted-foreground",
                )}
              />
              <span className="min-w-0 truncate text-foreground">{worker.name}</span>
              <span className="min-w-0 flex-1 truncate text-muted-foreground">{worker.route}</span>
              <span className="shrink-0 text-muted-foreground">{worker.status}</span>
            </div>
          ))}
        </Section>
      ) : null}

      <Section title={gt`Recent`}>
        {recent.length === 0 ? (
          <Empty>{gt`No finished checks yet.`}</Empty>
        ) : (
          recent.map((job) => (
            <JobRow key={job.id} job={job} snapshot={snapshot} threadRef={threadRef} />
          ))
        )}
      </Section>
    </div>
  );
}
