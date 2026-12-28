const intervalMs = 20;

/** A fast completed read can leave an active stream with no in-flight work.
 * Remember only the last two arrivals on this lane. The first member fixes
 * a roster's end before admission. Later members can only close it early. */
export class ReadArrivals {
  private previous = -Infinity;
  private latest = -Infinity;

  observe(now: number, overlapMs: number) {
    const sustained = now - this.previous <= intervalMs;
    this.previous = this.latest;
    this.latest = now;
    return now + (sustained ? intervalMs : overlapMs);
  }
}
