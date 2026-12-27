import { expect, test } from 'bun:test';
import { linkWindow, outboundKey } from '../../src/semantic/link-window.ts';

test('a private candidate cannot cross an unconsumed Context frontier in either direction', () => {
  const row = (order_key: string, suppressed = false) => ({ order_key, target: null, statement: 's', suppressed });
  // C order places the astral character after the BMP private-use character.
  const first = row('a');
  const middle = row('\ue000');
  const last = row('\u{10000}');
  for (const descending of [false, true]) {
    const [a, b, c] = descending ? ([last, middle, first] as const) : ([first, middle, last] as const);
    const suppression = { ...a, suppressed: true };
    const empty = linkWindow([suppression, b], [a, c], outboundKey, 1, 1, descending);
    expect(empty.rows).toEqual([]);
    expect(empty.next).toEqual(suppression);
    const resumed = linkWindow([b], [c], outboundKey, 1, 1, descending);
    expect(resumed.rows).toEqual([b]);
    expect(resumed.next).toEqual(b);
    expect(linkWindow([], [c], outboundKey, 1, 1, descending).next).toBeUndefined();

    const earlyPrivate = linkWindow([b, c], [a], outboundKey, 3, 1, descending);
    expect(earlyPrivate.rows).toEqual([a]);
    expect(earlyPrivate.next).toEqual(a);
  }
});
