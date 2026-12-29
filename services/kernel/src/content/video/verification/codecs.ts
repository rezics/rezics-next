import { Reader, requireMedia, VideoVerificationError } from './binary.ts';

// Read only through the coded dimensions and crop of the SPS. Limit both the
// parameter-set bytes and each variable-length code, even in a malformed init.
function parameterBits(nal: Reader) {
  requireMedia(nal.left > 0 && nal.left <= 4096, 'Invalid AVC parameter set length');
  let bits = 0;
  let value = 0;
  let zeros = 0;
  function bit() {
    if (!bits) {
      value = nal.u8();
      if (zeros === 2 && value === 3) {
        value = nal.u8();
        requireMedia(value <= 3, 'Invalid AVC escape');
        zeros = 0;
      }
      zeros = value ? 0 : zeros + 1;
      bits = 8;
    }
    return (value >> --bits) & 1;
  }
  function code() {
    let length = 0;
    while (!bit()) requireMedia(++length <= 24, 'Invalid AVC parameter code');
    let n = 1;
    while (length-- > 0) n = 2 * n + bit();
    return n - 1;
  }
  return { bit, code };
}

function sequence(sps: Reader, profile: number, compatibility: number, level: number, width: number, height: number) {
  requireMedia(
    sps.u8() === profile && sps.u8() === compatibility && sps.u8() === level,
    'Inconsistent AVC parameter set',
  );
  const { bit, code } = parameterBits(sps);
  const id = code();
  requireMedia(id < 32, 'Invalid AVC sequence number');
  if (profile === 100) {
    requireMedia(code() === 1 && !code() && !code() && !bit() && !bit(), 'Expected 8-bit 4:2:0 AVC');
  }
  requireMedia(code() <= 12, 'Unsupported AVC frame number');
  const order = code();
  requireMedia(order <= 2, 'Invalid AVC picture order');
  if (order === 0) requireMedia(code() <= 12, 'Unsupported AVC picture order');
  if (order === 1) {
    bit();
    code();
    code();
    const offsets = code();
    requireMedia(offsets <= 255, 'Too many AVC picture offsets');
    for (let i = 0; i < offsets; i++) code();
  }
  requireMedia(code() <= 16, 'Too many AVC reference frames');
  bit();
  const codedWidth = 16 * (code() + 1);
  const codedHeight = 16 * (code() + 1);
  requireMedia(bit(), 'Interlaced AVC is unsupported');
  bit();
  const cropped = bit();
  const cropWidth = cropped ? 2 * (code() + code()) : 0;
  const cropHeight = cropped ? 2 * (code() + code()) : 0;
  requireMedia(
    codedWidth <= 8192 &&
      codedHeight <= 8192 &&
      codedWidth * codedHeight <= 40_000_000 &&
      codedWidth - cropWidth === width &&
      codedHeight - cropHeight === height,
    'AVC sequence and sample dimensions disagree',
  );
  return id;
}

function parameterSet(config: Reader, type: number) {
  const nal = config.take(config.u16());
  const header = nal.u8();
  requireMedia((header & 0x9f) === type && header & 0x60, 'Invalid AVC parameter set');
  return nal;
}

export function avcCodec(entry: Reader, width: number, height: number) {
  entry.skip(16);
  requireMedia(entry.u16() === width && entry.u16() === height, 'Unexpected AVC dimensions');
  entry.skip(50);
  const boxes = entry.boxes(['avcC', 'btrt', 'pasp', 'colr']);
  const aspect = boxes.optional('pasp');
  if (aspect) {
    const horizontal = aspect.u32();
    requireMedia(horizontal > 0 && horizontal === aspect.u32(), 'Expected square pixels');
    aspect.done();
  }
  const color = boxes.optional('colr');
  if (color) {
    const type = color.type();
    requireMedia(type === 'nclx' || type === 'nclc', 'Unsupported color profile');
    color.u16();
    requireMedia(![16, 18].includes(color.u16()), 'HDR transfer is unsupported');
    color.u16();
    if (type === 'nclx') color.u8();
    color.done();
  }
  const config = boxes.one('avcC');
  requireMedia(config.u8() === 1, 'Invalid avcC version');
  const profile = config.u8();
  const compatibility = config.u8();
  const level = config.u8();
  requireMedia(
    [66, 77, 100].includes(profile) && !(compatibility & 3) && level >= 10 && level <= 62 && config.u8() === 0xff,
    'Unsupported AVC profile, level or NAL size',
  );
  const sequences = new Set<number>();
  const count = config.u8();
  requireMedia((count & 0xe0) === 0xe0 && (count & 31) > 0, 'Missing AVC sequence');
  for (let i = 0; i < (count & 31); i++) {
    const id = sequence(parameterSet(config, 7), profile, compatibility, level, width, height);
    requireMedia(!sequences.has(id), 'Duplicate AVC sequence');
    sequences.add(id);
  }
  const pictures = config.u8();
  requireMedia(pictures > 0, 'Missing AVC picture parameters');
  for (let i = 0; i < pictures; i++) {
    const { code } = parameterBits(parameterSet(config, 8));
    requireMedia(code() <= 255 && sequences.has(code()), 'Unknown AVC picture sequence');
  }
  if (config.left) {
    requireMedia(profile === 100 && config.u32() === 0xfdf8f800, 'Unsupported AVC extensions');
  }
  config.done();
  return 'avc1.' + [profile, compatibility, level].map((n) => n.toString(16).padStart(2, '0')).join('');
}

// MPEG-4 descriptor sizes use one to four groups of seven bits, including
// fixed-width encodings with leading zero groups.
function descriptor(input: Reader, tag: number) {
  requireMedia(input.u8() === tag, 'Missing AAC descriptor');
  let length = 0;
  for (let i = 0; i < 4; i++) {
    const next = input.u8();
    length = 128 * length + (next & 127);
    if (!(next & 128)) return input.take(length);
  }
  throw new VideoVerificationError('Invalid AAC descriptor length');
}

export function aacConfig(entry: Reader) {
  requireMedia(entry.u16() === 0, 'Unsupported audio sample entry version');
  entry.skip(6);
  const declared = entry.u16();
  requireMedia(entry.u16() === 16 && !entry.u32(), 'Unsupported AAC sample entry');
  const rate = entry.u32() / 65536;
  const esds = entry.boxes(['esds', 'btrt']).one('esds');
  esds.full();
  const es = descriptor(esds, 3);
  esds.done();
  es.u16();
  requireMedia(!(es.u8() & 0xe0), 'External or dependent audio stream');
  const decoder = descriptor(es, 4);
  requireMedia(decoder.u8() === 0x40 && decoder.u8() === 0x15, 'Expected MPEG-4 audio');
  decoder.skip(11);
  const config = descriptor(decoder, 5);
  decoder.done();
  const asc = config.u16();
  const channels = (asc >> 3) & 15;
  const rates = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
  requireMedia(
    asc >> 11 === 2 &&
      rates[(asc >> 7) & 15] === rate &&
      !(asc & 7) &&
      (channels === 1 || channels === 2) &&
      (declared === channels || declared === 2),
    'Expected mono or stereo AAC-LC',
  );
  // Some writers explicitly signal that the optional SBR extension is absent.
  if (config.left) requireMedia(config.u16() === 0x56e5 && !config.u8(), 'Unsupported AAC extension');
  config.done();
  if (es.left) {
    const sync = descriptor(es, 6);
    requireMedia(sync.u8() === 2, 'Unexpected AAC sync configuration');
    sync.done();
  }
  es.done();
  return { channels, sampleRate: rate };
}
