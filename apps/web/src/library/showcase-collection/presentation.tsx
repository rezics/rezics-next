import { m } from '../../paraglide/messages.js';
import type { CollectionTypeOption } from '../collections/collection-presentation';

/** Confirm the owner's pending choice without exposing an internal Type identifier. */
export function CollectionPresentationSummary({
  kind,
  types,
}: {
  kind?: string | null | undefined;
  types?: readonly CollectionTypeOption[] | null | undefined;
}) {
  const kindLabel = kind
    ? (types?.find((type) => type.id === kind)?.label ?? m.collection_choice_type_unavailable())
    : m.library_collection_mixed_label();
  return (
    <p className="min-w-0 text-sm [overflow-wrap:anywhere]" data-collection-kind={kind ?? 'mixed'}>
      {m.library_collection_kind()} · {kindLabel}
    </p>
  );
}
