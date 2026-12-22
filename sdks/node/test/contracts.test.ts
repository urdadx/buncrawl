import { expect, test } from "bun:test";
import type * as contracts from "@buncrawl/contracts";

import type * as sdk from "../src/index";

/** Flattens intersections and interfaces into plain object types, all the way down. */
type Plain<T> = T extends (infer U)[]
  ? Plain<U>[]
  : T extends object
    ? { [K in keyof T]: Plain<T[K]> }
    : T;
/** True only when A and B have the same fields, optionality and value types at every level. */
type Same<A, B> =
  (<T>() => T extends Plain<A> ? 1 : 2) extends <T>() => T extends Plain<B> ? 1 : 2 ? true : false;
const same = <A, B>(value: Same<A, B>) => value;

// The SDK carries its own copies of the API types so it ships with no dependencies.
// `bun run check-types` fails here when they drift from @buncrawl/contracts.
test("SDK types match the server's contracts", () => {
  same<sdk.ScrapeRequest, contracts.ScrapeRequest>(true);
  same<sdk.ScrapeFormat, contracts.ScrapeFormat>(true);
  same<sdk.BrandingProfile, contracts.BrandingProfile>(true);
  same<Omit<sdk.Document, "warning">, contracts.ScrapeDocument>(true);
  same<sdk.JobState, contracts.JobState>(true);
  same<sdk.JobType, contracts.JobType>(true);
  same<sdk.JobError, contracts.JobError>(true);
  same<sdk.JobProgress, contracts.JobProgress>(true);
  same<sdk.JobLimits, contracts.JobLimits>(true);
  same<sdk.JobSubmission, contracts.JobSubmissionResponse>(true);
  same<sdk.JobCancellation, contracts.JobCancellationResponse>(true);

  type Submission<T> = Omit<Extract<contracts.JobSubmission, { type: T }>, "type">;
  same<{ url: string } & sdk.MapOptions, Submission<"map">>(true);
  same<{ url: string } & sdk.CrawlOptions, Submission<"crawl">>(true);
  same<Exclude<sdk.JobEvent, { event: "snapshot" }>, contracts.JobEvent>(true);
  expect(true).toBe(true);
});
