import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { ExternalLink } from 'lucide-react';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { editionCorrectionSummary } from '../subject/reader';
import { subjectHref } from '../subject/subject-href';
import { exactRevisionHref, replySelector } from './exact-revision-href';
import { checkReplyEvidence, type ReplyEdition, type ReplyEvidence } from './reply-evidence';

/** Mounted only for the open row. Page, reader and revision changes unmount the disclosure. */
export function ReplyEditionChoice({
  id,
  reply,
  reader,
  current,
  onCheck,
  onKeep,
}: {
  id: string;
  reply: ReplyEvidence;
  reader: string | null;
  current: () => boolean;
  onKeep?: ((revision: number) => void) | undefined;
  onCheck: (subjects: string[] | null | 'retired') => boolean;
}) {
  const [edition, setEdition] = useState<ReplyEdition | null>();
  const [attempt, retry] = useState(0);
  const stillCurrent = useEffectEvent(current);
  const checked = useEffectEvent(onCheck);
  const panel = useRef<HTMLDivElement>(null);
  const locale = getLocale();
  const { postId, revisionId } = reply;
  const path = edition && subjectHref({ id, label: edition.title }, locale).href;
  useEffect(() => {
    if (!stillCurrent()) return;
    const controller = new AbortController();
    const signal = controller.signal;
    void checkReplyEvidence({ data: { postId, revisionId, reader, edition: { id, locale } }, signal })
      .then((result) => {
        if (signal.aborted || !stillCurrent()) return;
        if (result.state === 'lost') {
          checked(null);
          return;
        }
        if (result.state === 'ready') {
          if (!checked(result.subjects)) return;
          if (result.edition?.id !== id) {
            checked('retired');
            return;
          }
          return setEdition(result.edition);
        }
        setEdition(null);
      })
      .catch(() => {
        if (!signal.aborted && stillCurrent()) setEdition(null);
      });
    return () => controller.abort();
  }, [attempt, id, locale, postId, reader, revisionId]);

  useEffect(() => {
    if (edition === undefined) return;
    const row = panel.current?.parentElement;
    if (row?.contains(document.activeElement) || document.activeElement === document.body)
      row?.scrollIntoView({ block: 'nearest' });
  }, [edition]);

  return (
    <div
      ref={panel}
      className="mb-3 space-y-2 border-s-2 ps-3 text-sm wrap-anywhere"
      onClickCapture={(event) => {
        if (!current()) event.preventDefault();
      }}
    >
      {edition === undefined ? (
        <p role="status">{m.candidate_loading()}</p>
      ) : edition === null ? (
        <>
          <p role="alert">{m.reply_evidence_edition_failed()}</p>
          <Button
            type="button"
            variant="outline"
            className="ui-control"
            onClick={() => {
              panel.current?.parentElement?.querySelector('button')?.focus();
              setEdition(undefined);
              retry(attempt + 1);
            }}
          >
            {m.subject_view_retry()}
          </Button>
        </>
      ) : (
        <>
          <div role="status" className="flex flex-wrap items-baseline gap-x-3">
            <bdi className="font-medium">
              {editionCorrectionSummary(edition.fields) || m.reply_evidence_edition_unknown()}
            </bdi>
            <span className="text-muted-foreground">
              {m.board_directory_global()} · {m.changes_revision({ revision: edition.revision })}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <a
              className={buttonVariants({ className: 'ui-control' })}
              href={path + '/edit?reply=' + replySelector(reply)}
            >
              {m.reply_evidence_edition_edit()}
            </a>
            {onKeep && (
              <Button
                type="button"
                variant="outline"
                className="ui-control"
                onClick={() => current() && onKeep(edition.revision)}
              >
                {m.reply_pair_keep()}
              </Button>
            )}
            <a
              href={path + '/sources'}
              target="_blank"
              rel="noopener noreferrer"
              className="ui-touch-target inline-flex min-h-9 flex-wrap items-center gap-1 underline underline-offset-4"
            >
              {m.subject_sources()}
              <ExternalLink className="size-3.5" aria-hidden />
              <span className="sr-only">{m.catalogue_context_new_tab()}</span>
            </a>
            <a
              href={exactRevisionHref(reply, locale)}
              target="_blank"
              rel="noopener noreferrer"
              className="ui-touch-target inline-flex min-h-9 flex-wrap items-center gap-1 underline underline-offset-4"
            >
              {m.reply_evidence_back()} <bdi className="font-mono">{shortenIdentifier(revisionId)}</bdi>
              <ExternalLink className="size-3.5" aria-hidden />
              <span className="sr-only">{m.catalogue_context_new_tab()}</span>
            </a>
          </div>
        </>
      )}
    </div>
  );
}
