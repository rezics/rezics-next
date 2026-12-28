import {
  prepareManuscriptPassage,
  readManuscriptSource,
  type IntakeSelection,
  type ManuscriptSource,
} from './manuscript-intake';

let source: ManuscriptSource | undefined;
globalThis.addEventListener(
  'message',
  async ({ data }: MessageEvent<{ file: File } | { id: number; selection: IntakeSelection }>) => {
    if ('file' in data) {
      const result = await readManuscriptSource(data.file);
      if (typeof result !== 'string') source = result;
      globalThis.postMessage({ source: result });
    } else if (source) {
      globalThis.postMessage({ id: data.id, draft: prepareManuscriptPassage(source, data.selection) });
    }
  },
);
