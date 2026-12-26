import { useEffect, useState, type ReactNode } from 'react';
import { AtlasDisclosureProvider } from '../atlas/disclosure';
import type { Timeline } from './session';

/** Only decisions on the confirmed ancestry count, never visible options or another branch. */
export function confirmedChoices(timeline: Timeline) {
  let pending: Promise<ReadonlySet<string>> | undefined;
  async function read() {
    const selected = new Set<string>();
    for await (const { visit } of timeline.path()) for (const id of visit.selected) selected.add(id);
    return selected;
  }
  return {
    read() {
      pending ??= read().catch(() => {
        pending = undefined;
        return new Set<string>();
      });
      return pending;
    },
  };
}

export type ConfirmedChoices = ReturnType<typeof confirmedChoices>;
export function StoryAtlasDisclosure({
  source,
  children,
}: {
  source: ConfirmedChoices | undefined;
  children: ReactNode;
}) {
  const [loaded, setLoaded] = useState<{ source: ConfirmedChoices; choices: ReadonlySet<string> }>();
  useEffect(() => {
    if (!source) return;
    let live = true;
    void source.read().then((choices) => {
      if (live) setLoaded({ source, choices });
    });
    return () => {
      live = false;
    };
  }, [source]);
  const choices = loaded && loaded.source === source ? loaded.choices : undefined;
  return <AtlasDisclosureProvider value={{ choices }}>{children}</AtlasDisclosureProvider>;
}
