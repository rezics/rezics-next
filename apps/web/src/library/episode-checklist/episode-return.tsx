import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { ArrowUpRight } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { foreignLanguageName } from '../../subject/language';
import { checklistWorkHref } from './navigation';
import type { ChecklistRow, ChecklistVisit } from './contract';

import type { FileMark } from './episode-file';
export type EpisodeName = { text: string; reference: string | null; source?: FileMark };

export function EpisodeTitle({ name }: { name: EpisodeName | undefined }) {
  if (!name) return m.library_progress_episodes_redacted();
  return (
    <bdi className="wrap-anywhere">
      {name.text}
      {name.reference && (
        <>
          {' '}
          · <bdi className="inline-block max-w-full wrap-anywhere">{name.reference}</bdi>
        </>
      )}
    </bdi>
  );
}

export function episodeNames(rows: readonly ChecklistRow[]): Map<string, EpisodeName> {
  const visible = rows.flatMap((row) => {
    if (!row.episodeSubjectId || row.membership === 'unavailable') return [];
    const language = row.label && foreignLanguageName(row.language, getLocale());
    return [{ id: row.episodeSubjectId, name: [row.ordinal, row.label, language].filter(Boolean).join(' · ') }];
  });
  const peers = identityPeers(
    visible,
    (item) => item.id,
    (item) => [item.name],
  );
  return new Map(
    visible.map(({ id, name }) => {
      const reference = !name || peers.has(id) ? shortenIdentifier(id, peers.get(id)) : null;
      return [id, { reference, text: name || m.screen_episode_reader_episode() }];
    }),
  );
}

export function markedPage(visit: ChecklistVisit) {
  return (
    visit.membership === 'admitted' &&
    visit.inspectRevision === visit.binding?.revision &&
    visit.rows.length > 0 &&
    visit.rows.every((row) => row.membership === 'member' && row.completed === true)
  );
}

/** A public overview in a separate tab leaves the private checklist and its cursor here. */
export function EpisodeLink({
  row,
  name,
  featured = false,
}: {
  row: ChecklistRow;
  name: EpisodeName;
  featured?: boolean;
}) {
  if (!row.episodeSubjectId || row.membership !== 'member' || row.completed === null) return null;
  return (
    <a
      href={checklistWorkHref({ id: row.episodeSubjectId, label: row.label ?? '' })}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={[name.text, name.reference, m.catalogue_context_new_tab()].filter(Boolean).join(' · ')}
      title={m.catalogue_context_new_tab()}
      className={`ui-touch-target inline-flex items-center justify-center gap-2 rounded-sm focus-visible:outline-2 focus-visible:outline-ring ${featured ? 'text-base font-semibold text-destination hover:underline' : 'size-8 shrink-0 text-muted-foreground hover:bg-muted hover:text-foreground'}`}
    >
      {featured ? <EpisodeTitle name={name} /> : null}
      <ArrowUpRight aria-hidden className="size-4 shrink-0" />
    </a>
  );
}

export function EpisodeReturn({
  visit,
  names,
  find,
  reveal,
}: {
  visit: ChecklistVisit;
  names: ReturnType<typeof episodeNames>;
  find?: () => void;
  reveal: (index: number) => void;
}) {
  const index = visit.rows.findIndex(
    (row) => row.membership === 'member' && row.episodeSubjectId && row.completed === false,
  );
  const row = visit.rows[index];
  const name = row?.episodeSubjectId && names.get(row.episodeSubjectId);
  if (!row || !name)
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <p>{markedPage(visit) ? m.library_episode_return_marked() : m.library_episode_return_unknown()}</p>
        {find && markedPage(visit) && (
          <Button type="button" className="ui-control" variant="outline" onClick={find}>
            {m.library_episode_return_find()}
          </Button>
        )}
      </div>
    );
  return (
    <div className="flex flex-wrap items-center gap-x-3 rounded-xl bg-muted/60 px-3 py-2">
      <div className="me-auto min-w-0">
        <p className="text-sm text-muted-foreground">{m.library_episode_return_first()}</p>
        <EpisodeLink row={row} name={name} featured />
      </div>
      <Button type="button" className="ui-control" variant="outline" onClick={() => reveal(index)}>
        {m.library_subject_show_in_list()}
      </Button>
    </div>
  );
}
