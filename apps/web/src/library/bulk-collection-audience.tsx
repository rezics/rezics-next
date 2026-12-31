import { m } from '../paraglide/messages.js';
import { hasAudience } from './bulk-collection-destination';
import { visibilityLabel } from './collections/editor/collection-visibility-field';
import type { CollectionVisibility } from './settings-contract';

export function CollectionAudience({
  visibility,
  previewed,
}: {
  visibility: CollectionVisibility | undefined;
  previewed: boolean;
}) {
  if (!hasAudience(visibility)) return null;
  const input = { visibility: visibilityLabel(visibility) };
  return (
    <span className="text-sm font-medium [overflow-wrap:anywhere]">
      {previewed
        ? m.library_bulk_collection_preview_audience(input)
        : m.library_bulk_collection_selected_audience(input)}
    </span>
  );
}
