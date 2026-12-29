import type { AssetKind } from './catalogue';

export const seed = 191;
export function numberFor(slug: string) {
  let value = seed;
  for (const c of slug) value = Math.imul(value ^ c.charCodeAt(0), 16777619);
  return value >>> 0;
}

// Match the small configured Zone where it names the same Subject. Keep the full
// catalogue out of the shared Kernel story fixture and the latter out of this preview.
const knownSubjects: Record<string, number> = {
  'harbor-lantern': 1,
  'sea-wall': 2,
  'ember-trail': 14,
  'harbor-lantern-GLB': 101,
  'harbor-lantern-FBX': 102,
  'sea-wall-PNG': 103,
  headland: 401,
  tideline: 402,
  'north-shore': 404,
  cinder: 405,
  blender: 411,
  unity: 412,
  krita: 413,
  reaper: 414,
  'ableton-live': 415,
  'unreal-engine': 416,
  godot: 417,
  photoshop: 418,
};

export function assetSubject(key: string, group = 1) {
  const number = knownSubjects[key];
  if (number) return '0193cb00-0003-7000-8000-' + String(number + 8000).padStart(12, '0');
  return '0193a551-' + String(group).padStart(4, '0') + '-7000-8000-' + String(numberFor(key)).padStart(12, '0');
}

export const licenses = [
  { id: 'cc0', label: 'CC0' },
  { id: 'cc-by', label: 'CC BY 4.0' },
  { id: 'cc-by-sa', label: 'CC BY-SA 4.0' },
  { id: 'cc-by-nc', label: 'CC BY-NC 4.0' },
  { id: 'ofl', label: 'OFL 1.1' },
];

const tools = {
  blender: 'Blender',
  'unreal-engine': 'Unreal Engine',
  unity: 'Unity',
  godot: 'Godot',
  maya: 'Maya',
  houdini: 'Houdini',
  krita: 'Krita',
  photoshop: 'Photoshop',
  'ableton-live': 'Ableton Live',
  reaper: 'REAPER',
};
export const channels = Object.entries(tools).map(([id, label]) => ({ id, label, subjectId: assetSubject(id, 3) }));

const compatibility = {
  GLB: ['blender', 'godot', 'unity', 'unreal-engine'],
  FBX: ['unreal-engine', 'unity', 'maya', 'blender', 'houdini'],
  OBJ: ['blender', 'maya', 'unity', 'houdini'],
  BLEND: ['blender'],
  USD: ['houdini', 'maya', 'unreal-engine', 'blender'],
  UNITY: ['unity'],
  UE: ['unreal-engine'],
  TSCN: ['godot'],
  PNG: ['krita', 'photoshop', 'unity', 'unreal-engine', 'godot', 'blender'],
  TIFF: ['photoshop', 'krita', 'blender'],
  PSD: ['photoshop', 'krita'],
  KRA: ['krita'],
  SVG: ['krita', 'godot'],
  TTF: ['krita', 'photoshop', 'godot', 'unity'],
  OTF: ['photoshop', 'krita', 'godot'],
  WAV: ['reaper', 'ableton-live', 'unity', 'unreal-engine', 'godot'],
  FLAC: ['reaper', 'ableton-live'],
  OGG: ['godot', 'unity', 'reaper'],
} satisfies Record<string, (keyof typeof tools)[]>;
export type Format = keyof typeof compatibility;

const formatsByKind: Record<AssetKind, Format[]> = {
  model: ['GLB', 'FBX', 'BLEND', 'OBJ', 'USD'],
  prefab: ['UNITY', 'UE', 'TSCN'],
  material: ['BLEND', 'UNITY', 'UE'],
  texture: ['PNG', 'TIFF', 'PSD'],
  shader: ['BLEND', 'UNITY', 'UE'],
  scene: ['BLEND', 'UE', 'UNITY', 'TSCN'],
  map: ['SVG', 'PNG', 'PSD'],
  audio: ['WAV', 'FLAC', 'OGG'],
  voice: ['WAV', 'OGG', 'FLAC'],
  art: ['PSD', 'KRA', 'PNG'],
  vfx: ['PNG', 'UNITY', 'UE'],
  animation: ['FBX', 'GLB', 'BLEND'],
  rig: ['FBX', 'BLEND'],
  sprite: ['PNG', 'PSD', 'KRA'],
  icon: ['SVG', 'PNG'],
  ui: ['PSD', 'SVG', 'PNG'],
  font: ['OTF', 'TTF'],
};

export type AssetVersion = {
  id: string;
  label: string;
  format: string;
  channels: string[];
  license: string;
  size: number;
};

const exportChannels: Record<string, (keyof typeof tools)[]> = {
  'harbor-lantern-GLB': ['blender', 'unity'],
  'harbor-lantern-FBX': ['unreal-engine'],
  'sea-wall-PNG': ['krita', 'photoshop'],
  'brass-chime-WAV': ['reaper', 'ableton-live', 'unity', 'unreal-engine', 'godot'],
  'quay-cottage-FBX': ['unity', 'unreal-engine'],
  'waves-and-horn-WAV': ['unity', 'unreal-engine', 'reaper'],
  'moon-moth-PNG': ['krita', 'godot'],
  'ember-trail-PNG': ['photoshop', 'unity', 'unreal-engine'],
  'twin-sail-GLB': ['blender', 'unity'],
  'twin-sail-FBX': ['unreal-engine'],
};

export function editionsFor(id: string, kind: AssetKind, files?: Format[], terms?: string): AssetVersion[] {
  const number = numberFor(id);
  const formats = formatsByKind[kind];
  const first = number % formats.length;
  const chosen =
    files ??
    Array.from(
      { length: 1 + ((number >>> 7) % Math.min(3, formats.length)) },
      (_, i) => formats[(first + i) % formats.length]!,
    );
  const license = terms ?? (kind === 'font' ? 'ofl' : licenses[(number >>> 13) % 4]!.id);
  const version = 1 + ((number >>> 17) % 3);
  const size = kind === 'scene' ? 400_000_000 : ['font', 'icon'].includes(kind) ? 400_000 : 16_000_000;
  return chosen.map((format, i) => {
    const key = id + '-' + format;
    const file = numberFor(key);
    const allowed = compatibility[format];
    const label =
      id === 'harbor-lantern'
        ? '1.2'
        : id === 'brass-chime'
          ? '1.0'
          : id === 'sea-wall'
            ? '2.0'
            : version + '.' + (((number >>> 21) % 5) + chosen.length - i - 1);
    return {
      id: assetSubject(key),
      label,
      format,
      channels:
        exportChannels[key] ??
        Array.from({ length: 1 + ((file >>> 9) % allowed.length) }, (_, i) => allowed[(file + i) % allowed.length]!),
      license: i === 0 || terms || kind === 'font' || file % 7 !== 0 ? license : 'cc-by',
      size: id === 'brass-chime' ? 768_044 : id === 'moon-moth' ? 9_312 : 20_000 + (file % size),
    };
  });
}
