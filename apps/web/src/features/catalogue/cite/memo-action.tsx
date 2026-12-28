import { useRouter } from '@tanstack/react-router';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { NotebookPen } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import type { MemoIntent } from '../../../knowledge/memo';
import { useMemoAccess } from '../../../knowledge/memo-access';
import { memoOwner, openSavedMemo } from '../../../knowledge/memo-return';
import { m } from '../../../paraglide/messages.js';
import { useSession } from '../../../session/query';
import { useAuthoringDeparture } from '../../../threads/authoring-departure';
import { outlineCopy } from './outline-copy';
import { OutlineReview, type OutlineInput, type ReviewWindow } from './outline-review';
import { outlineChange, type OutlineBlock } from './outline';

type Props = OutlineInput & { locked: boolean; start: () => void };
type Attempt = { title: string } & ({ intent: MemoIntent } | { memoId: string });

export function MemoAction(props: Props) {
  const session = useSession();
  return session.state === 'signed-in' && session.subject ? <MemberAction {...props} /> : null;
}

function MemberAction(props: Props) {
  const { owner, retired, access, locale, client, value } = useMemoAccess(false);
  const router = useRouter();
  if (!access || owner === retired || !access.can('create') || !access.can('read') || !access.can('revise'))
    return null;
  return (
    <Writing
      key={owner}
      {...props}
      access={access}
      locale={locale}
      open={(id) => openSavedMemo(router, client, locale, memoOwner(value.observation?.id, locale), access.current, id)}
    />
  );
}

type WritingProps = Props & {
  access: NonNullable<ReturnType<typeof useMemoAccess>['access']>;
  locale: keyof typeof outlineCopy;
  open: (id: string) => Promise<void>;
};

/** Own the frozen request above the dismissible review. Never include a binding in navigation or project data. */
function Writing({ access, locale, open, locked, start, ...input }: WritingProps) {
  const copy = outlineCopy[locale];
  const [attempt, remember] = useState<Attempt>();
  const [visible, show] = useState(false);
  const [busy, wait] = useState(false);
  const [error, report] = useState('');
  const sending = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const result = useRef<HTMLButtonElement>(null);
  const mounted = useRef(false);
  const retry = attempt && 'intent' in attempt ? attempt : undefined;
  const saved = attempt && 'memoId' in attempt ? attempt : undefined;
  useAuthoringDeparture(!!retry || busy, !!retry || busy, 'cite-memo');
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function send(blocks?: OutlineBlock[], review?: ReviewWindow) {
    if (sending.current || !access.current() || (!blocks && saved)) return;
    sending.current = true;
    wait(true);
    report('');
    try {
      let request = retry;
      if (!request) {
        if (!blocks?.[0]?.text || !review || review.signal.aborted || Date.now() >= review.until)
          return report(copy.expired);
        let change;
        try {
          change = outlineChange(blocks);
        } catch {
          return report(copy.large);
        }
        const prepared = await access.prepare();
        if (!mounted.current || !access.current()) return;
        if (prepared.state !== 'ready') return report(m.knowledge_private_unavailable());
        if (review.signal.aborted || Date.now() >= review.until) return report(copy.expired);
        request = {
          title: blocks[0].text,
          intent: { change, binding: { ...prepared.binding, idempotencyKey: crypto.randomUUID() } },
        };
      }
      const response = await access.write(request.intent);
      if (!mounted.current || !access.current()) return;
      if (response.state === 'acknowledged') remember({ title: request.title, memoId: response.receipt.memoId });
      else if (retry || response.state === 'uncertain') remember(request);
      else
        return report(
          response.state === 'unavailable' ? m.knowledge_private_unavailable() : m.knowledge_memo_rejected(),
        );
      show(false);
    } finally {
      sending.current = false;
      if (mounted.current) wait(false);
    }
  }
  return (
    <>
      {attempt && (
        <div className="flex w-full flex-wrap items-center gap-2 text-sm wrap-anywhere">
          {retry && (
            <>
              <p role="alert">
                {m.knowledge_private_uncertain()} <bdi>{retry.title}</bdi>
              </p>
              <Button
                type="button"
                className="ui-control"
                ref={result}
                disabled={busy || locked}
                onClick={() => void send()}
              >
                {copy.retry}
              </Button>
            </>
          )}
          {saved && (
            <>
              <p role="status">
                {m.notes_import_saved()} · <bdi>{saved.title}</bdi>
              </p>
              <Button
                type="button"
                className="ui-control"
                ref={result}
                disabled={locked}
                onClick={() => void open(saved.memoId)}
              >
                {m.library_report_memo_open()}
              </Button>
              <p className="text-muted-foreground">{copy.saved}</p>
            </>
          )}
        </div>
      )}
      {!retry && (
        <Button
          type="button"
          ref={trigger}
          className="ui-control"
          variant="outline"
          disabled={locked || busy || !input.rows.length}
          onClick={() => {
            report('');
            start();
            show(true);
          }}
        >
          <NotebookPen aria-hidden />
          {saved ? m.knowledge_memo_new() : copy.action}
        </Button>
      )}
      <ResponsiveDialog
        open={visible}
        onOpenChange={(next) => {
          if (!next && !sending.current) show(false);
        }}
        finalFocus={() => result.current ?? trigger.current ?? false}
        title={copy.action}
        description={copy.hint}
        closeLabel={m.editor_workbench_close()}
        className="sm:max-w-4xl"
      >
        {visible && (
          <OutlineReview {...input} locale={locale} error={error} busy={busy} close={() => show(false)} send={send} />
        )}
      </ResponsiveDialog>
    </>
  );
}
