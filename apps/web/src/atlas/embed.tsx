import type { AtlasDetail, AtlasReference } from '@rezics/document/atlas';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { Pin, RefreshCw } from 'lucide-react';
import { atlasHref, useAtlasDetail } from './api';
import { matchesRelease, releaseQuery } from './embed-model';
import { AtlasReader } from './reader';

export function EmbedStatus({ remote, source }: { source?: boolean; remote: { status: string; retry: () => void } }) {
  if (remote.status === 'loading' || remote.status === 'idle') return <p role="status">{m.candidate_loading()}</p>;
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span role="status">{source ? m.atlas_embed_source_unavailable() : m.atlas_embed_unavailable()}</span>
      <Button className="ui-control-sm" type="button" size="sm" variant="outline" onClick={remote.retry}>
        {m.document_image_retry()}
      </Button>
    </div>
  );
}

export function EmbedView({
  atlas,
  view,
  editing,
}: {
  atlas: AtlasDetail | null;
  view: AtlasReference;
  editing: boolean;
}) {
  return (
    <>
      {atlas ? (
        <>
          <AtlasReader atlas={atlas} view={view} embedded preview={editing} />
          {!editing ? (
            <a
              className="inline-flex min-h-9 items-center gap-1.5 text-xs text-muted-foreground underline underline-offset-4"
              href={atlasHref({ id: atlas.id, revision: atlas.revision })}
              title={view.revision ? m.atlas_embed_pin({ revision: atlas.revision }) : m.atlas_embed_follow()}
            >
              {view.revision ? (
                <Pin className="size-3.5" aria-hidden />
              ) : (
                <RefreshCw className="size-3.5" aria-hidden />
              )}
              {m.atlas_embed_title()} · {m.atlas_embed_revision({ revision: atlas.revision })}
            </a>
          ) : null}
        </>
      ) : null}
      {view.note ? (
        <p dir="auto" className="whitespace-pre-wrap wrap-anywhere">
          {view.note}
        </p>
      ) : null}
    </>
  );
}

export function AtlasEmbed({ view, editing = false }: { view: AtlasReference; editing?: boolean | undefined }) {
  const remote = useAtlasDetail(releaseQuery(view));
  const atlas = remote.data && matchesRelease(view, remote.data) ? remote.data : null;
  return (
    <div className="min-w-0 space-y-2 text-sm leading-snug">
      {!atlas ? <EmbedStatus remote={remote} /> : null}
      <EmbedView atlas={atlas} view={view} editing={editing} />
    </div>
  );
}
