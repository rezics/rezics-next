import { Reader, requireMedia, safeInteger } from './binary.ts';
import type { Stream } from './init.ts';

const headerLimit = 64 * 1024;
const pictureWindow = 2048;
const sampleLimit = 2048;

function fragmentHeader(file: Reader, byteCount: number) {
  let box = file.header(byteCount);
  if (box.type === 'styp') {
    requireMedia(box.length >= 8 && box.length <= 256 && box.length % 4 === 0, 'Invalid segment brands');
    file.skip(box.length);
    box = file.header(byteCount);
  }
  if (box.type === 'sidx') {
    const index = file.take(box.length);
    const { version } = index.full(1);
    requireMedia(index.u32() && index.u32(), 'Invalid segment index');
    index.skip(version ? 8 : 4);
    const offset = version ? index.u64() : index.u32();
    index.skip(2);
    requireMedia(
      !offset && index.u16() === 1 && index.u32() === byteCount - box.end && index.u32() > 0,
      'Expected a single local segment reference',
    );
    index.u32();
    index.done();
    box = file.header(byteCount);
  }
  requireMedia(box.type === 'moof' && box.end + 8 < byteCount, 'Missing fragment or media data');
  return box;
}

// The preamble is small enough to locate the whole moof on the first read.
// Include the largest mdat header and enough of the first AVC sample to see a
// slice after an access unit delimiter or encoder metadata.
export function fragmentReadSize(byteCount: number, video: boolean, prefix?: Uint8Array) {
  const initial = Math.min(byteCount, 4096);
  if (!prefix?.length) return initial;
  requireMedia(prefix.length >= initial && prefix.length <= byteCount, 'Incomplete fragment prefix');
  const moof = fragmentHeader(new Reader(prefix), byteCount);
  const required = Math.min(byteCount, Math.max(initial, moof.end + 16 + (video ? pictureWindow : 0)));
  requireMedia(required <= headerLimit, 'Fragment exceeds the header read budget');
  return required;
}

export type Span = { decodeStart: number; decodeEnd: number; start: number; end: number; samples: number };
type Extent = { start: number; end: number };

function firstPicture(prefix: Uint8Array, offset: number, size: number) {
  const sample = new Reader(prefix.subarray(offset, offset + Math.min(size, pictureWindow)));
  for (let i = 0; i < 32 && sample.left >= 5; i++) {
    const length = sample.u32();
    requireMedia(length > 0 && length <= size - sample.offset, 'Invalid AVC NAL length');
    const header = sample.u8();
    const type = header & 31;
    requireMedia(!(header & 0x80), 'Invalid AVC NAL header');
    if (type === 5) {
      requireMedia(header & 0x60 && length > 1, 'Invalid IDR slice');
      return;
    }
    requireMedia([6, 7, 8, 9, 12].includes(type), 'Segment does not begin with an IDR picture');
    sample.skip(length - 1);
  }
  requireMedia(false, 'IDR picture exceeds the verification window');
}

// Fragment-local AAC roll recovery must be fully described and cannot refer
// to samples in a previous segment. Zero denotes no pre-roll for that group.
function checkRoll(descriptions: Reader, groups: Reader, samples: number) {
  requireMedia(
    descriptions.full(1).version === 1 && descriptions.type() === 'roll' && descriptions.u32() === 2,
    'Unsupported roll recovery description',
  );
  const count = descriptions.u32();
  requireMedia(count > 0 && count <= samples, 'Invalid roll recovery count');
  const distances = [];
  for (let i = 0; i < count; i++) distances.push(65536 - descriptions.u16());
  descriptions.done();
  groups.full();
  requireMedia(groups.type() === 'roll', 'Expected AAC roll recovery groups');
  const entries = groups.u32();
  requireMedia(entries > 0 && entries <= samples, 'Invalid roll recovery group count');
  let covered = 0;
  for (let i = 0; i < entries; i++) {
    const length = groups.u32();
    const index = groups.u32();
    const distance = index === 0 ? 0 : distances[index - 0x10001];
    requireMedia(
      length > 0 && length <= samples - covered && distance !== undefined && distance <= covered,
      'AAC pre-roll outside the fragment',
    );
    covered += length;
  }
  groups.done();
  requireMedia(covered === samples, 'Incomplete AAC roll recovery groups');
}

function fragmentDefaults(header: Reader, streams: Stream[]) {
  const { flags } = header.full(0, 0x02003a);
  requireMedia(streams.length === 1 || flags & 0x020000, 'Expected moof-relative offsets');
  const id = header.u32();
  const stream = streams.find((item) => item.id === id);
  requireMedia(stream, 'Unexpected track fragment');
  if (flags & 2) requireMedia(header.u32() === 1, 'Unexpected sample description');
  const duration = flags & 8 ? header.u32() : stream.defaults.duration;
  const size = flags & 16 ? header.u32() : stream.defaults.size;
  const sampleFlags = flags & 32 ? header.u32() : stream.defaults.flags;
  header.done();
  return { stream, duration, size, sampleFlags };
}

