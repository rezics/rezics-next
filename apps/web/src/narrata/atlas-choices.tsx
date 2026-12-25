import type { ReaderMapV1 } from '@rezics/narrata/reader-map';
import { useEffect, useState, type ReactNode } from 'react';
import { AtlasDisclosureProvider } from '../atlas/disclosure';
import type { NarrataLanguage } from './book';
import type { NarrataReaderClient } from './reader-client';

function takenOptions(map: ReaderMapV1): ReadonlySet<string> {
  // A frontier lists available options. Only edges describe choices actually taken.
  return new Set(map.edges.flatMap(({ option }) => (option ? [option] : [])));
}

/** A saved cursor owns one lazy read, shared by all visible Atlas blocks in that passage. */
export function confirmedChoices(
  api: Pick<NarrataReaderClient, 'confirmedMap'>,
  artifact: string,
  cursor: string,
  language: NarrataLanguage,
) {
  let pending: Promise<ReadonlySet<string>> | undefined;
  async function read() {
    const [{ readReaderMapResponse }, response] = await Promise.all([
      import('@rezics/narrata/reader-map'),
      api.confirmedMap(artifact, cursor, language),
    ]);
    return takenOptions(await readReaderMapResponse(response, { artifactId: artifact, cursor }));
  }
  return {
    artifact,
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
