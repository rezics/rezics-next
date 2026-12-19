import { readConversations } from '@rezics/conversation-export';

// The Studio form accepts a single transcript. Keep the original binary files out of the authoring state.
self.onmessage = async ({ data }: MessageEvent<File[]>) => {
  try {
    const { items, warnings } = await readConversations(data);
    self.postMessage({
      items: items.map(({ conversation, warnings, media }) => ({
        conversation,
        warning: !!warnings.length || !!media?.length,
      })),
      warning: !!warnings.length,
    });
  } catch {
    self.postMessage({ items: [], warning: true });
  }
};
