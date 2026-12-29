import type { VideoTrack } from '@rezics/definitions/video';
import { Reader, requireMedia } from './binary.ts';
import { aacConfig, avcCodec } from './codecs.ts';

export type Stream = {
  id: number;
  scale: number;
  edit: number;
  defaults: { duration: number; size: number; flags: number };
  codec: string;
} & ({ kind: 'video'; width: number; height: number } | { kind: 'audio'; channels: number; sampleRate: number });

export function dimensions(track: VideoTrack, width: number, height: number) {
  requireMedia(
    width > 0 &&
      height > 0 &&
      width <= 8192 &&
      height <= 8192 &&
      width * height <= 40_000_000 &&
      (track.width === undefined || track.width === width) &&
      (track.height === undefined || track.height === height),
    'Unexpected media dimensions',
  );
}

function mediaHeader(box: Reader) {
  const { version } = box.full(1);
  box.skip(version ? 16 : 8);
  const scale = box.u32();
  requireMedia(scale > 0 && scale <= 1_000_000_000, 'Invalid MP4 timescale');
  requireMedia((version ? box.u64() : box.u32()) === 0, 'Expected fragmented MP4 with zero duration');
  return scale;
}

function trackHeader(box: Reader) {
  const { version, flags } = box.full(1, 15);
  // A selectable alternate language can be present without being the default.
  requireMedia(flags & 2, 'MP4 track excluded from movie');
  box.skip(version ? 16 : 8);
  const id = box.u32();
  box.skip(4);
  requireMedia(id > 0 && (version ? box.u64() : box.u32()) === 0, 'Invalid fragmented track header');
  box.skip(16);
  for (const value of [65536, 0, 0, 0, 65536, 0, 0, 0, 1 << 30]) {
    requireMedia(box.u32() === value, 'Unsupported MP4 track transform');
  }
  const width = box.u32() / 65536;
  const height = box.u32() / 65536;
  box.done();
  return { id, width, height };
}

function editOffset(edts: Reader | undefined) {
  if (!edts) return 0;
  const list = edts.box('elst');
  edts.done();
  const { version } = list.full(1);
  requireMedia(list.u32() === 1 && (version ? list.u64() : list.u32()) === 0, 'Unsupported MP4 edit list');
  const edit = version ? list.u64() : list.i32();
  requireMedia(edit >= 0 && list.u32() === 65536, 'Unsupported MP4 edit');
  list.done();
  return edit;
}

function localReference(dinf: Reader) {
  const dref = dinf.box('dref');
  dinf.done();
  dref.full();
  requireMedia(dref.u32() === 1, 'Expected one data reference');
  const url = dref.box('url ');
  dref.done();
  requireMedia(url.full(0, 1).flags === 1, 'External MP4 data reference');
  url.done();
}

function sampleEntry(stbl: Reader, video: boolean) {
  const tables = stbl.boxes(['stsd', 'stts', 'stsc', 'stsz', 'stco', 'co64']);
  const offsets = tables.optional('co64') ?? tables.one('stco');
  requireMedia(!(tables.optional('co64') && tables.optional('stco')), 'Duplicate MP4 offset table');
  const sizes = tables.one('stsz');
  for (const table of [tables.one('stts'), tables.one('stsc'), offsets, sizes]) {
    table.full();
    if (table === sizes) table.u32();
    requireMedia(table.u32() === 0, 'Samples in MP4 initialization');
    table.done();
  }
  const description = tables.one('stsd');
  description.full();
  requireMedia(description.u32() === 1, 'Expected one MP4 sample description');
  const entry = description.box(video ? 'avc1' : 'mp4a');
  description.done();
  entry.skip(6);
  requireMedia(entry.u16() === 1, 'Unexpected MP4 data reference');
  return entry;
}

function parseTrack(trak: Reader, plan: VideoTrack, defaults: Map<number, Stream['defaults']>): Stream {
  const track = trak.boxes(['tkhd', 'edts', 'mdia', 'udta']);
  track.optional('udta')?.boxes(['name']);
  const { id, width, height } = trackHeader(track.one('tkhd'));
  const trex = defaults.get(id);
  requireMedia(trex, 'Missing or reused MP4 track defaults');
  defaults.delete(id);
  const media = track.one('mdia').boxes(['mdhd', 'hdlr', 'minf', 'elng']);
  const mdhd = media.one('mdhd');
  const scale = mediaHeader(mdhd);
  mdhd.skip(4);
  mdhd.done();
  const stream = { id, scale, defaults: trex, edit: editOffset(track.optional('edts')) };
  const handler = media.one('hdlr');
  handler.full();
  handler.skip(4);
  const type = handler.type();
  handler.skip(12);
  requireMedia(type === 'vide' || type === 'soun', 'Unsupported MP4 handler');
  const video = type === 'vide';
  const header = video ? 'vmhd' : 'smhd';
  const info = media.one('minf').boxes([header, 'dinf', 'stbl']);
  const mediaInfo = info.one(header);
  mediaInfo.full(0, video ? 1 : 0);
  mediaInfo.skip(video ? 8 : 4);
  mediaInfo.done();
  localReference(info.one('dinf'));
  const entry = sampleEntry(info.one('stbl'), video);
  if (video) {
    dimensions(plan, width, height);
    return { ...stream, kind: 'video', width, height, codec: avcCodec(entry, width, height) };
  }
  requireMedia(!width && !height, 'Audio track has video dimensions');
  return { ...stream, kind: 'audio', ...aacConfig(entry), codec: 'mp4a.40.2' };
}

export function parseInit(bytes: Uint8Array, plan: VideoTrack): Stream[] {
  const file = new Reader(bytes);
  const brands = file.box('ftyp');
  requireMedia(brands.left <= 256, 'Too many MP4 brands');
  let compatible = /^iso[6-9]$/.test(brands.type());
  brands.u32();
  while (brands.left) compatible = /^iso[6-9]$/.test(brands.type()) || compatible;
  requireMedia(compatible, 'Expected ISO 6 compatible MP4');
  const moov = file.box('moov');
  file.done();
  const movie = moov.box('mvhd');
  mediaHeader(movie);
  movie.skip(80);
  movie.done();
  const tracks = [moov.box('trak')];
  if (plan.kind === 'muxed') tracks.push(moov.box('trak'));
  const trex = moov.box('mvex').boxes(['trex'], ['trex']).all('trex');
  moov.boxes(['udta']);
  requireMedia(tracks.length === trex.length, 'Wrong MP4 track count');
  const defaults = new Map<number, Stream['defaults']>();
  for (const box of trex) {
    box.full();
    const id = box.u32();
    requireMedia(!defaults.has(id) && box.u32() === 1, 'Invalid MP4 track defaults');
    defaults.set(id, { duration: box.u32(), size: box.u32(), flags: box.u32() });
    box.done();
  }
  const streams = tracks.map((trak) => parseTrack(trak, plan, defaults));
  requireMedia(
    streams.some((s) => s.kind === 'video') === (plan.kind !== 'audio') &&
      streams.some((s) => s.kind === 'audio') === (plan.kind !== 'video'),
    'MP4 track types disagree with plan',
  );
  return streams;
}
