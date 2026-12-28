import type { AtlasReference } from '@rezics/document/atlas';
import { m } from '../paraglide/messages.js';
import { useAtlasRelease } from './release';
import { EmbedStatus, EmbedView } from './embed-view';

export function AtlasEmbed({ view, editing = false }: { view: AtlasReference; editing?: boolean | undefined }) {
  const remote = useAtlasRelease(view);
  const atlas = remote.data;
  return (
    <div className="min-w-0 space-y-2 text-sm leading-snug">
      {!atlas ? (
        remote.prepared ? (
          <p role="status">{m.atlas_embed_unavailable()}</p>
        ) : (
          <EmbedStatus remote={remote} />
        )
      ) : null}
      <EmbedView atlas={atlas} view={view} editing={editing} />
    </div>
  );
}
