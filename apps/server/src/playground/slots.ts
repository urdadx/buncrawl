export interface SlotOptions {
  active: number;
  waiting: number;
  waitMs: number;
}

const POLL_MS = 100;

/** A fixed number of places, plus a short line of requests waiting for one. */
export class Slots {
  private held = 0;
  private waiting = 0;

  /** `elsewhere` counts places in use that this process does not hold, such as jobs in the database. */
  constructor(
    private readonly options: SlotOptions,
    private readonly elsewhere: () => number = () => 0,
  ) {}

  /** Resolves to a release function, or undefined when the line is full or the wait too long. */
  async acquire(signal?: AbortSignal): Promise<(() => void) | undefined> {
    const immediate = this.take();
    if (immediate) return immediate;
    if (this.waiting >= this.options.waiting) return;
    this.waiting++;
    try {
      const expiresAt = performance.now() + this.options.waitMs;
      while (performance.now() < expiresAt && !signal?.aborted) {
        await Bun.sleep(Math.min(POLL_MS, this.options.waitMs));
        const release = this.take();
        if (release) return release;
      }
      return;
    } finally {
      this.waiting--;
    }
  }

  private take(): (() => void) | undefined {
    if (this.held + this.elsewhere() >= this.options.active) return;
    this.held++;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.held--;
    };
  }
}