function parseRuns(
  runs: Reader[],
  defaults: ReturnType<typeof fragmentDefaults>,
  decodeStart: number,
  moof: number,
  extents: Extent[],
  prefix: Uint8Array,
  final: boolean,
): Span {
  const { stream } = defaults;
  const presentation: number[] = [];
  const decode: number[] = [];
  let decodeEnd = decodeStart;
  let offset = 0;
  for (const run of runs) {
    const { version, flags } = run.full(1, 0xf05);
    const count = run.u32();
    requireMedia(count > 0 && count <= sampleLimit - decode.length, 'Invalid fragment sample count');
    requireMedia(!(flags & 4) || !(flags & 0x400), 'Conflicting MP4 sample flags');
    requireMedia(flags & 1 || decode.length, 'Missing first run offset');
    if (flags & 1) offset = moof + run.i32();
    const start = offset;
    const first = flags & 4 ? run.u32() : defaults.sampleFlags;
    for (let i = 0; i < count; i++) {
      const duration = flags & 0x100 ? run.u32() : defaults.duration;
      const size = flags & 0x200 ? run.u32() : defaults.size;
      const sample = flags & 0x400 ? run.u32() : i === 0 ? first : defaults.sampleFlags;
      const composition = flags & 0x800 ? (version ? run.i32() : run.u32()) : 0;
      requireMedia(duration > 0 && size > 0 && offset >= 0, 'Invalid MP4 sample extent');
      if (stream.kind === 'audio') {
        const frame = (1024 * stream.scale) / stream.sampleRate;
        const last = final && run === runs.at(-1) && i === count - 1;
        requireMedia(
          !composition && duration <= Math.ceil(frame) && (last || duration >= Math.floor(frame)),
          'Invalid AAC frame timing',
        );
      }
      if (!decode.length) {
        const depends = (sample >>> 24) & 3;
        requireMedia(!(sample & 0x10000) && (depends === 0 || depends === 2), 'Segment starts on a dependent sample');
        if (stream.kind === 'video') firstPicture(prefix, offset, size);
      }
      decode.push(decodeEnd);
      presentation.push(safeInteger(safeInteger(decodeEnd + composition) - stream.edit));
      decodeEnd = safeInteger(decodeEnd + duration);
      offset += size;
    }
    run.done();
    extents.push({ start, end: offset });
  }

  // Decode order differs from display order for B frames. Check the sorted
  // timestamps against the complete decode grid, allowing one rounding tick.
  const start = presentation[0];
  requireMedia(start !== undefined, 'Missing MP4 samples');
  presentation.sort((a, b) => a - b);
  requireMedia(presentation[0] === start, 'Open GOP at segment boundary');
  for (let i = 1; i < presentation.length; i++) {
    const advance = presentation[i]! - start;
    requireMedia(
      presentation[i]! > presentation[i - 1]! &&
        Math.abs(advance - (decode[i]! - decodeStart)) <= (stream.scale >= 1000 ? 1 : 0),
      'Discontinuous composition timeline',
    );
  }
  const lastDuration = decodeEnd - decode[decode.length - 1]!;
  const end = safeInteger(presentation[presentation.length - 1]! + lastDuration);
  requireMedia(end > presentation[presentation.length - 1]!, 'Invalid final presentation interval');
  return { decodeStart, decodeEnd, start, end, samples: decode.length };
}

export function parseFragment(prefix: Uint8Array, byteCount: number, streams: Stream[], final: boolean): Span[] {
  const file = new Reader(prefix);
  const header = fragmentHeader(file, byteCount);
  const moof = file.take(header.length).boxes(['mfhd', 'traf'], ['traf']);
  const mfhd = moof.one('mfhd');
  mfhd.full();
  mfhd.u32(); // Writers may restart mfhd numbering in each separate object.
  mfhd.done();
  const data = file.header(byteCount);
  requireMedia(data.type === 'mdat' && data.end === byteCount, 'Unexpected media payload extent');
  const tracks = moof.all('traf');
  requireMedia(tracks.length === streams.length, 'Wrong number of fragment tracks');
  const extents: Extent[] = [];
  const times = new Map<number, Span>();
  for (const track of tracks) {
    const traf = track.boxes(['tfhd', 'tfdt', 'trun', 'sgpd', 'sbgp'], ['trun']);
    const defaults = fragmentDefaults(traf.one('tfhd'), streams);
    const { id, kind } = defaults.stream;
    requireMedia(!times.has(id), 'Repeated fragment track');
    const tfdt = traf.one('tfdt');
    const decodeStart = tfdt.full(1).version ? tfdt.u64() : tfdt.u32();
    tfdt.done();
    const span = parseRuns(traf.all('trun'), defaults, decodeStart, header.start, extents, prefix, final);
    if (traf.optional('sgpd') || traf.optional('sbgp')) {
      requireMedia(kind === 'audio', 'Unexpected video sample group');
      checkRoll(traf.one('sgpd'), traf.one('sbgp'), span.samples);
    }
    times.set(id, span);
  }
  // Every payload byte belongs to one run, even in interleaved muxed media.
  let next = file.offset;
  for (const extent of extents.sort((a, b) => a.start - b.start)) {
    requireMedia(extent.start === next && extent.end <= byteCount, 'Overlapping or misplaced MP4 data');
    next = extent.end;
  }
  requireMedia(next === byteCount, 'Unaccounted MP4 payload');
  return streams.map((stream) => times.get(stream.id)!);
}
