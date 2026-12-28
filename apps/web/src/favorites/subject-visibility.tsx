import { Button } from '@rezics/ui/shadcn/button';
import { useMemo } from 'react';
import { RecordVisibility } from '../library/record-visibility';
import { m } from '../paraglide/messages.js';
import { useFavoriteAdmission, useFavoriteCommand } from './current';
import { useFavoritesReader } from './reader';
import { useFavoriteState } from './state';

/** Review a save in place. The states read discloses the owner's exact save ID without reading the note. */
export function SubjectFavoriteVisibility({
  subjectId,
  title,
  current,
}: {
  subjectId: string;
  title: string;
  current: () => boolean;
}) {
  const { reader } = useFavoritesReader();
  const read = useFavoriteAdmission('states') === 'available';
  const update = useFavoriteAdmission('update') === 'available';
  const target = { family: 'subject', id: subjectId } as const;
  const query = useFavoriteState(reader, target, read);
  const favorite = query.isSuccess && query.data.kind === 'states' ? query.data.states.favorite : undefined;
  const visit = useMemo(() => ({}), [reader, subjectId, read, update, favorite?.id]);
  const mutation = useFavoriteCommand(
    reader,
    (command) =>
      current() &&
      read &&
      update &&
      !query.isFetching &&
      command.kind === 'visibility' &&
      !!favorite?.id &&
      favorite.id === command.id &&
      favorite.audience !== command.audience,
    visit,
  );
  if (!read || !reader || favorite === null) return null;
  return (
    <div className="flex min-h-11 flex-wrap items-center justify-between gap-2">
      {m.favorites_heading()}
      {query.isFetching ? (
        <span role="status">{m.save_to_rezics_loading()}</span>
      ) : favorite?.id && (favorite.audience === 'public' || favorite.audience === 'private') ? (
        <RecordVisibility
          key={favorite.id + favorite.audience}
          id={favorite.id}
          title={title}
          detail={m.favorites_heading()}
          value={favorite.audience}
          disabled={mutation.busy || !reader.csrfToken || !update}
          onSave={(audience) => void mutation.run({ kind: 'visibility', id: favorite.id, audience })}
        />
      ) : (
        <Button
          type="button"
          variant="outline"
          className="ui-control"
          onClick={() => current() && reader.current() && void query.refetch()}
        >
          {m.status_retry()}
        </Button>
      )}
      {(!favorite || mutation.failed) && !query.isFetching && <p role="alert">{m.favorites_action_failed()}</p>}
    </div>
  );
}
