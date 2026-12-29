import { m } from '../../paraglide/messages.js';

export const browseAssetKinds = ['model', 'sprite', 'animation', 'material', 'vfx', 'ui', 'audio'] as const;

const labels = new Map([
  ['animation', m.rw_catalogue_code_animation],
  ['application', m.rw_catalogue_code_application],
  ['art', m.rw_catalogue_code_art],
  ['asset-pack', m.rw_catalogue_code_asset_pack],
  ['audio', m.rw_catalogue_code_audio],
  ['costume', m.rw_catalogue_code_costume],
  ['dlc', m.rw_catalogue_code_dlc],
  ['equipment', m.rw_catalogue_code_equipment],
  ['font', m.rw_catalogue_code_font],
  ['icon', m.rw_catalogue_code_icon],
  ['item', m.rw_catalogue_code_item],
  ['language-pack', m.rw_catalogue_code_language_pack],
  ['level', m.rw_catalogue_code_level],
  ['library', m.rw_catalogue_code_library],
  ['location', m.rw_catalogue_code_location],
  ['map', m.rw_catalogue_code_map],
  ['material', m.rw_catalogue_code_material],
  ['mechanic', m.rw_catalogue_code_mechanic],
  ['mod', m.rw_catalogue_code_mod],
  ['model', m.rw_catalogue_code_model],
  ['modpack', m.rw_catalogue_code_modpack],
  ['other', m.rw_catalogue_code_other],
  ['patch', m.rw_catalogue_code_patch],
  ['plugin', m.rw_catalogue_code_plugin],
  ['prefab', m.rw_catalogue_code_prefab],
  ['quest', m.rw_catalogue_code_quest],
  ['resource-pack', m.rw_catalogue_code_resource_pack],
  ['rig', m.rw_catalogue_code_rig],
  ['runtime', m.rw_catalogue_code_runtime],
  ['scene', m.rw_catalogue_code_scene],
  ['script', m.rw_catalogue_code_script],
  ['shader', m.rw_catalogue_code_shader],
  ['shader-pack', m.rw_catalogue_code_shader_pack],
  ['skill', m.rw_catalogue_code_skill],
  ['sprite', m.rw_catalogue_code_sprite],
  ['texture', m.rw_catalogue_code_texture],
  ['ui', m.rw_catalogue_code_ui],
  ['vfx', m.rw_catalogue_code_vfx],
  ['video', m.rw_catalogue_code_video],
  ['voice', m.rw_catalogue_code_voice],
]);

export function assetCodeLabel(code: string, locale: string): string {
  return labels.get(code)?.({}, { locale: locale as never }) ?? code;
}

const formats = new Map([
  ['model/gltf-binary', 'GLB (glTF)'],
  ['model/gltf+json', 'glTF'],
  ['image/png', 'PNG'],
]);

export function assetFormatName(value: string) {
  return formats.get(value);
}

export function assetFormatLabel(value: string): string {
  const name = assetFormatName(value);
  return name ? name + ' · ' + value : value;
}

export function assetValueLabel(property: string, value: string, locale: string) {
  if (property === 'schema:encodingFormat' && formats.has(value)) return assetFormatLabel(value);
  if (['rezics:assetKind', 'rezics:elementKind', 'rezics:packageKind'].includes(property)) {
    return assetCodeLabel(value, locale);
  }
}

/** Read a finite code choice from the active release. Leave more complex string patterns editable as text. */
export function assetCodeOptions(property: string, pattern: unknown): string[] {
  if (!['rezics:assetKind', 'rezics:packageKind', 'rezics:elementKind'].includes(property)) return [];
  return releasedCodeOptions(pattern);
}

export function releasedCodeOptions(pattern: unknown): string[] {
  if (typeof pattern !== 'string' || !pattern.startsWith('^(') || !pattern.endsWith(')$')) return [];
  const codes = pattern.slice(2, -2).split('|');
  return codes.length <= 64 && codes.every((code) => /^[a-z][a-z0-9_-]{0,63}$/.test(code)) ? [...new Set(codes)] : [];
}
