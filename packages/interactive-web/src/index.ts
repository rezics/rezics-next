import { archive, collectFiles, unpackInteractiveWeb, type SourceFile } from './archive.ts';
import { Assets } from './assets.ts';
import {
  describe,
  encoder,
  InteractiveWebError,
  MAX_INTERACTIVE_EXPANDED_BYTES,
  type InteractiveWebInput,
  type InteractiveWebPackage,
} from './contract.ts';
import { render, editorMode } from './render.ts';

export { unpackInteractiveWeb } from './archive.ts';
export {
  InteractiveWebError,
  MAX_INTERACTIVE_EXPANDED_BYTES,
  MAX_INTERACTIVE_FILES,
  MAX_INTERACTIVE_HASHES,
  MAX_INTERACTIVE_OUTPUT_BYTES,
  MAX_INTERACTIVE_PATH_BYTES,
  MAX_INTERACTIVE_SOURCE_BYTES,
  type InteractiveWebDigest,
  type InteractiveWebErrorCode,
  type InteractiveWebFile,
  type InteractiveWebInput,
  type InteractiveWebManifest,
  type InteractiveWebPackage,
} from './contract.ts';

function sources(input: InteractiveWebInput): SourceFile[] {
  if ('zip' in input) return unpackInteractiveWeb(input.zip);
  if ('files' in input) return collectFiles(input.files);
  const { html, css = '', js = '' } = input;
  if (html.length + css.length + js.length > MAX_INTERACTIVE_EXPANDED_BYTES) {
    throw new InteractiveWebError('limit_exceeded', 'index.html', 'Use at most 16 MiB of source.');
  }
  const files = [{ path: 'index.html', bytes: encoder.encode(html) }];
  if (css || js) {
    files.push(
      { path: 'editor.css', bytes: encoder.encode(css) },
      { path: 'editor.js', bytes: encoder.encode(js) },
      { path: 'rezics-editor.json', bytes: encoder.encode(editorMode) },
    );
  }
  return collectFiles(files);
}

/** Build exactly the same source archive, executable document and policy on the client and in Content. */
export async function buildInteractiveWeb(input: InteractiveWebInput): Promise<InteractiveWebPackage> {
  const files = sources(input);
  const assets = new Assets(files);
  const { output, scriptHashes, styleHashes } = await render(assets);
  const source = archive(files);
  const inventory = [];
  for (const file of assets.files)
    inventory.push({ path: file.path, mediaType: file.mediaType, ...(await describe(file.bytes)) });
  return {
    source,
    output,
    manifest: {
      version: 1,
      entry: 'index.html',
      source: await describe(source),
      output: await describe(output),
      files: inventory,
      scriptHashes,
      styleHashes,
    },
  };
}
