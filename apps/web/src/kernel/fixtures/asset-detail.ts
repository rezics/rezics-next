import type { CatalogueEntry } from './zone-catalogue';

export const assetSubject = (n: number) => '0193cb00-0003-7000-8000-' + String(8000 + n).padStart(12, '0');

function named(n: number, type: string, title: string, description: string): CatalogueEntry {
  return { id: assetSubject(n), type, labels: { en: title }, descriptions: { en: description } };
}

const creators = [
  named(401, 'schema:Organization', 'Headland Works', 'Harbor props, environments and surface materials.'),
  named(402, 'schema:Organization', 'Tideline Audio', 'Foley, instruments and field recordings.'),
  named(403, 'schema:Organization', 'Cloud Atlas', 'Illustrations, lettering and animation.'),
  named(404, 'schema:Organization', 'North Shore Studio', 'Seamless materials and surface scans.'),
  named(405, 'schema:Organization', 'Cinder Works', 'Lighting and particle effects.'),
];
const tools = [
  named(411, 'schema:SoftwareApplication', 'Blender', '3D content creation suite.'),
  named(412, 'schema:SoftwareApplication', 'Unity', 'Game engine.'),
  named(413, 'schema:SoftwareApplication', 'Krita', 'Digital painting application.'),
  named(414, 'schema:SoftwareApplication', 'REAPER', 'Audio editor.'),
  named(415, 'schema:SoftwareApplication', 'Ableton Live', 'Digital audio workstation.'),
  named(416, 'schema:SoftwareApplication', 'Unreal Engine', 'Game engine.'),
  named(417, 'schema:SoftwareApplication', 'Godot', 'Game engine.'),
  named(418, 'schema:SoftwareApplication', 'Photoshop', 'Image editor.'),
];

const studioByKind: Record<string, number> = {
  audio: 402,
  art: 403,
  font: 403,
  map: 403,
  sprite: 403,
  texture: 404,
  vfx: 405,
};

export function assetCredit(kind: string) {
  return { 'schema:author': [assetSubject(studioByKind[kind] ?? 401)] };
}

// Compatibility and file links belong to this export, including when labels and version numbers coincide.
const exportsByFormat: Record<string, number[]> = {
  GLB: [411, 412],
  FBX: [416],
  WAV: [414, 415, 412, 416, 417],
  PNG: [413, 418],
  SVG: [413, 417],
  UNITY: [412],
  BLEND: [411],
  PSD: [418, 413],
  'model/gltf+json': [411, 412],
};

export const assetLicense = (format: string) =>
  format === 'WAV'
    ? {
        'rezics:licenseName': 'CC0',
        'schema:license': 'https://creativecommons.org/publicdomain/zero/1.0/',
      }
    : {
        'rezics:licenseName': 'CC BY 4.0',
        'schema:license': 'https://creativecommons.org/licenses/by/4.0/',
      };

export function assetVersionRelations(n: number, format: string) {
  const compatible = exportsByFormat[format];
  return {
    'rezics:hasFile': [assetSubject(n + 500)],
    ...(compatible ? { 'rezics:compatibleWith': compatible.map(assetSubject) } : {}),
  };
}

// A file record documents the named export. It carries neither a download nor any entitlement.
export function assetSupportEntries(assets: CatalogueEntry[]) {
  const files = assets.flatMap((entry): CatalogueEntry[] => {
    const format = entry.values?.['schema:encodingFormat'];
    const version = entry.values?.['rezics:versionLabel'];
    if (!format || !version) return [];
    const extension = format === 'model/gltf+json' ? 'gltf' : format.toLowerCase();
    return (entry.items?.['rezics:hasFile'] ?? []).map((id) => ({
      id,
      type: 'schema:MediaObject',
      labels: { en: entry.labels.en + ' ' + version + '.' + extension },
      descriptions: { en: format + ' export of ' + entry.labels.en + ' ' + version + '.' },
      values: { 'schema:encodingFormat': format },
    }));
  });
  return [...creators, ...tools, ...files];
}
