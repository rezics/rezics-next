import { readReaderMapResponse } from '@rezics/narrata/reader-map';
import { Button } from '@rezics/ui/shadcn/button';
import { useEffect, useState } from 'react';
import type { NarrataLanguage } from './book';
import { revealedNarrataMap } from './map-content';
import NarrataMap from './map/narrata-map';
import type { NarrataReaderClient } from './reader-client';
import type { NarrataReaderCopy } from './reader-copy';

export default function RevealedRoute({
  api,
  artifact,
  cursor,
  currentNode,
  language,
  copy,
}: {
  api: NarrataReaderClient;
  artifact: string;
  cursor: string;
  currentNode: string | undefined;
  language: NarrataLanguage;
  copy: NarrataReaderCopy;
}) {
  const [result, setResult] = useState<{
    model: Awaited<ReturnType<typeof revealedNarrataMap>>;
    incomplete: boolean;
  }>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    setFailed(false);
    void (async () => {
      const map = await readReaderMapResponse(await api.confirmedMap(artifact, cursor, language), {
        artifactId: artifact,
        cursor,
      });
      if (!live) return;
      const model = await revealedNarrataMap(api, map, language, currentNode, copy);
      if (live) setResult({ model, incomplete: map.sources.some((source) => !source.complete) });
    })().catch(() => {
      if (live) setFailed(true);
    });
    return () => {
      live = false;
    };
  }, [api, artifact, cursor, currentNode, language, copy, attempt]);
  if (failed)
    return (
      <div className="grid justify-items-start gap-2" role="alert">
        <p>{copy.mapUnavailable}</p>
        <Button className="ui-control" type="button" variant="outline" onClick={() => setAttempt((value) => value + 1)}>
          {copy.messages.retry}
        </Button>
      </div>
    );
  if (!result) return <p role="status">{copy.loadingMap}</p>;
  return (
    <>
      {result.incomplete ? <p role="status">{copy.incomplete}</p> : null}
      <NarrataMap
        currentNode={currentNode}
        label={copy.route}
        {...result.model}
        scope={cursor}
        labels={copy.mapLabels}
      />
    </>
  );
}
