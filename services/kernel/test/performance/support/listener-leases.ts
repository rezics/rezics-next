// Most visits need only a few ordinals. Keep the original flat wire format,
// allocating fixed-size pages only if an unusually long visit needs them.
const pageSize = 256;
const maxPages = 32;

export class ListenerLeases {
  private first: number[] = [];
  private extra?: Uint32Array[];
  private size = 0;

  add(session: number | undefined): 'session' | 'backends' | undefined {
    if (session === undefined || !Number.isSafeInteger(session) || session < 1 || session > 0xffffffff)
      return 'session';
    if (this.size >= pageSize * maxPages) return 'backends';
    if (this.size < pageSize) this.first.push(session);
    else {
      const pages = (this.extra ??= []);
      if (this.size % pageSize === 0) pages.push(new Uint32Array(pageSize));
      pages[pages.length - 1]![this.size % pageSize] = session;
    }
    this.size++;
  }

  toJSON() {
    if (!this.extra) return this.first;
    const values = this.first.slice();
    for (const page of this.extra) values.push(...page.subarray(0, this.size - values.length));
    return values;
  }
}
