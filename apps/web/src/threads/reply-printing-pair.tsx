import { Button } from '@rezics/ui/shadcn/button';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { useRouter } from '@tanstack/react-router';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import { Fragment, useEffect, useEffectEvent, useId, useRef, useState } from 'react';
import { normalizeBookIsbn } from '../books/catalogue/isbn-intake';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { subjectHref } from '../subject/subject-href';
import { exactRevisionHref, replySelector } from './exact-revision-href';
import { checkReplyEvidence, type ReplyEdition, type ReplyEvidence } from './reply-evidence';

type Pair = [ReplyEdition, ReplyEdition];
type Review = { pair: Pair; changed: boolean };
type Inspection = { edit?: { index: number; observed: Pair } };

const link = 'ui-touch-target inline-flex min-h-9 max-w-full flex-wrap items-center gap-1 underline underline-offset-4';

function sameReading(a: ReplyEdition, b: ReplyEdition) {
  return (
    a.id === b.id &&
    a.revision === b.revision &&
    a.title === b.title &&
    Object.entries(a.fields).every(([key, value]) => value === b.fields[key as keyof ReplyEdition['fields']])
  );
}

export function ReplyPrintingPair({
  first,
  originSubject,
  second,
  reply,
  excerpt,
  reader,
  current,
  onCheck,
  back,
}: {
  first: { id: string; revision: number };
  second: string;
  originSubject: string | undefined;
  reply: ReplyEvidence;
  excerpt: string | null | undefined;
  reader: string | null;
  current: () => boolean;
  onCheck: (subjects: string[] | null | 'retired') => boolean;
  back: () => void;
}) {
  const locale = getLocale();
  const router = useRouter();
  const tableId = useId();
  const [inspection, inspect] = useState<Inspection>({});
  const [review, show] = useState<Review | null>();
  const heading = useRef<HTMLHeadingElement>(null);
  const stillCurrent = useEffectEvent(current);
  const checked = useEffectEvent(onCheck);
  const { postId, revisionId } = reply;
  const { id, revision } = first;

  useEffect(() => {
    if (!stillCurrent()) return;
    const controller = new AbortController();
    const signal = controller.signal;
    async function load() {
      const result = await checkReplyEvidence({
        data: { postId, revisionId, reader, edition: { id, locale, compare: second } },
        signal,
      });
      if (signal.aborted || !stillCurrent()) return;
      if (result.state === 'lost') {
        checked(null);
        return;
      }
      if (result.state !== 'ready') return show(null);
      if (!checked(result.subjects)) return;
      if (result.edition?.id !== id || result.compared?.id !== second) {
        checked('retired');
        return;
      }
      const pair: Pair = [result.edition, result.compared];
      const edit = inspection.edit;
      const changed = edit
        ? !edit.observed.every((prior, i) => sameReading(prior, pair[i]!))
        : revision !== pair[0].revision;
      if (edit && !changed) {
        const target = pair[edit.index]!;
        const path = subjectHref({ id: target.id, label: target.title }, locale).href;
        // Pass the same raw selector as an editor link. The route parses it into a revision object.
        router.history.push(path + '/edit?reply=' + replySelector({ postId, revisionId }));
        return;
      }
      if (!signal.aborted && stillCurrent()) show({ pair, changed });
    }
    void load().catch(() => {
      if (!signal.aborted && stillCurrent()) show(null);
    });
    return () => controller.abort();
  }, [id, inspection, locale, postId, reader, revision, revisionId, router, second]);

  useEffect(() => {
    heading.current?.focus();
    heading.current?.parentElement?.scrollIntoView({ block: 'start' });
  }, [review]);

  const rows: [keyof ReplyEdition['fields'], string][] = [
    ['isbn', 'ISBN'],
    ['pages', m.reply_pair_pages()],
    ['format', m.literary_edition_compare_format()],
    ['date', m.book_overview_published()],
    ['publisher', m.release_search_publisher()],
    ['language', m.subject_credit_language()],
  ];
  const peers = [id, second];
  const isbn = normalizeBookIsbn(review?.pair[0].fields.isbn ?? '');
  const sharedIsbn = !!isbn && isbn === normalizeBookIsbn(review?.pair[1].fields.isbn ?? '');
  const sharedTitle = review && review.pair[0].title === review.pair[1].title;
  return (
    <div
      className="min-w-0 space-y-2 text-sm wrap-anywhere"
      onClickCapture={(event) => {
        if (!current()) event.preventDefault();
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <h3 className="text-base font-semibold" tabIndex={-1} ref={heading}>
          {m.literary_reader_editions()}
        </h3>
        <Button type="button" variant="ghost" className="ui-control" onClick={back}>
          <ArrowLeft aria-hidden className="size-4 rtl:rotate-180" /> {m.literary_edition_compare_change()}
        </Button>
      </div>
      {review === undefined ? (
        <p role="status">{m.candidate_loading()}</p>
      ) : review === null ? (
        <>
          <p role="alert">{m.literary_edition_compare_unavailable()}</p>
          <Button
            type="button"
            variant="outline"
            className="ui-control"
            onClick={() => {
              show(undefined);
              inspect({});
            }}
          >
            {m.subject_view_retry()}
          </Button>
        </>
      ) : (
        <>
          {review.changed && (
            <p role="alert" className="font-medium">
              {m.reply_pair_changed()}
            </p>
          )}
          <div className="border-s-2 ps-3">
            <a href={exactRevisionHref(reply, locale)} target="_blank" rel="noopener noreferrer" className={link}>
              {m.reply_evidence_back()} <bdi className="font-mono">{shortenIdentifier(revisionId)}</bdi>
              <ExternalLink aria-hidden className="size-3.5" />
              <span className="sr-only">{m.catalogue_context_new_tab()}</span>
            </a>
            {excerpt && <blockquote dir="auto">{excerpt}</blockquote>}
          </div>
          <p className="text-muted-foreground">{m.reply_pair_guidance()}</p>
          <table className="w-full table-fixed text-start">
            {sharedTitle && (
              <caption className="pt-2 font-medium">
                <bdi>{review.pair[0].title}</bdi>
              </caption>
            )}
            <thead>
              <tr>
                {review.pair.map((item) => (
                  <th
                    id={tableId + item.id}
                    scope="col"
                    key={item.id}
                    className="border-b px-1 py-2 text-center align-bottom font-medium sm:px-3"
                  >
                    {!sharedTitle && <bdi>{item.title}</bdi>}
                    {item.id === originSubject && <span className="block text-xs">{m.reply_pair_origin()}</span>}
                    <span className="mt-1 flex flex-wrap justify-center gap-x-2 text-xs font-normal text-muted-foreground">
                      <bdi className="font-mono">{shortenIdentifier(item.id, peers)}</bdi>
                      {m.changes_revision({ revision: item.revision })}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(([field, label]) => {
                const left = review.pair[0].fields[field];
                const right = review.pair[1].fields[field];
                const equalIsbn = field === 'isbn' && sharedIsbn;
                const different = left && right && left !== right && !equalIsbn;
                return (
                  <Fragment key={field}>
                    <tr>
                      <th
                        id={tableId + field}
                        colSpan={2}
                        className="pt-1 text-center text-xs font-normal text-muted-foreground"
                      >
                        {equalIsbn ? m.reply_pair_shared_isbn() : label}
                      </th>
                    </tr>
                    <tr>
                      {review.pair.map((item) => (
                        <td
                          key={item.id}
                          headers={tableId + item.id + ' ' + tableId + field}
                          className="border-b px-1 pb-1 text-center align-top"
                        >
                          {item.fields[field] ? (
                            <bdi className={different ? 'font-semibold' : ''}>{item.fields[field]}</bdi>
                          ) : (
                            <span className="text-muted-foreground">
                              {item.fields[field] === null ? m.reply_pair_multiple() : m.subject_compare_need_unknown()}
                            </span>
                          )}
                        </td>
                      ))}
                    </tr>
                  </Fragment>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                {review.pair.map((item, index) => (
                  <td key={item.id} className="pt-2 align-top">
                    <div className="flex flex-wrap items-center justify-center gap-x-3">
                      <Button
                        type="button"
                        className="ui-control"
                        variant="outline"
                        onClick={() => {
                          if (current()) {
                            show(undefined);
                            inspect({ edit: { index, observed: review.pair } });
                          }
                        }}
                      >
                        {m.thread_content_edit()}{' '}
                        <span className="sr-only">
                          {item.title} {shortenIdentifier(item.id, peers)}
                        </span>
                      </Button>
                      <a
                        href={subjectHref({ id: item.id, label: item.title }, locale).href + '/sources'}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={link}
                      >
                        {m.subject_sources()}
                        <ExternalLink aria-hidden className="size-3.5" />
                        <span className="sr-only">
                          {item.title} {shortenIdentifier(item.id, peers)} {m.catalogue_context_new_tab()}
                        </span>
                      </a>
                    </div>
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        </>
      )}
    </div>
  );
}
