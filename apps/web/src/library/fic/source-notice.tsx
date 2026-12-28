import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { ficSourceLink, isFicSource, type FicSourceNotice } from '@rezics/operations/fic-source';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { ArrowUpRight } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { getLocale } from '../../paraglide/runtime.js';
import { csrfHeaders } from '../../session/browser-state';
import { threadLocation } from '../../threads/thread-href';
import { readFicEntry } from './community/actions';
import { ficCopy } from './copy';
import { ficNotice } from './notice-lookup';
import { sourceCopy } from './source-copy';

export function FicDestination({
  source,
  primary = false,
  children,
}: {
  source: string;
  primary?: boolean;
  children?: ReactNode;
}) {
  const text = sourceCopy[getLocale()];
  if (!isFicSource(source)) return <p role="alert">{text.bad}</p>;
  return (
    <div className="grid min-w-0 justify-items-start gap-1">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <a
          className={buttonVariants({
            variant: primary ? 'default' : 'outline',
            className: 'ui-control h-auto max-w-full py-2 whitespace-normal',
          })}
          href={source}
          target="_blank"
          rel="noopener noreferrer"
          referrerPolicy="no-referrer"
        >
          {text.open}
          <ArrowUpRight aria-hidden className="size-4" />
        </a>
        {children}
      </div>
      <bdi className="text-sm wrap-anywhere" dir="ltr">
        {source}
      </bdi>
      <p className="text-sm text-muted-foreground">{text.info}</p>
    </div>
  );
}

type Approval = { source: string; sourceNotice: { postId: string; revisionId: string } };
type Selection = { value?: Approval | undefined; onChange: (next: Approval | undefined) => void };
function NoticeLink({ notice }: { notice: Pick<FicSourceNotice, 'postId' | 'threadId'> }) {
  const locale = getLocale();
  return (
    <a
      className="ui-control inline-flex items-center text-destination underline underline-offset-4"
      href={threadLocation(locale, { id: notice.threadId }, undefined, notice.postId)}
    >
      {sourceCopy[locale].notice}
    </a>
  );
}

function Permission({ select }: { select?: Selection }) {
  const locale = getLocale();
  const text = sourceCopy[locale];
  const [link, setLink] = useState('');
  const [answer, setAnswer] = useState<Awaited<ReturnType<typeof ficNotice>>>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const ticket = useRef(0);
  const source = ficSourceLink(link.trim());
  useEffect(() => {
    const turn = ++ticket.current;
    void ficNotice({ data: {} })
      .then((result) => {
        if (ticket.current === turn) setAnswer(result);
      })
      .catch(() => {
        if (ticket.current === turn) setError(true);
      });
    return () => {
      ticket.current++;
    };
  }, []);
  async function check() {
    if (busy || !source) return;
    const turn = ++ticket.current;
    setBusy(true);
    setError(false);
    try {
      const result = await ficNotice({ data: { source } });
      if (turn === ticket.current) setAnswer(result);
    } catch {
      if (turn === ticket.current) setError(true);
    } finally {
      if (turn === ticket.current) setBusy(false);
    }
  }
  if (answer?.state === 'closed') return <p className="text-muted-foreground">{text.closed}</p>;
  return (
    <div className="space-y-2">
      <label className="grid gap-1 font-medium">
        {text.shared}
        <Input
          value={link}
          type="url"
          maxLength={2048}
          autoComplete="off"
          inputMode="url"
          placeholder="https://"
          disabled={busy}
          onChange={(event) => {
            setLink(event.target.value);
            setAnswer(undefined);
            setError(false);
            ticket.current++;
          }}
        />
      </label>
      {link.trim() && !source && <p role="alert">{text.bad}</p>}
      {answer?.state === 'current' && answer.notice.source === source ? (
        <div className="space-y-1">
          <bdi className="block wrap-anywhere" dir="ltr">
            {source}
          </bdi>
          <NoticeLink notice={answer.notice} />
          {select && (
            <div>
              <Button
                type="button"
                className="ui-control"
                onClick={() => {
                  const { postId, revisionId } = answer.notice;
                  select.onChange({ source, sourceNotice: { postId, revisionId } });
                }}
              >
                {text.choose}
              </Button>
            </div>
          )}
        </div>
      ) : (
        <Button
          className="ui-control"
          variant="outline"
          type="button"
          disabled={busy || !source}
          onClick={() => void check()}
        >
          {error ? ficCopy[locale].retry : text.check}
        </Button>
      )}
      {(answer?.state === 'unavailable' || error) && <p role="status">{text.unavailable}</p>}
      {!select && answer && (
        <a
          className="ui-control inline-flex items-center text-destination underline"
          href={'/' + locale + '/discussions/new/' + PAGE_GLOBAL_CONTEXT}
        >
          {text.create}
        </a>
      )}
    </div>
  );
}

