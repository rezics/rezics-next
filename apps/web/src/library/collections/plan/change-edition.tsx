import { VisitedPageNavigation } from '../../../search/visited-page-navigation';
import { cursorPageNavigation, firstCursorPage, type CursorPage } from '../../../search/visited-pages';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import type { PresentedReadingDestination, ReadingDestination } from '@rezics/operations/resource';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { readCatalogueChapterWindow } from '../../../books/reader/subject-contents-read';
import { readPublicationLanguages } from '../../../features/catalogue/publication-languages';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { languageName } from '../../../subject/language';
import { ChapterDestination, chapterDestination } from './destination';
import { planCopy } from './copy';

type Props = {
  subjectId: string;
  source: PresentedReadingDestination;
  viewer: string;
  busy: boolean;
  replace: (target: ReadingDestination) => void;
};
export function ChangeEdition(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <details className="text-sm" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <NativeDisclosureSummary className="w-fit font-medium">{planCopy[getLocale()].compare}</NativeDisclosureSummary>
      {open && (
        <Alternatives
          key={JSON.stringify([
            props.subjectId,
            props.viewer,
            getLocale(),
            props.source.state === 'available' ? props.source.context : PAGE_GLOBAL_CONTEXT,
          ])}
          {...props}
        />
      )}
    </details>
  );
}

function Alternatives({ subjectId, viewer, source, busy, replace }: Props) {
  const locale = getLocale();
  const [pages, setPages] = useState(() => firstCursorPage());
  const cursor = pages.at(-1)?.cursor ?? null;
  const [chosen, choose] = useState('');
  const current = source.state === 'available' ? source : null;
  const context = current?.context ?? PAGE_GLOBAL_CONTEXT;
  const options = { id: subjectId, context, locale, viewer, spoiler: 0 as const, inverse: true, cursor };
  const page = useQuery({
    queryKey: ['guide-editions', options],
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: ({ signal }) => readCatalogueChapterWindow({ data: options, signal }),
  });
  const move = (next: CursorPage[]) => {
    choose('');
    setPages(next);
  };
  if (page.isPending) return <p role="status">{m.discovery_loading()}</p>;
  if (page.isError || !page.data)
    return (
      <div role="status">
        {m.subject_section_failed()}{' '}
        <Button className="ui-control" type="button" variant="outline" onClick={() => void page.refetch()}>
          {m.subject_section_retry()}
        </Button>
      </div>
    );
  const rows = page.data.items.filter((row) => row.statement !== current?.statement || row.id !== current?.holderId);
  const choices = rows.map((row) => {
    const target: ReadingDestination = {
      holderId: row.id,
      statement: row.statement,
      context,
      ...(current?.origin ? { origin: current.origin } : {}),
    };
    const resolved = { ...target, state: 'available' as const, holderTitle: row.label, position: row.position ?? null };
    const label = chapterDestination(subjectId, resolved).label;
    return { value: row.statement, label, target, resolved };
  });
  const peers = choices.map((choice) => choice.value);
  const next = page.data.next;
  return (
    <div className="min-w-0 space-y-2 pt-2">
      {!current && <p>{m.context_global()}</p>}
      {choices.length ? (
        <ul className="divide-y" aria-label={m.manga_map_edition()}>
          {choices.map(({ value, resolved, label, target }) => {
            const duplicate = choices.some((other) => other.value !== value && other.label === label);
            const reference = duplicate ? shortenIdentifier(value, peers) : '';
            const selected = chosen === value;
            return (
              <li key={value} className="flex min-w-0 flex-wrap items-center gap-x-2">
                <ChapterDestination subjectId={subjectId} destination={resolved} />
                {reference && <bdi>{reference}</bdi>}
                <Button
                  className="ui-control"
                  variant="outline"
                  type="button"
                  aria-pressed={selected}
                  disabled={busy || page.isFetching}
                  aria-label={[m.access_choose(), label, reference].filter(Boolean).join(' · ')}
                  onClick={() => choose(selected ? '' : value)}
                >
                  {m.access_choose()}
                </Button>
                {selected && (
                  <EditionConfirmation
                    subjectId={subjectId}
                    viewer={viewer}
                    source={source}
                    busy={busy || page.isFetching}
                    replace={replace}
                    target={target}
                  />
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p>{m.manga_reader_window_empty()}</p>
      )}
      <VisitedPageNavigation
        section={m.manga_map_edition()}
        busy={busy || page.isFetching}
        {...cursorPageNavigation(pages, next, move)}
      />
    </div>
  );
}

// A replacement publication must supply its own statement for a language requested by the reader.
function EditionConfirmation({ viewer, source, busy, replace, target }: Props & { target: ReadingDestination }) {
  const locale = getLocale();
  const language = source.state === 'available' ? source.language : undefined;
  const options = { id: target.holderId, context: target.context, viewer, locale, spoiler: 0 as const };
  const facts = useQuery({
    queryKey: ['reading-plan-languages', options],
    enabled: !!language,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: ({ signal }) => readPublicationLanguages({ data: options, signal }),
  });
  if (language && facts.isPending) return <p role="status">{m.discovery_loading()}</p>;
  if (language && (facts.isError || !facts.data))
    return (
      <div role="status">
        {m.subject_section_failed()}{' '}
        <Button type="button" variant="outline" onClick={() => void facts.refetch()}>
          {m.subject_section_retry()}
        </Button>
      </div>
    );
  const fact = facts.data?.find(({ tag }) => tag === language);
  if (language && !fact) return <p role="status">{planCopy[locale].unconfirmed}</p>;
  const proof = fact ? { language: fact.tag, languageStatement: fact.statement } : {};
  return (
    <>
      {language && <bdi>{languageName(language, locale) ?? language}</bdi>}
      <Button
        type="button"
        className="ui-control"
        disabled={busy || facts.isFetching}
        onClick={() => replace({ ...target, ...proof })}
      >
        {m.exposure_confirm()}
      </Button>
    </>
  );
}
