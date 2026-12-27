import { useLayoutEffect, useRef } from 'react';
import { Link } from '@tanstack/react-router';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../../paraglide/messages.js';
import { ResourceIdentifier } from '../../../resource-identifier';
import type { ProgressIndex } from './progress-reads';
import { pickerSubject, type ProgressPickerSubject } from './progress-picker';

export const plannedFilms = { type: 'schema:Movie', state: 'planned', layout: 'list' } as const;

export function ViewingFilters({ page }: { page: ProgressIndex }) {
  const choices = [
    ['', m.library_state_all()],
    ['active', m.library_progress_state_active()],
    ['completed', m.library_progress_state_completed()],
    ['abandoned', m.library_progress_state_abandoned()],
  ] as const;
  return (
    <nav className="flex flex-wrap gap-x-4 text-sm" aria-label={m.library_film_viewings()}>
      {choices.map(([state, label]) => {
        const selected = !page.mode && !page.profileId && (page.state ?? '') === state;
        return (
          <Link
            key={state}
            to="/library/progress"
            activeOptions={{ exact: true }}
            search={{ subjectId: page.subjectId, ...(state ? { state } : {}) }}
            state={{} as never}
            preload={false}
            aria-current={selected ? 'page' : undefined}
            className="ui-control inline-flex items-center border-b-2 border-transparent text-muted-foreground hover:text-foreground aria-[current=page]:border-primary aria-[current=page]:font-medium aria-[current=page]:text-foreground"
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

/** Offer a shortcut from a disclosed viewing. A previous link is never proof of a cut's contents. */
export function ViewingVersions({
  sessions,
  subjectId,
  selected,
  disabled,
  choose,
}: {
  sessions: ProgressIndex['sessions'];
  subjectId: string;
  selected: ProgressPickerSubject | undefined;
  disabled: boolean;
  choose: (value: ProgressPickerSubject[]) => void;
}) {
  const selection = useRef<HTMLDivElement>(null);
  const previous = useRef(selected);
  useLayoutEffect(() => {
    if (previous.current === selected) return;
    previous.current = selected;
    if (document.activeElement === document.body) selection.current?.focus();
  }, [selected]);
  const versions = new Map<string, ProgressPickerSubject>();
  for (const row of sessions) {
    if (row.subjectId !== subjectId || row.subject?.id !== subjectId || row.state !== 'completed') continue;
    const version = row.versionSubject;
    if (version && version.id === row.versionSubjectId && !versions.has(version.id))
      versions.set(version.id, pickerSubject(version));
  }
  const items = Array.from(versions.values());
  const peers = identityPeers(
    items,
    (item) => item.id,
    (item) => [item.title],
  );
  if (selected)
    return (
      <div
        ref={selection}
        tabIndex={-1}
        className="flex min-w-0 flex-wrap items-center gap-x-3 rounded-sm text-sm focus-visible:outline-2 focus-visible:outline-ring"
      >
        <bdi className="font-medium">{selected.title}</bdi>
        <ResourceIdentifier label={selected.title} value={selected.id} peers={peers.get(selected.id)} />
        <Button className="ui-control" variant="ghost" type="button" disabled={disabled} onClick={() => choose([])}>
          {m.library_progress_address_clear()}
        </Button>
      </div>
    );
  if (!items.length) return null;
  return (
    <div
      ref={selection}
      tabIndex={-1}
      className="space-y-1 rounded-sm text-sm focus-visible:outline-2 focus-visible:outline-ring"
    >
      <p className="text-muted-foreground">{m.library_film_previous_versions()}</p>
      <div className="flex flex-wrap gap-2">
        {items.map((item) => (
          <Button
            key={item.id}
            className="ui-control h-auto max-w-full whitespace-normal wrap-anywhere"
            variant="outline"
            type="button"
            disabled={disabled}
            onClick={() => choose([item])}
          >
            <bdi>{item.title}</bdi>
            {peers.has(item.id) && <bdi>{shortenIdentifier(item.id, peers.get(item.id))}</bdi>}
          </Button>
        ))}
      </div>
    </div>
  );
}