export function FicAuthorControls() {
  const text = sourceCopy[getLocale()];
  return (
    <NativeDisclosure label={text.rights}>
      <div className="max-w-prose space-y-2 py-2 leading-relaxed">
        <p>{text.authors}</p>
        <Permission />
      </div>
    </NativeDisclosure>
  );
}

export function FicNoticePicker(props: Selection) {
  const locale = getLocale();
  if (props.value)
    return (
      <div className="flex flex-wrap items-center gap-2">
        <bdi dir="ltr" className="wrap-anywhere">
          {props.value.source}
        </bdi>
        <Button type="button" className="ui-control" variant="outline" onClick={() => props.onChange(undefined)}>
          {ficCopy[locale].remove}
        </Button>
      </div>
    );
  return (
    <NativeDisclosure label={sourceCopy[locale].shared}>
      <Permission select={props} />
    </NativeDisclosure>
  );
}

/** Refresh both authorities on the exact revision before handing off to a different origin. */
export function FicSourceDestination({
  source,
  viewer,
  postId,
  revisionId,
}: {
  source: string;
  viewer: string;
  postId: string;
  revisionId: string;
}) {
  const locale = getLocale();
  const text = sourceCopy[locale];
  const [approved, setApproved] = useState<FicSourceNotice>();
  const [busy, setBusy] = useState(false);
  const [unavailable, fail] = useState(false);
  const active = useRef(0);
  useEffect(() => {
    function retire() {
      active.current++;
      setApproved(undefined);
      setBusy(false);
    }
    retire();
    const hidden = () => {
      if (document.hidden) retire();
    };
    document.addEventListener('visibilitychange', hidden);
    return () => {
      active.current++;
      document.removeEventListener('visibilitychange', hidden);
    };
  }, [viewer, postId, revisionId, source]);
  useEffect(() => {
    if (!approved) return;
    const timer = setTimeout(() => setApproved(undefined), 30_000);
    return () => clearTimeout(timer);
  }, [approved]);
  async function verify() {
    if (busy) return;
    const turn = ++active.current;
    setBusy(true);
    fail(false);
    try {
      const [entry, permission] = await Promise.all([
        readFicEntry({
          data: { viewer, locale, postId, query: { view: 'details', revisionId } },
          headers: csrfHeaders(),
        }),
        ficNotice({ data: { source } }),
      ]);
      if (turn !== active.current) return;
      const words = entry?.post.words;
      if (
        permission.state === 'current' &&
        words?.kind === 'recommendation' &&
        words.source === source &&
        words.sourceNotice?.postId === permission.notice.postId &&
        words.sourceNotice.revisionId === permission.notice.revisionId
      )
        setApproved(permission.notice);
      else fail(true);
    } catch {
      if (turn === active.current) fail(true);
    } finally {
      if (turn === active.current) setBusy(false);
    }
  }
  return approved && approved.source === source ? (
    <div>
      <FicDestination source={source} />
      <NoticeLink notice={approved} />
    </div>
  ) : (
    <div className="grid justify-items-start gap-1">
      <bdi dir="ltr" className="wrap-anywhere">
        {source}
      </bdi>
      <Button variant="outline" className="ui-control" type="button" onClick={() => void verify()} disabled={busy}>
        {text.verify}
      </Button>
      {unavailable && <p role="alert">{text.unavailable}</p>}
    </div>
  );
}
