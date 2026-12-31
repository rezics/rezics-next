import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { selectedSubject } from '@rezics/client/series-review';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { ExternalLink } from 'lucide-react';
import { useId, useRef } from 'react';
import { valueExplanationHref } from '../../features/catalogue/value-explanation-href';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { languageName } from '../../subject/language';
import { shelfBooksHref } from '../reading-shelf/contract';
import type { Suggestion } from './contract';

const title = (row: Suggestion) => row.title || m.subject_value_unlabelled();
const volume = (row: Suggestion) =>
  row.volume ? m.series_review_volume({ number: row.volume }) : m.series_review_order();
const languages = (row: Suggestion) =>
  (row.languages?.map((lang) => languageName(lang, getLocale()) ?? lang).join(' / ') ||
    m.book_reader_language_unknown()) + (row.moreLanguages ? ' …' : '');

export function nameOf(row: Suggestion, peers: string[]) {
  return [volume(row), title(row), languages(row), shortenIdentifier(selectedSubject(row.item), peers)].join(' · ');
}

export function ChoiceLabel({ row, peers }: { row: Suggestion; peers: string[] }) {
  const subject = selectedSubject(row.item);
  return (
    <span className="block min-w-0 wrap-anywhere">
      <span className="flex flex-wrap items-baseline gap-x-2">
        <bdi className="font-medium">{title(row)}</bdi>
        <bdi className="text-xs tabular-nums text-muted-foreground">{shortenIdentifier(subject, peers)}</bdi>
      </span>
      <span className="block text-sm text-muted-foreground">
        {volume(row)} · {row.item.edition ? m.library_books_edition() : m.library_books_work()} · {languages(row)}
      </span>
    </span>
  );
}

export function OutsideLink({ href, text }: { href: string; text: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="ui-touch-target inline-flex items-center gap-1 text-sm underline underline-offset-4"
    >
      {text}
      <ExternalLink className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
      <span className="sr-only">{m.books_catalogue_new_tab()}</span>
    </a>
  );
}

export function Evidence({
  row,
  peers,
  checked,
  choose,
  disabled,
  checking,
  checkDisabled,
  checkOrder,
  cancelOrder,
  error,
}: {
  row: Suggestion;
  peers: string[];
  checked: boolean;
  choose: (checked: boolean) => void;
  disabled: boolean;
  checking: boolean;
  checkDisabled: boolean;
  checkOrder: () => void;
  cancelOrder: () => void;
  error: string;
}) {
  const locale = getLocale();
  const description = useId();
  const feedback = useRef<HTMLDivElement>(null);
  const { library, item } = row;
  const progress = {
    finished: m.library_state_completed(),
    started: m.series_review_started(),
    unread: m.series_review_unread(),
    unknown: m.series_review_progress_unknown(),
  }[library.reading];
  const owned =
    library.owned === null
      ? m.series_review_ownership_unknown()
      : library.owned
        ? m.series_review_owned()
        : m.series_review_no_copy();
  const source = (fact: typeof item.work | NonNullable<typeof item.edition>) =>
    valueExplanationHref(
      {
        id: fact.subjectId,
        property: fact.property,
        statement: fact.statementId,
        context: PAGE_GLOBAL_CONTEXT,
        title: fact.subjectId === selectedSubject(item) ? title(row) : m.library_books_work(),
      },
      locale,
    );

  return (
    <li className="min-w-0 py-3">
      <label className="flex min-h-11 items-center gap-3">
        <Checkbox
          aria-label={nameOf(row, peers)}
          aria-describedby={description}
          disabled={disabled}
          checked={checked}
          onCheckedChange={(value) => choose(value === true)}
        />
        <ChoiceLabel row={row} peers={peers} />
      </label>
      <div className="ps-7">
        <p id={description} className="pt-1">
          {progress} · {owned}
          {library.planned && ' · ' + m.library_state_planned()}
        </p>
        <div ref={feedback} tabIndex={-1} aria-live="polite">
          {row.orderNote?.kind === 'incomplete' ? (
            <>
              <p className="pt-1">{m.series_review_order_pending()}</p>
              {row.orderNote.next && (
                <Button
                  className="ui-control-sm h-auto max-w-full whitespace-normal"
                  size="sm"
                  variant="outline"
                  disabled={!checking && checkDisabled}
                  onClick={() => {
                    if (checking) cancelOrder();
                    else {
                      feedback.current?.focus();
                      checkOrder();
                    }
                  }}
                >
                  {checking ? m.action_cancel() : m.series_review_order_continue()}
                  <span className="sr-only"> · {nameOf(row, peers)}</span>
                </Button>
              )}
              {error && <p role="alert">{error}</p>}
            </>
          ) : row.orderNote ? (
            <OutsideLink
              href={source(row.orderNote.current.work)}
              text={
                row.orderNote.kind === 'tied'
                  ? m.series_review_tie()
                  : m.series_review_gap({
                      before: row.orderNote.previous.position,
                      after: row.orderNote.current.position,
                    })
              }
            />
          ) : (
            row.cursor && <p className="pt-1">{m.series_review_order_checked()}</p>
          )}
        </div>
        <NativeDisclosure
          label={
            <>
              {m.subject_sources()}
              <span className="sr-only"> · {nameOf(row, peers)}</span>
            </>
          }
        >
          <ul className="space-y-1 text-muted-foreground">
            <li>
              <OutsideLink href={source(item.work)} text={m.series_review_source()} /> ·{' '}
              {m.changes_revision({ revision: String(item.work.revision) })}
            </li>
            {item.edition && (
              <li>
                <OutsideLink href={source(item.edition)} text={m.series_review_edition()} /> ·{' '}
                {m.changes_revision({ revision: String(item.edition.revision) })}
              </li>
            )}
            <li>
              <OutsideLink
                href={shelfBooksHref(locale, { view: 'books', subjectId: selectedSubject(item) })}
                text={m.series_review_library()}
              />
              {library.entryRevision && ' · ' + m.changes_revision({ revision: String(library.entryRevision) })}
            </li>
          </ul>
        </NativeDisclosure>
      </div>
    </li>
  );
}
