/** A request the server refused or could not complete. */
export class BuncrawlError extends Error {
  override readonly name: string = "BuncrawlError";
  /** HTTP status, or 0 when no response arrived. */
  readonly status: number;
  /** buncrawl's error code, such as `INVALID_REQUEST`, `UNAUTHORIZED` or `FETCH_FAILED`. */
  readonly code: string;
  /** Validation messages, when the server sent them. */
  readonly details?: string[];

  constructor(
    message: string,
    options: { status: number; code: string; details?: string[]; cause?: unknown },
  ) {
    super(message, { cause: options.cause });
    this.status = options.status;
    this.code = options.code;
    this.details = options.details;
  }
}

/** Waiting for a job ran past `timeout`. The job itself keeps running on the server. */
export class BuncrawlTimeoutError extends BuncrawlError {
  override readonly name = "BuncrawlTimeoutError";
  readonly jobId: string;

  constructor(jobId: string, timeoutMs: number) {
    super(`Job ${jobId} did not finish within ${timeoutMs}ms`, { status: 0, code: "WAIT_TIMEOUT" });
    this.jobId = jobId;
  }
}
