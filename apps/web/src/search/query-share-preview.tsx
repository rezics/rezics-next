import { Link2 } from 'lucide-react';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { languageDisplayName } from './language-display-name';
import { SearchTextMeaning } from './search-text-meaning';
import { useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { addressLease, browserObservation, type AddressLease } from '../session';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { locales } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { parseQueryShare, queryShareLink, shareUnavailable, type QueryShare } from './query-share';

type PreviewProps = {
  locale: string;
  changed: boolean;
  toolbar?: boolean;
  linkOnly?: boolean;
  prepare: (signal: AbortSignal) => Promise<QueryShare>;
};

/** Search retains its request/locale/session key; Web supplies the retiring reader incarnation. */
export function QuerySharePreview(props: PreviewProps) {
  const client = useQueryClient();
  const observer = useMemo(() => browserObservation(client), [client]);
  const snapshot = useSyncExternalStore(observer.subscribe, observer.getSnapshot, observer.getServerSnapshot);
  const reader = useMemo(
    () =>
      addressLease(
        () =>
          (snapshot.state === 'signed-in' || snapshot.state === 'signed-out') && observer.getSnapshot() === snapshot,
      ),
    [observer, snapshot],
  );
  const incarnation = useRef({ reader, id: 0 });
  if (incarnation.current.reader !== reader) {
    incarnation.current.reader.retire();
    incarnation.current = { reader, id: incarnation.current.id + 1 };
  }
  return <ShareVisit key={JSON.stringify([props.locale, incarnation.current.id])} {...props} reader={reader} />;
}

type Preview = { share: QueryShare; url: string | null; reason: QueryShare['reason'] };
type Visit = {
  preview?: Preview;
  preparation?: AbortController | undefined;
  clipboard?: object | undefined;
};

function ShareVisit({ locale, changed, prepare, reader, toolbar, linkOnly }: PreviewProps & { reader: AddressLease }) {
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<Preview>();
  const { share, url, reason } = preview ?? {};
  const [pending, setPending] = useState(false);
  const [copy, setCopy] = useState<'idle' | 'pending' | 'copied' | 'refused'>('idle');
  const visit = useRef<Visit | undefined>(undefined);
  const alive = useRef(true);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const link = useRef<HTMLInputElement>(null);
  const focus = useRef<{ owner: Visit; from: Element | null } | undefined>(undefined);
  const owns = (owner: Visit) => alive.current && visit.current === owner && reader.current();
  const retire = () => {
    const old = visit.current;
    visit.current = undefined;
    focus.current = undefined;
    old?.preparation?.abort();
  };
  useLayoutEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      retire();
    };
  }, []);
  useLayoutEffect(() => {
    const intent = focus.current;
    focus.current = undefined;
    if (open && intent && owns(intent.owner) && document.activeElement === intent.from) panel.current?.focus();
  }, [open]);
  const options = { locale: locales.find((entry) => entry === locale) ?? 'en' };
  const prepareVisit = async (owner: Visit) => {
    if (!owns(owner) || owner.preparation || owner.clipboard) return;
    const controller = new AbortController();
    owner.preparation = controller;
    setPending(true);
    setCopy('idle');
    let next: QueryShare;
    try {
      next = parseQueryShare(await prepare(controller.signal));
    } catch {
      next = shareUnavailable();
    }
    if (!owns(owner) || owner.preparation !== controller) return;
    owner.preparation = undefined;
    const target = queryShareLink(window.location.origin, locale, next);
    const inconsistent = next.action === 'allowed' && target.reason === 'unavailable';
    owner.preview = { share: inconsistent ? shareUnavailable() : next, ...target };
    setPreview(owner.preview);
    setPending(false);
  };
  const openVisit = () => {
    if (!alive.current || !reader.current()) return;
    if (visit.current) return;
    const owner: Visit = {};
    visit.current = owner;
    focus.current = { owner, from: document.activeElement };
    setOpen(true);
    void prepareVisit(owner);
  };
  const copyLink = async () => {
    const owner = visit.current;
    if (!owner || !owns(owner) || owner.preparation || owner.clipboard || owner.preview !== preview || !url) return;
    const command = {};
    owner.clipboard = command;
    setCopy('pending');
    let result: 'copied' | 'refused';
    try {
      await navigator.clipboard.writeText(url);
      result = 'copied';
    } catch {
      result = 'refused';
    }
    if (!owns(owner) || owner.clipboard !== command) return;
    owner.clipboard = undefined;
    setCopy(result);
  };
  const close = () => {
    const owner = visit.current;
    const restore = owner && owns(owner) && panel.current?.contains(document.activeElement);
    retire();
    setOpen(false);
    setPreview(undefined);
    setPending(false);
    setCopy('idle');
    if (restore && trigger.current?.isConnected) trigger.current.focus();
  };
  const readerReady = reader.current();
  return (
    <div className={toolbar ? 'contents' : 'min-w-0 space-y-2'}>
      <Button
        ref={trigger}
        type="button"
        variant={toolbar ? 'ghost' : 'outline'}
        className="ui-touch-target h-auto min-h-9 max-w-full gap-1 px-1.5 whitespace-normal"
        aria-expanded={open}
        disabled={!readerReady}
        aria-disabled={!readerReady}
        onClick={open ? close : openVisit}
      >
        {toolbar ? (
          <>
            <Link2 aria-hidden className="size-4" />
            {m.rwsearchshare_url({}, options)}
          </>
        ) : (
          m.search_share_action({}, options)
        )}
      </Button>
      {open && (
        <div
          data-search-link-preview
          ref={panel}
          role="region"
          aria-label={m.search_share_action({}, options)}
          tabIndex={-1}
          className="order-last max-h-[72dvh] min-w-0 w-full basis-full space-y-3 overflow-auto rounded-xl border bg-muted/40 p-4 text-sm wrap-anywhere"
          aria-busy={pending || copy === 'pending'}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              event.stopPropagation();
              close();
            }
          }}
        >
          <div className="max-w-xl space-y-3">
            {changed && <p>{m.search_share_draft({}, options)}</p>}

            {pending && <p role="status">{m.search_share_loading({}, options)}</p>}
            {share && (
              <>
                {url && share.document && (
                  <>
                    {share.document.text && (
                      <p className="text-lg font-semibold whitespace-pre-wrap break-words">{share.document.text}</p>
                    )}
                    {share.document.syntax && <SearchTextMeaning query={share.document.text} locale={locale} />}
                    <ul className="flex flex-wrap items-center gap-2">
                      {share.selections.map((label, index) => (
                        <li className="rounded-full border bg-background px-2 py-1" key={index} lang={label.language}>
                          {label.value}
                        </li>
                      ))}
                      <li>{share.document.languages.map((tag) => languageDisplayName(tag, locale)).join(' → ')}</li>
                      {share.document.sort === 'rating' && <li>{m.search_sort_rating({}, options)}</li>}
                      {share.document.sort === 'name' && <li>{m.character_person_sort_name({}, options)}</li>}
                      {share.document.sort === 'relevance' && <li>{m.search_sort_relevance({}, options)}</li>}
                    </ul>
                    {share.document.filter && (
                      <NativeDisclosure label={m.search_context_technical_details({}, options)}>
                        <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all">
                          {share.document.filter}
                        </pre>
                      </NativeDisclosure>
                    )}
                  </>
                )}
                {url ? (
                  <div className="min-w-0 space-y-2">
                    {linkOnly && <p>{m.search_share_link_only({}, options)}</p>}
                    <p className="text-muted-foreground">{m.search_share_executed({}, options)}</p>
                    {copy === 'refused' && <p role="status">{m.search_share_refused({}, options)}</p>}
                    <label className="block space-y-1 text-sm font-medium">
                      <span>{m.rwsearchshare_url({}, options)}</span>
                      <Input
                        ref={link}
                        readOnly
                        disabled={pending}
                        dir="ltr"
                        className="font-mono text-sm"
                        value={url}
                        onFocus={(event) => event.currentTarget.select()}
                      />
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        disabled={pending}
                        aria-disabled={copy === 'pending'}
                        onClick={() => void copyLink()}
                      >
                        {m.search_share_copy({}, options)}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={pending}
                        onClick={() => {
                          const owner = visit.current;
                          if (!owner || !owns(owner) || owner.preparation || owner.preview !== preview) return;
                          link.current?.focus();
                          link.current?.select();
                        }}
                      >
                        {m.search_share_select({}, options)}
                      </Button>
                    </div>
                    {copy === 'pending' && <p role="status">{m.search_share_copying({}, options)}</p>}
                    {copy === 'copied' && <p role="status">{m.search_share_copied({}, options)}</p>}
                  </div>
                ) : (
                  <p role="status">
                    {reason === 'oversized'
                      ? m.search_share_oversized({}, options)
                      : reason === 'private_context'
                        ? m.search_share_private({}, options)
                        : reason === 'unsupported'
                          ? m.search_share_unsupported({}, options)
                          : m.search_share_unavailable({}, options)}
                  </p>
                )}
              </>
            )}
            <div className="flex flex-wrap gap-2">
              {share && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={pending || copy === 'pending'}
                  onClick={() => {
                    if (visit.current) void prepareVisit(visit.current);
                  }}
                >
                  {m.search_share_retry({}, options)}
                </Button>
              )}
              <Button type="button" variant="outline" onClick={close}>
                {m.search_share_close({}, options)}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
