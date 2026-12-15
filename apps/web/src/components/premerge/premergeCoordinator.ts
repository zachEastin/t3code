import { useEffect, useSyncExternalStore } from "react";

/** The local pre-merge coordinator's read-only status endpoint. It allows the T3 Code app origin. */
export const PREMERGE_STATUS_URL = "http://127.0.0.1:47632/status";
const POLL_MS = 3000;
const HIDDEN_POLL_MS = 15000;

export type PremergeJobStatus =
  | "queued"
  | "running"
  | "cancelling"
  | "passed"
  | "failed"
  | "cancelled"
  | "interrupted";

export interface PremergeJob {
  readonly id: string;
  readonly repo: string;
  readonly pr: number;
  readonly verify?: boolean;
  readonly probe?: string | boolean;
  readonly status: PremergeJobStatus;
  readonly created: number;
  readonly start?: number;
  readonly end?: number;
  readonly stage?: string;
  readonly worker?: string | null;
  readonly position?: number;
  /** Estimated wait before a queued job starts, in milliseconds. */
  readonly wait?: number | null;
  readonly code?: number;
  readonly error?: string;
}

export interface PremergeMachineCheck {
  readonly label: string;
  readonly started: number | null;
  readonly queued: number;
  readonly browsers: number;
  readonly threads: number;
  readonly position: number | null;
}

export interface PremergeWorker {
  readonly name: string;
  readonly id: string;
  readonly route: string;
  readonly status: string;
  readonly qualified?: number;
}

export interface PremergeSnapshot {
  readonly at: number;
  readonly slots: number;
  /** Registered repository key to its GitHub `owner/name`. Older coordinators omit it. */
  readonly repositories?: Readonly<Record<string, string>>;
  readonly machine?: {
    readonly stressed: boolean;
    readonly guard?: {
      readonly online: boolean;
      readonly limitGiB?: number;
      readonly lastStop?: {
        readonly pid: number;
        readonly gib: number;
        readonly at: number;
      } | null;
    };
    readonly checks: ReadonlyArray<PremergeMachineCheck>;
  };
  readonly host?: { readonly cores: number; readonly load: number; readonly free: number };
  readonly jobs: ReadonlyArray<PremergeJob>;
  readonly workers: ReadonlyArray<PremergeWorker>;
}

export interface PremergeState {
  readonly snapshot: PremergeSnapshot | null;
  /** False after a failed read; the last snapshot stays for context. */
  readonly reachable: boolean;
  readonly loaded: boolean;
}

let state: PremergeState = { snapshot: null, reachable: false, loaded: false };
const listeners = new Set<() => void>();
let watchers = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
let inFlight: AbortController | null = null;

function publish(next: PremergeState) {
  state = next;
  for (const listener of listeners) listener();
}

function isSnapshot(value: unknown): value is PremergeSnapshot {
  return (
    typeof value === "object" &&
    value !== null &&
    Array.isArray((value as PremergeSnapshot).jobs) &&
    Array.isArray((value as PremergeSnapshot).workers)
  );
}

async function poll() {
  timer = null;
  const controller = new AbortController();
  inFlight = controller;
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(2500)]);
  try {
    const response = await fetch(PREMERGE_STATUS_URL, { signal, cache: "no-store" });
    const body: unknown = response.ok ? await response.json() : null;
    if (!isSnapshot(body)) throw new Error("Unexpected coordinator response");
    if (!controller.signal.aborted) publish({ snapshot: body, reachable: true, loaded: true });
  } catch {
    if (!controller.signal.aborted) publish({ ...state, reachable: false, loaded: true });
  } finally {
    if (inFlight === controller) inFlight = null;
  }
  if (!controller.signal.aborted) schedule();
}

function schedule() {
  if (watchers === 0 || timer !== null || inFlight !== null) return;
  const hidden = typeof document !== "undefined" && document.visibilityState === "hidden";
  timer = setTimeout(() => void poll(), hidden ? HIDDEN_POLL_MS : POLL_MS);
}

function startWatching() {
  watchers += 1;
  if (watchers === 1) void poll();
}

function stopWatching() {
  watchers -= 1;
  if (watchers > 0) return;
  if (timer !== null) clearTimeout(timer);
  timer = null;
  inFlight?.abort();
  inFlight = null;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const readState = () => state;

/** Live coordinator status. Polls only while at least one component is mounted with it. */
export function usePremergeStatus(enabled = true): PremergeState {
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- starts and stops the shared coordinator poll for as long as a reader is mounted
  useEffect(() => {
    if (!enabled) return;
    startWatching();
    return stopWatching;
  }, [enabled]);
  return useSyncExternalStore(subscribe, readState, readState);
}

export const isActivePremergeJob = (job: PremergeJob) =>
  job.status === "running" || job.status === "cancelling" || job.status === "queued";

/** Jobs are running first, then queued in order, then up to 20 finished, newest first. */
export function splitPremergeJobs(jobs: ReadonlyArray<PremergeJob>) {
  return {
    active: jobs.filter(isActivePremergeJob),
    recent: jobs.filter((job) => !isActivePremergeJob(job)),
  };
}

export interface PremergePullRequestRef {
  /** GitHub `owner/name`. */
  readonly repository: string;
  readonly number: number;
}

function repositoryMatches(snapshot: PremergeSnapshot, key: string, repository: string) {
  const known = snapshot.repositories?.[key];
  if (known !== undefined) return known.toLowerCase() === repository.toLowerCase();
  // Older coordinators don't send repositories; their keys are the repository names.
  return repository.toLowerCase().split("/").at(-1) === key.toLowerCase();
}

/** The latest coordinator job for each pull request: an active one, otherwise the newest finished. */
export function premergeJobsForPullRequests(
  snapshot: PremergeSnapshot | null,
  pullRequests: ReadonlyArray<PremergePullRequestRef>,
): ReadonlyArray<{ readonly pullRequest: PremergePullRequestRef; readonly job: PremergeJob }> {
  if (snapshot === null) return [];
  const result: Array<{ pullRequest: PremergePullRequestRef; job: PremergeJob }> = [];
  for (const pullRequest of pullRequests) {
    const jobs = snapshot.jobs.filter(
      (job) =>
        !job.verify &&
        !job.probe &&
        job.pr === pullRequest.number &&
        repositoryMatches(snapshot, job.repo, pullRequest.repository),
    );
    const job = jobs.find(isActivePremergeJob) ?? jobs[0];
    if (job !== undefined) result.push({ pullRequest, job });
  }
  return result;
}

/** `1m 05s` style, for elapsed times and estimates. */
export function formatPremergeDuration(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  if (hours > 0) return `${hours}h ${String(minutes).padStart(2, "0")}m`;
  if (minutes > 0) return `${minutes}m ${String(seconds).padStart(2, "0")}s`;
  return `${seconds}s`;
}
