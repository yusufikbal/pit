/**
 * Client-side throttle in front of OPS (token bucket + backoff).
 *
 * OPS applies its own fair-use throttling and reports it in the
 * `X-Throttling-Control` header, e.g.
 *   "busy (images=green:100, inpadoc=green:45, other=green:1000, retrieval=green:200, search=green:30)"
 * The overall state (idle/busy/overloaded) and each service colour
 * (green/yellow/red/black) are honoured: on red/black we stop sending
 * requests for a while instead of hammering the service.
 */
export class RateLimiter {
  private tokens: number;
  private lastRefill = Date.now();
  private blockedUntil = 0;

  constructor(private capacity: number, private refillPerSecond: number) {
    this.tokens = capacity;
  }

  private refill() {
    const now = Date.now();
    const elapsed = (now - this.lastRefill) / 1000;
    this.tokens = Math.min(this.capacity, this.tokens + elapsed * this.refillPerSecond);
    this.lastRefill = now;
  }

  /** Returns seconds to wait if blocked, or 0 after consuming a token. */
  tryAcquire(): number {
    const now = Date.now();
    if (now < this.blockedUntil) return Math.ceil((this.blockedUntil - now) / 1000);
    this.refill();
    if (this.tokens >= 1) {
      this.tokens -= 1;
      return 0;
    }
    return Math.ceil((1 - this.tokens) / this.refillPerSecond);
  }

  blockFor(seconds: number) {
    this.blockedUntil = Math.max(this.blockedUntil, Date.now() + seconds * 1000);
  }

  /** Inspect OPS throttling header; block if the register ("other") service is red/black or overloaded. */
  observeThrottlingHeader(header: string | null) {
    if (!header) return;
    const overall = /^\s*(idle|busy|overloaded)/i.exec(header)?.[1]?.toLowerCase();
    const other = /other=(green|yellow|red|black)/i.exec(header)?.[1]?.toLowerCase();
    if (other === "black") this.blockFor(60);
    else if (other === "red" || overall === "overloaded") this.blockFor(10);
    else if (other === "yellow") this.tokens = Math.min(this.tokens, 1);
  }
}
