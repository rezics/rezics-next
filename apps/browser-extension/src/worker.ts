import { readConversations } from '@rezics/conversation-export';
import { bundle, type Job } from './bundle';

self.onmessage = async ({ data }: MessageEvent<Job>) => {
  try {
    const result =
      data.type === 'import'
        ? await readConversations(data.files, { provider: data.provider ?? 'auto' })
        : await bundle(data.items, data.format, data.media);
    postMessage({ result });
  } catch (error) {
    postMessage({ error: error instanceof Error ? error.message : 'Unable to process these files.' });
  }
};
