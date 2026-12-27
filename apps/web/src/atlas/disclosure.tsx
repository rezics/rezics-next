import type { AtlasDefinition, AtlasWindow } from '@rezics/document/atlas';
import { createContext, useContext, useEffect, useMemo, useState } from 'react';

export type AtlasChoiceSource = {
  read(keys: ReadonlySet<string>, signal: AbortSignal): Promise<ReadonlySet<string>>;
};
type AtlasDisclosure = {
  chapter?: number | undefined;
  source?: AtlasChoiceSource | undefined;
  inPassage?: boolean;
};

// Reader hints only. The Atlas release and every source still require their own current read.
const Disclosure = createContext<AtlasDisclosure>({});
export const AtlasDisclosureProvider = Disclosure.Provider;

export function useAtlasDisclosure(definition: Pick<AtlasDefinition, 'sheets' | 'events'>) {
  const { chapter, source, inPassage } = useContext(Disclosure);
  const requested = useMemo(() => {
    if (!source) return;
    const keys = new Set<string>();
    function collect(item: AtlasWindow) {
      if (item.spoiler || !item.choice) return;
      if (item.chapter !== undefined && (chapter === undefined || chapter < item.chapter)) return;
      keys.add(item.choice);
    }
    for (const sheet of definition.sheets) {
      collect(sheet);
      sheet.bindings.forEach(collect);
    }
    definition.events.forEach(collect);
    return keys.size ? keys : undefined;
  }, [source, definition, chapter]);
  const [loaded, setLoaded] = useState<{ requested: ReadonlySet<string>; choices: ReadonlySet<string> }>();
  useEffect(() => {
    if (!source || !requested) return;
    const controller = new AbortController();
    void source.read(requested, controller.signal).then(
      (choices) => {
        if (!controller.signal.aborted) setLoaded({ requested, choices });
      },
      () => {}, // A failed hint leaves the manual reveal available.
    );
    return () => controller.abort();
  }, [source, requested]);
  return { chapter, inPassage, choices: loaded && loaded.requested === requested ? loaded.choices : undefined };
}
