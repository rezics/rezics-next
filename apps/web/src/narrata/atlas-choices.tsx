import type { ReactNode } from 'react';
import { AtlasDisclosureProvider, type AtlasChoiceSource } from '../atlas/disclosure';
import type { Timeline } from './session';

/** Read only the confirmed parent chain. Never walk past the last required reveal or a retired passage. */
export function confirmedChoices(timeline: Timeline): AtlasChoiceSource {
  return {
    async read(keys, signal) {
      const missing = new Set(keys);
      const selected = new Set<string>();
      if (signal.aborted || !missing.size) return selected;
      for await (const { visit } of timeline.path()) {
        if (signal.aborted) break;
        for (const id of visit.selected) if (missing.delete(id)) selected.add(id);
        if (!missing.size) break;
      }
      return selected;
    },
  };
}

export function StoryAtlasDisclosure({
  source,
  children,
}: {
  source: AtlasChoiceSource | undefined;
  children: ReactNode;
}) {
  return <AtlasDisclosureProvider value={{ source }}>{children}</AtlasDisclosureProvider>;
}
