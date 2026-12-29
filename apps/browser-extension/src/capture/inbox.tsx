import { Button } from '@rezics/ui/shadcn/button';
import { BookmarkPlus, CheckCheck, RotateCcw, Undo2 } from 'lucide-react';
import { Check } from '../controls';
import { inbox, stateNames } from './inbox-labels';
import { queuePlace } from './reading';
import type { ClipFilters, Entry, SavedClip } from './saved';
import type { ReadingPlace } from './position';

export function ReadingFilters({ filters, change }: { filters: ClipFilters; change: (next: ClipFilters) => void }) {
  const states: ClipFilters['progress'][] = ['To read', 'Unread', 'In progress', 'Read', undefined];
  return (
    <div className="row clip-inbox" role="group" aria-label={inbox.state}>
      {states.map((state) => (
        <Button
          key={state ?? 'all'}
          size="sm"
          variant="ghost"
          className="ui-control-sm"
          aria-pressed={filters.progress === state}
          onClick={() => change({ ...filters, progress: state })}
        >
          {state ? stateNames[state] : inbox.all}
        </Button>
      ))}
      <Check checked={!!filters.singlePart} set={(singlePart) => change({ ...filters, singlePart })}>
        {inbox.short}
      </Check>
    </div>
  );
}

export function ReadingAction({
  item,
  context,
  disabled,
  change,
}: {
  item: Entry;
  context: string;
  disabled: boolean;
  change: (next: ReadingPlace) => void;
}) {
  const { reading } = item;
  const label = !reading ? inbox.add : reading.finished ? inbox.reopen : inbox.finish;
  const Icon = !reading ? BookmarkPlus : reading.finished ? RotateCcw : CheckCheck;
  return (
    <Button
      className="ui-control-sm clip-inbox-action"
      size="sm"
      variant="ghost"
      aria-label={label + ' · ' + item.title + ' · ' + context}
      title={label}
      disabled={disabled}
      onClick={() => change(reading ? { ...reading, finished: reading.finished ? undefined : true } : queuePlace())}
    >
      <Icon aria-hidden />
      <span>{label}</span>
    </Button>
  );
}

export type ReadingChange = Pick<SavedClip, 'id' | 'title' | 'site' | 'revision'> & {
  before?: ReadingPlace;
  finished: boolean;
};

// Keep just enough for a revision-checked undo. Never retain an article or its notes in the notice.
export function readingChange({ id, title, site, revision, reading }: SavedClip, before?: ReadingPlace): ReadingChange {
  return { id, title, site, revision, before, finished: !!reading?.finished };
}

export function ReadingNotice({
  change,
  disabled,
  undo,
}: {
  change: ReadingChange;
  disabled: boolean;
  undo: () => void;
}) {
  return (
    <div className="row clip-inbox-notice">
      <p role="status">
        {!change.before ? inbox.added : change.finished ? inbox.finished : inbox.reopened}
        <bdi>{[change.title, change.site].filter(Boolean).join(' · ')}</bdi>
      </p>
      <Button className="ui-control-sm" variant="ghost" size="sm" disabled={disabled} onClick={undo}>
        <Undo2 aria-hidden />
        {inbox.undo}
      </Button>
    </div>
  );
}
