import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { useRouter } from '@tanstack/react-router';
import { useLayoutEffect, useRef, useState } from 'react';
import { DocumentBody } from '../document-body';
import { m } from '../paraglide/messages.js';
import { firstPageMemo } from './first-page-blocks';
import { firstPageCopy } from './first-page-copy';
import type { PageWriting } from './first-page-file';
import { firstMemoCopy } from './first-page-memo-copy';
import type { MemoIntent, MemoReceipt } from './memo';
import { useMemoAccess } from './memo-access';
import { memoOwner, openSavedMemo } from './memo-return';
import type { MemoOperations } from './memo-workspace';
import { knowledgeControl } from './workspace';

type Review = { draft: PageWriting; change: ReturnType<typeof firstPageMemo> };
export type SavedPageMemo = { owner: string; draft: PageWriting; receipt: MemoReceipt };
type Props = {
  viewer: string;
  csrfToken: string;
  locale: string;
  draft: PageWriting;
  customDetails: boolean;
  empty: boolean;
  disabled: boolean;
  saved: SavedPageMemo | undefined;
  current: () => boolean;
  onCommand: (unresolved: boolean) => void;
  onSaved: (memo: SavedPageMemo) => void;
};

export function FirstPageMemo(props: Props) {
  const router = useRouter();
  const { client, value, locale, access, viewer, csrfToken, retired, owner } = useMemoAccess(false);
  if (
    !access ||
    viewer !== props.viewer ||
    csrfToken !== props.csrfToken ||
    locale !== props.locale ||
    owner === retired ||
    !access.can('create')
  )
    return <p className="text-sm text-muted-foreground">{firstPageCopy(props.locale).advice}</p>;
  return (
    <Capture
      {...props}
      key={owner}
      owner={owner}
      access={access}
      copy={firstMemoCopy[locale] ?? firstMemoCopy.en}
      openMemo={(id) =>
        openSavedMemo(router, client, locale, memoOwner(value.observation?.id, locale), access.current, id)
      }
    />
  );
}

function Capture({
  locale,
  owner,
  access,
  copy,
  draft,
  customDetails,
  empty,
  disabled,
  saved,
  current,
  onCommand,
  onSaved,
  openMemo,
}: Props & {
  owner: string;
  access: MemoOperations;
  copy: typeof firstMemoCopy.en;
  openMemo: (id: string) => Promise<void>;
}) {
  const [review, show] = useState<Review>();
  const [retry, retain] = useState<{ review: Review; intent: MemoIntent }>();
  const [busy, sending] = useState(false);
  const [failure, fail] = useState('');
  const locked = useRef(false);
  const live = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const result = useRef<HTMLParagraphElement>(null);
  const status = useRef<HTMLParagraphElement>(null);
  const recent = saved?.owner === owner ? saved : undefined;
  const acknowledged = recent && recent.draft === draft;
  const settled = recent && recent.draft === review?.draft;
  const open =
    recent && access.can('read')
      ? () => {
          if (access.current() && current()) void openMemo(recent.receipt.memoId);
        }
      : undefined;
  const start = retry
    ? m.knowledge_private_retry_save()
    : recent
      ? m.library_report_memo_copy()
      : m.library_report_memo_save();

  useLayoutEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      onCommand(false);
    };
  }, [onCommand]);
  useLayoutEffect(() => {
    if (review && !busy && (failure || settled || retry)) result.current?.focus();
  }, [review, busy, failure, settled, retry]);

  async function save() {
    if (
      locked.current ||
      !review?.change ||
      settled ||
      disabled ||
      !access.current() ||
      !access.can('create') ||
      !current() ||
      (retry ? retry.review !== review : review.draft !== draft)
    )
      return;
    locked.current = true;
    sending(true);
    onCommand(true);
    fail('');
    let unresolved = !!retry;
    try {
      let intent = retry?.intent;
      if (!intent) {
        const prepared = await access.prepare();
        if (!live.current || !access.current()) return;
        if (prepared.state !== 'ready' || !current() || !access.can('create')) {
          fail(m.knowledge_private_unavailable());
          return;
        }
        intent = { change: review.change, binding: { ...prepared.binding, idempotencyKey: crypto.randomUUID() } };
      }
      const response = await access.write(intent);
      if (!live.current || !access.current() || response.state === 'retired') return;
      if (response.state === 'acknowledged') {
        unresolved = false;
        retain(undefined);
        onSaved({ owner, draft: review.draft, receipt: response.receipt });
      } else if (retry || response.state === 'uncertain') {
        // A rejection on a later attempt cannot settle a missing first reply.
        unresolved = true;
        retain({ review, intent });
      } else {
        fail(response.state === 'unavailable' ? m.knowledge_private_unavailable() : m.knowledge_memo_rejected());
      }
    } finally {
      locked.current = false;
      if (live.current) {
        onCommand(unresolved);
        sending(false);
      }
    }
  }

  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <p ref={status} tabIndex={-1} className="min-w-40 flex-1 break-words text-sm text-muted-foreground" role="status">
        {retry
          ? retry.review.draft === draft
            ? copy.retry
            : m.knowledge_private_uncertain()
          : acknowledged
            ? copy.saved
            : recent
              ? copy.later
              : copy.draft}
      </p>
      {(!acknowledged || open) && (
        <Button
          type="button"
          ref={trigger}
          variant="outline"
          className={knowledgeControl}
          disabled={disabled || (!retry && !acknowledged && empty)}
          aria-haspopup={acknowledged ? undefined : 'dialog'}
          onClick={() => {
            if (!current() || !access.current() || locked.current) return;
            if (acknowledged) return open?.();
            fail('');
            show(retry?.review ?? { draft, change: customDetails ? undefined : firstPageMemo(draft) });
          }}
        >
          {acknowledged ? m.library_report_memo_open() : start}
        </Button>
      )}
      <ResponsiveDialog
        open={!!review}
        onOpenChange={(next) => {
          if (!next && !locked.current) show(undefined);
        }}
        title={m.library_report_memo_save()}
        description={review?.change ? copy.review : customDetails ? copy.details : copy.unsupported}
        closeLabel={m.editor_workbench_close()}
        finalFocus={() => trigger.current ?? status.current ?? false}
      >
        {review && (
          <div className="min-w-0 space-y-3">
            {review.change && (
              <div className="min-w-0 [overflow-wrap:anywhere]">
                <DocumentBody document={review.change.body} locale={locale} />
              </div>
            )}
            {(failure || retry || settled || busy) && (
              <p ref={result} tabIndex={-1} role="status" className="text-sm font-medium">
                {busy ? m.settings_saving() : failure || (retry ? copy.retry : acknowledged ? copy.saved : copy.later)}
              </p>
            )}
            <div className="flex min-w-0 flex-wrap justify-end gap-2">
              <Button
                type="button"
                className={knowledgeControl}
                variant="outline"
                disabled={busy}
                onClick={() => show(undefined)}
              >
                {firstPageCopy(locale).resume}
              </Button>
              {settled
                ? acknowledged &&
                  open && (
                    <Button type="button" className={knowledgeControl} onClick={open}>
                      {m.library_report_memo_open()}
                    </Button>
                  )
                : review.change && (
                    <Button
                      type="button"
                      className={knowledgeControl}
                      disabled={busy || disabled}
                      onClick={() => void save()}
                    >
                      {retry || recent ? start : m.knowledge_memo_save()}
                    </Button>
                  )}
            </div>
          </div>
        )}
      </ResponsiveDialog>
    </div>
  );
}
