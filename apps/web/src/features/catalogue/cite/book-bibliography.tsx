import { useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import type { CheckedBibliography, EditionWording } from './chicago';
import { chicagoBibliography, type BookReview, type NameReview } from './chicago-bibliography';
import { SourceLink } from './pandoc-citation';
import { CitationPreview } from './preview';

export function BookBibliography({
  checked,
  locale,
  reviewed,
  edit,
}: {
  checked: CheckedBibliography;
  locale: Locale;
  reviewed: ReadonlyMap<string, EditionWording>;
  edit: (index: number, focus: 'authors' | 'location') => void;
}) {
  const o = { locale };
  const [edits, setEdits] = useState(new Map<string, BookReview>());
  const result = chicagoBibliography(checked.sources, edits, reviewed);
  const ids = checked.sources.map(({ source }) => source.id);
  const failures = {
    edition: m.cite_note_edition({}, o),
    author: m.cite_note_author({}, o),
    roles: m.cite_note_roles({}, o),
    publication: m.cite_end_publication({}, o),
    size: m.subject_citation_unavailable({}, o),
    incomplete: m.cite_note_incomplete({}, o),
    name: m.cite_end_name({}, o),
  };
  return (
    <div className="grid min-w-0 gap-3">
      <p>{m.cite_end_scope({}, o)}</p>
      <ul className="min-w-0 divide-y border-y">
        {result.books.map(({ book: { source, positions }, title, authors, checked: resolved, issue }) => {
          const { id } = source;
          const draft = edits.get(id);
          const rival = checked.sources.find((item) => item.source.id === result.conflicts.get(id));
          function update(change: BookReview) {
            setEdits(new Map(edits).set(id, { ...draft, ...change }));
          }
          function credit(index: number, change: NameReview) {
            const names = [...(draft?.names ?? [])];
            names[index] = { ...names[index], ...change };
            update({ names });
          }
          return (
            <li key={id} className="grid min-w-0 gap-2 py-3">
              <div className="flex flex-wrap items-center gap-x-3">
                <span className="me-auto text-muted-foreground">
                  {positions.map((position) => '#' + position).join(' ')} ·{' '}
                  {source.isbn ? 'ISBN ' + source.isbn : source.type}
                  {checked.sources.some(
                    ({ source: other }) =>
                      other.id !== id && other.title === source.title && other.isbn === source.isbn,
                  ) && ' · ' + shortenIdentifier(id, ids)}
                </span>
                <Button
                  type="button"
                  className="ui-control-sm"
                  variant="outline"
                  onClick={() => edit(positions[0]! - 1, issue === 'author' ? 'authors' : 'location')}
                >
                  {issue === 'author' ? m.cite_author_add({}, o) : m.library_collection_edit({}, o)}
                </Button>
                <SourceLink href={source.sourcesHref} locale={locale} />
              </div>
              {authors ? (
                <>
                  <label className="grid min-w-0 gap-1 font-medium">
                    <span>
                      {m.cite_note_title({}, o)}
                      {title !== source.title && (
                        <span className="font-normal text-muted-foreground">
                          {' '}
                          · <bdi>{source.title}</bdi>
                        </span>
                      )}
                    </span>
                    <Input
                      dir="auto"
                      autoComplete="off"
                      maxLength={8192}
                      value={title}
                      aria-invalid={issue === 'incomplete' || !!rival}
                      onChange={(event) => update({ title: event.currentTarget.value })}
                    />
                  </label>
                  {authors.map((author, i) => {
                    if ('family' in author)
                      return (
                        <p key={i}>
                          <bdi>
                            {author.family}, {author.given}
                          </bdi>
                        </p>
                      );
                    const choice = draft?.names?.[i];
                    return (
                      <fieldset key={i} className="grid min-w-0 gap-1">
                        <legend className="mb-1 font-medium">
                          {m.cite_author_number({ number: i + 1 }, o)} · <bdi>{author.literal}</bdi>
                        </legend>
                        {!choice?.whole && (
                          <div className="grid min-w-0 grid-cols-2 gap-2">
                            {(['family', 'given'] as const).map((key) => (
                              <label key={key} className="grid min-w-0 gap-1">
                                {key === 'family' ? m.cite_author_family({}, o) : m.cite_author_given({}, o)}
                                <Input
                                  dir="auto"
                                  autoComplete="off"
                                  maxLength={1024}
                                  value={choice?.[key] ?? ''}
                                  aria-invalid={!!choice && !resolved?.[i]}
                                  onChange={(event) => credit(i, { [key]: event.currentTarget.value })}
                                />
                              </label>
                            ))}
                          </div>
                        )}
                        <label className="ui-touch-target inline-flex w-fit items-center gap-2">
                          <Checkbox
                            checked={choice?.whole ?? false}
                            onCheckedChange={(whole) => credit(i, { whole })}
                          />
                          {m.cite_end_whole({}, o)}
                        </label>
                      </fieldset>
                    );
                  })}
                </>
              ) : (
                <h3 className="font-medium">
                  <bdi>{source.title}</bdi>
                </h3>
              )}
              {issue && (
                <p role="status" className="font-medium">
                  {failures[issue]}
                </p>
              )}
              {rival && (
                <p role="status" className="font-medium">
                  {m.cite_end_collision({ position: rival.positions[0]! }, o)}
                </p>
              )}
            </li>
          );
        })}
      </ul>
      {result.text ? (
        <>
          <CitationPreview locale={locale} group="text" shortened={false} text={result.text} entries={result.parts} />
          <p className="text-muted-foreground">{m.cite_end_paste({}, o)}</p>
        </>
      ) : (
        <p role="status">{result.oversized ? m.subject_citation_unavailable({}, o) : m.cite_end_blocked({}, o)}</p>
      )}
    </div>
  );
}
