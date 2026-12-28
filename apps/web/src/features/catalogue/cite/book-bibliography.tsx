import { useId, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { Input } from '@rezics/ui/shadcn/input';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import type { CheckedBibliography, EditionWording } from './chicago';
import { bibliographyName, chicagoBibliography, type BookReview, type NameReview } from './chicago-bibliography';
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
  const prefix = useId();
  const [edits, setEdits] = useState(new Map<string, BookReview>());
  const result = chicagoBibliography(checked.sources, edits, reviewed);
  const ids = checked.sources.map(({ source }) => source.id);
  const failures = {
    edition: m.cite_note_edition({}, o),
    author: m.cite_note_author({}, o),
    roles: m.cite_note_roles({}, o),
    publication: m.cite_end_publication({}, o),
    incomplete: m.cite_note_incomplete({}, o),
    name: m.cite_end_name({}, o),
  };
  return (
    <div className="grid min-w-0 gap-3">
      <p>{m.cite_end_scope({}, o)}</p>
      <ul className="min-w-0 divide-y border-y">
        {result.books.map(({ book: { source, positions }, title, authors, checked: resolved, imprint, issue }) => {
          const { id } = source;
          const draft = edits.get(id);
          const warning = prefix + id;
          const references = positions.map((position) => '#' + position).join(' ');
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
                <span className="min-w-32 flex-1 text-muted-foreground">
                  {references} · {source.isbn ? 'ISBN ' + source.isbn : source.type}
                  {checked.sources.some(
                    ({ source: other }) =>
                      other.id !== id && other.title === source.title && other.isbn === source.isbn,
                  ) && ' · ' + shortenIdentifier(id, ids)}
                  {imprint && <bdi className="block">{imprint}</bdi>}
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
                      <span className="sr-only"> · {references}</span>
                    </span>
                    <Textarea
                      rows={1}
                      className="max-h-28 min-h-9 py-2 pointer-coarse:min-h-11"
                      dir="auto"
                      autoComplete="off"
                      maxLength={8192}
                      value={title}
                      aria-invalid={issue === 'incomplete' || !!rival}
                      aria-describedby={issue === 'incomplete' || rival ? warning : undefined}
                      onChange={(event) => update({ title: event.currentTarget.value })}
                    />
                    {title !== source.title && <bdi className="font-normal text-muted-foreground">{source.title}</bdi>}
                  </label>
                  {authors.map((author, i) => {
                    if ('family' in author)
                      return (
                        <p key={i}>
                          {m.cite_author_number({ number: i + 1 }, o)} · <bdi>{bibliographyName(author, i === 0)}</bdi>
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
                                  aria-describedby={issue === 'name' && !resolved?.[i] ? warning : undefined}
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
                <p role="status" id={warning} className="font-medium">
                  {issue === 'size' ? m.cite_csl_oversized({ position: positions[0]! }, o) : failures[issue]}
                </p>
              )}
              {rival && (
                <p role="status" id={warning} className="font-medium">
                  {m.cite_end_collision({ position: rival.positions[0]! }, o)}
                </p>
              )}
            </li>
          );
        })}
      </ul>
      {result.state === 'ready' ? (
        <>
          <CitationPreview locale={locale} group="text" shortened={false} text={result.text} entries={result.parts} />
          <p className="text-muted-foreground">{m.cite_end_paste({}, o)}</p>
        </>
      ) : (
        <p role="status">{result.state === 'oversized' ? m.cite_end_size({}, o) : m.cite_end_blocked({}, o)}</p>
      )}
    </div>
  );
}
