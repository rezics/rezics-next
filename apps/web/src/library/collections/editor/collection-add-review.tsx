import { CircleCheck } from 'lucide-react';
import type { ReactNode } from 'react';
import { m } from '../../../paraglide/messages.js';
import { visibilityLabel, visibilityNote } from './collection-visibility-field';
import type { CollectionVisibility } from '../../reads';

export function collectionAddLabel(visibility: CollectionVisibility) {
  if (visibility === 'public') return m.library_subject_add_public();
  if (visibility === 'unlisted') return m.library_subject_add_unlisted();
  return m.library_subject_add_private();
}

export function CollectionAddReview({
  title,
  visibility,
  changed,
  action,
  descriptionId,
}: {
  title: ReactNode;
  visibility: CollectionVisibility | undefined;
  changed?: boolean;
  action?: ReactNode;
  descriptionId?: string;
}) {
  return (
    <span className="grid min-w-0 gap-1 text-sm wrap-anywhere">
      <span className="flex flex-wrap items-center justify-between gap-x-2 font-medium">
        <span className="inline-flex items-center gap-1.5">
          {!changed && visibility && <CircleCheck aria-hidden className="size-4 shrink-0 text-primary" />}
          {visibility ? (
            <span>
              {changed ? m.library_subject_collection_visibility() : m.library_subject_selected_collection()}
              {' · '}
              <strong>{visibilityLabel(visibility)}</strong>
            </span>
          ) : (
            m.library_destination_visibility_unknown()
          )}
        </span>
        {action}
      </span>
      <span className="grid gap-1" id={descriptionId}>
        <strong className="font-semibold">{title}</strong>
        {visibility && <span>{visibilityNote(visibility)}</span>}
      </span>
    </span>
  );
}
