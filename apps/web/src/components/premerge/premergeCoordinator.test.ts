import { describe, expect, it } from "vite-plus/test";

import {
  formatPremergeDuration,
  type PremergeJob,
  type PremergeSnapshot,
  premergeJobsForPullRequests,
  splitPremergeJobs,
} from "./premergeCoordinator";

const job = (overrides: Partial<PremergeJob> & Pick<PremergeJob, "id" | "pr" | "status">) =>
  ({ repo: "mission-control", created: 0, ...overrides }) as PremergeJob;

const snapshot = (
  jobs: PremergeJob[],
  repositories?: Record<string, string>,
): PremergeSnapshot => ({
  at: 0,
  slots: 2,
  jobs,
  workers: [],
  ...(repositories ? { repositories } : {}),
});

describe("premergeJobsForPullRequests", () => {
  it("prefers an active job over an older finished one, and ignores probes and verifications", () => {
    const jobs = [
      job({ id: "running", pr: 12, status: "running" }),
      job({ id: "probe", pr: 0, status: "queued", probe: "zach" }),
      job({ id: "old", pr: 12, status: "failed" }),
      job({ id: "verify", pr: 7, status: "passed", verify: true }),
    ];
    const result = premergeJobsForPullRequests(
      snapshot(jobs, { "mission-control": "Titan-Roofing-LLC/mission-control" }),
      [
        { repository: "titan-roofing-llc/Mission-Control", number: 12 },
        { repository: "Titan-Roofing-LLC/mission-control", number: 7 },
      ],
    );
    expect(result.map((entry) => entry.job.id)).toEqual(["running"]);
  });

  it("matches only the registered repository's owner", () => {
    const result = premergeJobsForPullRequests(
      snapshot([job({ id: "a", pr: 3, status: "passed" })], {
        "mission-control": "Titan-Roofing-LLC/mission-control",
      }),
      [{ repository: "someone-else/mission-control", number: 3 }],
    );
    expect(result).toEqual([]);
  });

  it("falls back to the repository name when an older coordinator omits repositories", () => {
    const result = premergeJobsForPullRequests(
      snapshot([job({ id: "a", pr: 3, status: "passed" })]),
      [{ repository: "Titan-Roofing-LLC/mission-control", number: 3 }],
    );
    expect(result.map((entry) => entry.job.id)).toEqual(["a"]);
  });
});

describe("splitPremergeJobs", () => {
  it("separates running and queued jobs from finished ones", () => {
    const { active, recent } = splitPremergeJobs([
      job({ id: "r", pr: 1, status: "running" }),
      job({ id: "q", pr: 2, status: "queued" }),
      job({ id: "p", pr: 3, status: "passed" }),
    ]);
    expect(active.map((entry) => entry.id)).toEqual(["r", "q"]);
    expect(recent.map((entry) => entry.id)).toEqual(["p"]);
  });
});

it("formats durations compactly", () => {
  expect(formatPremergeDuration(4_400)).toBe("4s");
  expect(formatPremergeDuration(65_000)).toBe("1m 05s");
  expect(formatPremergeDuration(3_720_000)).toBe("1h 02m");
});
