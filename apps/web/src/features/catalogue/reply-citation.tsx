import { Button } from '@rezics/ui/shadcn/button';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { useCallback, useEffect, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { exactRevisionHref } from '../../threads/exact-revision-href';
import { checkReplyEvidence, type ReplyEvidence } from '../../threads/reply-evidence';

type State = 'checking' | 'ready' | 'failed' | 'lost';
export type ReplySource = ReplyEvidence & { reader: string | null };

/** No draft or contributor text reaches Content. The route carries an address, never evidence of access. */
export function useReplyCitation(source: ReplySource | undefined, subject: string | undefined, locale: string) {
  const [state, setState] = useState<State>('checking');
  const [origin, setOrigin] = useState('');
  const pending = useRef<AbortController | null>(null);
  const { postId, revisionId, reader } = source ?? {};
  const verify = useCallback(async () => {
    pending.current?.abort();
    if (!subject || !postId || !revisionId || reader === undefined) {
      setState('lost');
      return false;
    }
    const controller = new AbortController();
    pending.current = controller;
    setState('checking');
    const result = await checkReplyEvidence({
      data: { postId, revisionId, reader },
      signal: controller.signal,
    }).catch(() => ({ state: 'failed' as const }));
    if (controller.signal.aborted) return false;
    const next = result.state === 'ready' ? (result.subjects.includes(subject) ? 'ready' : 'lost') : result.state;
    setState(next);
    return next === 'ready';
  }, [postId, revisionId, reader, subject]);

  useEffect(() => {
    if (!postId) return;
    setOrigin(window.location.origin);
    void verify();
    return () => pending.current?.abort();
  }, [postId, verify]);

  if (!source) return;
  const href = exactRevisionHref(source, locale);
  const url = origin + href;
  const link = state === 'ready' && (
    <a
      className="ui-touch-target inline-flex min-h-9 items-center gap-2 underline underline-offset-4"
      href={href}
      target="_blank"
      rel="noopener noreferrer"
    >
      {m.reply_evidence_back()} <bdi className="font-mono">{shortenIdentifier(source.revisionId)}</bdi>
      <span className="sr-only">{m.catalogue_context_new_tab()}</span>
    </a>
  );
  const notice = (cited: boolean) => (
    <div className="min-w-0 space-y-1 text-sm wrap-anywhere">
      {state === 'ready' ? (
        <>
          {link}
          <p className="max-w-prose text-muted-foreground">{m.reply_evidence_guidance()}</p>
        </>
      ) : state === 'checking' ? (
        <p role="status">{m.candidate_loading()}</p>
      ) : (
        <>
          <p role="alert">
            {state === 'failed'
              ? m.reply_evidence_failed()
              : cited
                ? m.reply_evidence_lost()
                : m.reply_evidence_unavailable()}
          </p>
          <Button type="button" className="ui-control" variant="outline" onClick={() => void verify()}>
            {m.subject_view_retry()}
          </Button>
        </>
      )}
    </div>
  );
  return { state, notice, verify, url, link };
}
