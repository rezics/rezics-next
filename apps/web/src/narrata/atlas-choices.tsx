import type { ReactNode } from 'react';
import { AtlasDisclosureProvider, type AtlasChoiceSource } from '../atlas/disclosure';
import type { Timeline } from './session';

export function confirmedChoices(timeline: Timeline): AtlasChoiceSource {
  return { read: (keys, signal) => timeline.confirmed(keys, signal) };
}

export function StoryAtlasDisclosure({
  source,
  children,
}: {
  source: AtlasChoiceSource | undefined;
  children: ReactNode;
}) {
  return <AtlasDisclosureProvider value={{ source, inPassage: true }}>{children}</AtlasDisclosureProvider>;
}
