import { buildInteractiveWeb, InteractiveWebError, type InteractiveWebPackage } from '@rezics/interactive-web';
import { buildInput, type Workspace } from './source';

export type BuildResult = { build: InteractiveWebPackage } | { error: string };

// Parse the author's files as data. Only the separately launched renderer can execute a sealed version.
globalThis.onmessage = async ({ data }: MessageEvent<Workspace>) => {
  try {
    const build = await buildInteractiveWeb(buildInput(data));
    globalThis.postMessage({ build } satisfies BuildResult, { transfer: [build.source.buffer, build.output.buffer] });
  } catch (error) {
    globalThis.postMessage({ error: error instanceof InteractiveWebError ? error.message : '' } satisfies BuildResult);
  }
};
