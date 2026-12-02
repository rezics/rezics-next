import { useEffect, useState } from 'react';

type Metadata = { commit: string; builtAt: string };

export function BuildMetadata() {
  const [metadata, setMetadata] = useState<Metadata | null>();

  useEffect(() => {
    if (import.meta.env.DEV) return;
    const request = new AbortController();
    void fetch('./build.json', { signal: request.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`Could not load build metadata: ${response.status}`);
        return response.json() as Promise<Metadata>;
      })
      .then((build) =>
        setMetadata(typeof build?.commit === 'string' && typeof build.builtAt === 'string' ? build : null),
      )
      .catch(() => {
        if (!request.signal.aborted) setMetadata(null);
      });
    return () => request.abort();
  }, []);

  if (import.meta.env.DEV) return <p>Local preview from the current working tree.</p>;
  if (metadata === undefined) return <p>Loading build metadata…</p>;
  if (metadata === null) return <p>Build metadata is unavailable.</p>;
  return (
    <dl>
      <dt>Commit</dt>
      <dd>{metadata.commit}</dd>
      <dt>Built at</dt>
      <dd>{metadata.builtAt}</dd>
    </dl>
  );
}
