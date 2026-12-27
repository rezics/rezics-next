import { expect, test } from 'bun:test';
import { titlePacket } from '../../src/library/collection-title-packet.ts';
import { titlePrefix } from '../../src/library/collection-title-publication.ts';

const key = (i: number) => '018f0000-0000-7000-8000-' + String(i).padStart(12, '0');
const rows = Array.from({ length: 100 }, (_, i) => ({ pos: 2, build: key(i + 1) }));
const changes = [
  { id: key(20), stamp: '4' },
  { id: key(21), stamp: '6' },
];

test('a full reverse page seals only preceding changes and retains the original ceiling after an overwrite', () => {
  const first = titlePrefix('3', '5', changes, null, rows);
  expect(first.stamp).toBe('4');
  expect(first.pending).toEqual({ subject: key(21), mark: '6', through: '5', resume: key(100) });
  const { subject, mark, through, resume } = first.pending!;
  const held = [{ id: subject, stamp: mark }];
  expect(() => titlePrefix(first.stamp, through, held, resume, [{ pos: 1, build: resume }])).toThrow();
  const last = titlePrefix(first.stamp, through, held, resume, [{ pos: 1, build: key(101) }]);
  expect(last).toEqual({ stamp: '5', pending: null, targets: [{ subject, mark: '6', build: key(101) }] });
});

test('a miss-only packet advances once and a full final fibre still owes the empty probe', () => {
  expect(titlePrefix('3', '6', changes, null, [])).toEqual({ stamp: '6', pending: null, targets: [] });
  const exact = titlePrefix('3', '6', changes, null, rows);
  expect(exact.stamp).toBe('4');
  expect(titlePrefix('4', '6', [changes[1]!], exact.pending!.resume, [])).toEqual({
    stamp: '6',
    pending: null,
    targets: [],
  });
});

test('a repeated terminal cannot hide a swapped proof or overwrite a disclosed key with a withheld value', () => {
  const terminal = key(1);
  const ids = [terminal, key(2), terminal];
  const visible = { terminal, key: Buffer.from('s'), proof: Buffer.alloc(32, 1) };
  const absent = { terminal: key(2), key: Buffer.from('z'), proof: Buffer.alloc(32, 2) };
  const withheld = { terminal, key: Buffer.from('z'), proof: Buffer.alloc(0) };
  expect(titlePacket(ids, [visible, absent, visible])).toEqual({
    ids: ids.slice(0, 2),
    encoded: ['73', '7a'],
    proofs: ['01'.repeat(32), '02'.repeat(32)],
  });
  expect(titlePacket([terminal], [withheld]).proofs).toEqual(['']);
  for (const last of [absent, withheld, { ...visible, proof: absent.proof }, { ...visible, key: Buffer.from('sz') }])
    expect(() => titlePacket(ids, [visible, absent, last])).toThrow();
  expect(() => titlePacket(ids, [visible, absent])).toThrow();
});

test('only the exact missing sentinel may omit its input proof and all names must fit the key encoding', () => {
  const terminal = key(1);
  const encode = (key: Buffer, proof = Buffer.alloc(32)) => titlePacket([terminal], [{ terminal, key, proof }]);
  expect(() => encode(Buffer.from('s'), Buffer.alloc(0))).toThrow();
  expect(() => encode(Buffer.from('z'), Buffer.alloc(31))).toThrow();
  expect(() => encode(Buffer.from('zz'))).toThrow();
  expect(() => encode(Buffer.from([0x73, 0xff]))).toThrow();
  expect(() => encode(Buffer.from('s' + 'a'.repeat(513)))).toThrow();
  const name = Buffer.from('s' + '界'.repeat(512));
  const proof = Buffer.alloc(32, 3);
  const original = name.toString('hex');
  const packet = encode(name, proof);
  name.fill(0);
  proof.fill(0);
  expect(packet.encoded).toEqual([original]);
  expect(packet.proofs).toEqual(['03'.repeat(32)]);
});
