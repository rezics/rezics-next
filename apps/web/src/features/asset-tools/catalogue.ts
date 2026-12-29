import { Box, Images, Sparkles, AudioLines } from 'lucide-react';
import { m } from '../../paraglide/messages.js';

export const tools = {
  model: { label: m.asset_tool_model, icon: Box, extensions: ['glb', 'gltf', 'obj', 'stl', 'ply'] },
  particles: { label: m.asset_tool_particles, icon: Sparkles, extensions: ['json'] },
  image: { label: m.asset_tool_image, icon: Images, extensions: ['png', 'jpg', 'jpeg', 'webp', 'avif', 'gif', 'bmp'] },
  audio: {
    label: m.asset_tool_audio,
    icon: AudioLines,
    extensions: ['wav', 'mp3', 'ogg', 'oga', 'opus', 'flac', 'm4a', 'aac', 'webm'],
  },
} as const;
export type Tool = keyof typeof tools;
export const toolNames = Object.keys(tools) as Tool[];

export type Settings = Partial<
  Record<'spriteColumns' | 'spriteRows' | 'frameRate' | 'emissionRate' | 'maxParticles' | 'particleLifetime', number>
>;

export function acceptsFile(tool: Tool, file: Pick<File, 'name' | 'size'>) {
  return (
    file.size > 0 &&
    file.size <= (tool === 'particles' ? 65536 : 32 * 1024 ** 2) &&
    tools[tool].extensions.some((extension) => file.name.toLowerCase().endsWith('.' + extension))
  );
}

/** Pane B can hold a reference image beside a model, in either order. */
export function comparisonTools(tool: Tool): readonly Tool[] {
  return tool === 'image' || tool === 'model' ? ['image', 'model'] : [tool];
}

/** Prefer self-contained formats. JSON alone does not identify a particle profile. */
export function previewTool(file: Pick<File, 'name' | 'size'>) {
  return toolNames.find((tool) => tool !== 'particles' && acceptsFile(tool, file));
}

export function toolHref(locale: string, tool: Tool) {
  return '/' + encodeURIComponent(locale) + '/catalogue/tools?tool=' + tool;
}
