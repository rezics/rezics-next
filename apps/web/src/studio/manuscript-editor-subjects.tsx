import { OpeningSubjectReturn, type ManuscriptSubjectReturn } from './manuscript-subject-return';
import { searchSubjectChoices } from '../subject/choice-search';
import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { identityPeers } from '@rezics/ui/short-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { useLayoutEffect, useRef, useState } from 'react';
import { bookSubjectPageSize, readBookSubjects, type BookSubject } from '../books/book-subjects-read';
import { coverSrc } from '../media/cover-src';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { ResourceIdentifier } from '../resource-identifier';
import { subjectHref } from '../subject/subject-href';
import { contentSubjectPreset } from '../threads/content-subject-search';

type Props = {
  subjectIds: readonly string[];
  locale: Locale;
  current: () => boolean;
  disabled?: boolean;
  onChange?: (ids: string[]) => void;
  creation?: ManuscriptSubjectReturn | undefined;
};

/** The manuscript owns selection and order. Only an independent public read can supply a link. */
export function ManuscriptSubjects({ subjectIds, locale, current, disabled = false, onChange, creation }: Props) {
  const options = { locale };
  const picker = useRef<HTMLDivElement>(null);
  const [hints, setHints] = useState(new Map<string, EntityPickerSubject>());
  const [labels, setLabels] = useState(new Map<string, BookSubject>());
  const [overLimit, setOverLimit] = useState(false);
  const [offset, setOffset] = useState<number>();
  const [loading, setLoading] = useState(false);
  const request = useRef<AbortController | null>(null);

  useLayoutEffect(() => {
    setOffset(undefined);
    setLoading(false);
    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, [subjectIds, locale, current]);

  async function load(start: number) {
    if (!current() || disabled || request.current || start < 0 || start >= subjectIds.length) return;
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setOffset(start);
    const ids = subjectIds.slice(start, start + bookSubjectPageSize);
    let rows: BookSubject[];
    try {
      rows = await readBookSubjects({ data: { locale, subjectIds: ids }, signal: controller.signal });
    } catch {
      rows = [];
    }
    if (controller.signal.aborted || !current()) return;
    request.current = null;
    const next = new Map(labels);
    for (const id of ids) {
      const subject = rows.find((row) => row.id === id);
      if (subject) next.set(id, subject);
      else next.delete(id);
    }
    setLabels(next);
    setLoading(false);
  }

  function choose(chosen: EntityPickerSubject[]) {
    if (disabled || !current() || !onChange) return;
    setOverLimit(chosen.length > 128);
    if (chosen.length > 128) return;
    const ids = chosen.map((item) => item.id);
    const selected = new Set(ids);
    // Keep search hints distinct from numbered placeholders and independently approved labels.
    const next = new Map([...hints].filter(([id]) => selected.has(id)));
    for (const item of chosen) {
      if (!subjectIds.includes(item.id) && item.title.trim() && item.title !== item.id) next.set(item.id, item);
    }
    setHints(next);
    setLabels(new Map([...labels].filter(([id]) => selected.has(id))));
    onChange(ids);
  }

  if (!current()) return null;
  const selected = subjectIds.map((id, index) => {
    const title = labels.get(id)?.label;
    if (title) return contentSubjectPreset(id, title);
    const number = (index + 1).toLocaleString(locale);
    return hints.get(id) ?? contentSubjectPreset(id, m.arc_author_subject_number({ number }, options));
  });
  const peers = identityPeers(
    selected,
    (item) => item.id,
    (item) => [item.title],
  );
  // A returned public label has no year or type. Compare namesakes by the same visible fields.
  const labelOnly = new Set(selected.filter((item) => !item.typeLabel && item.year == null).map((item) => item.id));
  const page = offset === undefined ? [] : subjectIds.slice(offset, offset + bookSubjectPageSize);
  return (
    <div ref={picker} className="studio-stack min-w-0">
      {subjectIds.length ? (
        <div className="studio-stack" aria-busy={loading}>
          <Button
            type="button"
            variant="outline"
            className="ui-control"
            disabled={disabled}
            aria-expanded={offset !== undefined}
            onClick={() => {
              if (!current()) return;
              if (offset === undefined) return void load(0);
              request.current?.abort();
              request.current = null;
              setLoading(false);
              setOffset(undefined);
            }}
          >
            {m.arc_author_subject_review({ count: subjectIds.length.toLocaleString(locale) }, options)}
          </Button>
          {loading ? <p role="status">{m.candidate_loading({}, options)}</p> : null}
          {offset !== undefined && !loading ? (
            <>
              <ol className="list-decimal space-y-2 ps-6 wrap-anywhere" start={offset + 1} aria-live="polite">
                {page.map((id) => {
                  const row = labels.get(id);
                  const matches = peers.get(id);
                  return (
                    <li key={id}>
                      {row ? (
                        <>
                          <a
                            className="underline underline-offset-4"
                            href={subjectHref(row, locale).href}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(event) => {
                              if (!current()) event.preventDefault();
                            }}
                          >
                            <bdi lang={row.lang ?? undefined}>{row.label}</bdi>
                            <span className="sr-only"> — {m.books_catalogue_new_tab({}, options)}</span>
                          </a>
                          {matches ? (
                            <span className="ms-2">
                              <ResourceIdentifier
                                value={id}
                                peers={matches}
                                locale={locale}
                                label={m.specialist_identity_subject_id({}, options)}
                              />
                            </span>
                          ) : null}
                        </>
                      ) : (
                        m.discussion_provenance_details_subject_unavailable({}, options)
                      )}
                    </li>
                  );
                })}
              </ol>
              <div className="studio-action-row">
                {offset > 0 ? (
                  <Button
                    className="ui-control"
                    type="button"
                    variant="outline"
                    disabled={disabled}
                    onClick={() => void load(offset - bookSubjectPageSize)}
                  >
                    {m.av_previous_page({}, options)}
                  </Button>
                ) : null}
                {page.some((id) => !labels.has(id)) ? (
                  <Button className="ui-control" type="button" variant="outline" disabled={disabled} onClick={() => void load(offset)}>
                    {m.studio_workspace_retry({}, options)}
                  </Button>
                ) : null}
                {offset + page.length < subjectIds.length ? (
                  <Button
                    className="ui-control"
                    type="button"
                    variant="outline"
                    disabled={disabled}
                    onClick={() => void load(offset + bookSubjectPageSize)}
                  >
                    {m.av_next_page({}, options)}
                  </Button>
                ) : null}
              </div>
            </>
          ) : null}
        </div>
      ) : null}
      {onChange ? (
        <EntityPicker
          multiple
          label={m.own_drafts_subjects({}, options)}
          search={searchSubjectChoices}
          {...(creation ? { placeholder: m.geography_review_search({}, options) } : {})}
          src={coverSrc}
          disabled={disabled}
          value={selected.map((item) =>
            peers.get(item.id)?.some((id) => labelOnly.has(id)) ? contentSubjectPreset(item.id, item.title) : item,
          )}
          onValueChange={choose}
        />
      ) : null}
      {creation &&
      onChange &&
      !disabled &&
      subjectIds.length < 128 &&
      (!creation.pending?.id || !subjectIds.includes(creation.pending.id)) ? (
        <OpeningSubjectReturn
          key={creation.pending?.id}
          creation={creation}
          locale={locale}
          current={current}
          onLink={(row) => {
            choose([...selected, contentSubjectPreset(row.id, row.label)]);
            picker.current?.querySelector('input')?.focus();
          }}
        />
      ) : null}
      {overLimit ? <p role="alert">{m.thread_discussion_subject_limit({ limit: 128 }, options)}</p> : null}
    </div>
  );
}
