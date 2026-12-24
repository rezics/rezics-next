import { useSecondaryAction } from '@rezics/ui/secondary-action';
import { Button } from '@rezics/ui/shadcn/button';
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@rezics/ui/shadcn/popover';
import { QueryClientContext } from '@tanstack/react-query';
import { ChevronDown, UserRoundPlus } from 'lucide-react';
import { lazy, Suspense, useContext, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createFollowIntent } from '../library/mine-following-intent';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { browserSessionOwner, readerSessionSource, useReaderAddress } from '../reader/lifetime/index';
import { workspaceAdmission } from '../session/reader';
import { readPostAuthorFollowTarget } from './post-author-follow-read';

const FollowTargetControl = lazy(async () => {
  const producer = await import('../library/follow-target-control');
  return { default: producer.FollowTargetControl };
});
const operations = ['follow.get', 'follow.put', 'follow.delete'] as const;
type Props = { label?: boolean; authorId: string; handle: string; viewerId: string; isCurrent: () => boolean };

/** Observe the shell's existing session and exposure. Idle bylines start no queries. */
export function PostAuthorFollow({
  authorId,
  handle,
  viewerId: reader,
  label = false,
  isCurrent,
}: Omit<Props, 'viewerId'> & { viewerId: string | null }) {
  const client = useContext(QueryClientContext);
  const source = readerSessionSource(client);
  const owner = useSyncExternalStore(
    browserSessionOwner.subscribe,
    browserSessionOwner.getSnapshot,
    browserSessionOwner.getServerSnapshot,
  );
  const address = useReaderAddress(null, undefined, getLocale(), getLocale);
  const admission = useMemo(() => workspaceAdmission(client, operations), [client]);
  const gates = useSyncExternalStore(admission.subscribe, admission.read, admission.server);
  // Public review bodies carry no viewer. The independent Follow still requires the live signed-in owner.
  const viewerId = reader ?? gates.subject;
  const personal = () => {
    const session = source.read();
    return session?.state === 'signed-in' && session.subject === viewerId && !!session.csrfToken;
  };
  if (
    owner.client !== client ||
    !authorId ||
    !handle ||
    !viewerId ||
    authorId === viewerId ||
    !personal() ||
    gates.subject !== viewerId ||
    !gates.allowed[0] ||
    (!gates.allowed[1] && !gates.allowed[2])
  )
    return null;

  return (
    <AuthorPopover
      key={JSON.stringify([authorId, handle, viewerId, owner.revision, address.key, gates.dispatch])}
      label={label}
      authorId={authorId}
      handle={handle}
      viewerId={viewerId}
      isCurrent={() =>
        browserSessionOwner.getSnapshot() === owner &&
        personal() &&
        admission.read() === gates &&
        address.isCurrent() &&
        isCurrent()
      }
    />
  );
}

type Lookup = { request: AbortController; isCurrent: () => boolean; targetId?: string | null };

function AuthorPopover({ authorId, handle, viewerId, isCurrent, label }: Props) {
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const active = useRef<AbortController | null>(null);
  const [intent] = useState(createFollowIntent);
  const title = m.post_author_follow_options({ handle });
  const latest = useRef<(() => boolean) | null>(null);
  useLayoutEffect(() => {
    latest.current = isCurrent;
    return () => {
      latest.current = null;
    };
  }, [isCurrent]);
  useLayoutEffect(() => () => active.current?.abort(), []);

  async function resolve() {
    if (!latest.current?.() || !isCurrent()) return;
    active.current?.abort();
    const request = new AbortController();
    active.current = request;
    const current = () =>
      !request.signal.aborted && active.current === request && isCurrent() && latest.current?.() === true;
    setLookup({ request, isCurrent: current });
    const account = await readPostAuthorFollowTarget({ data: handle, signal: request.signal }).catch(() => null);
    if (!current()) return;
    // An unsettled command must never be replayed against a replacement Subject.
    const targetId =
      account &&
      account.authorId === authorId &&
      account.handle === handle &&
      account.authorId !== viewerId &&
      (!intent.current || intent.current.targetId === account.targetId)
        ? account.targetId
        : null;
    setLookup({ request, isCurrent: current, targetId });
  }

  const options = useSecondaryAction(() => void resolve());
  const visible = lookup && lookup.isCurrent() && isCurrent() ? lookup : null;
  const loading = <p role="status">{m.library_follow_loading()}</p>;
  return (
    <Popover
      open={!!visible}
      onOpenChange={(open) => {
        if (open) void resolve();
        else {
          active.current?.abort();
          setLookup(null);
        }
      }}
    >
      <PopoverTrigger
        render={
          <Button
            {...options}
            aria-keyshortcuts="Shift+F10"
            className="ui-touch-target"
            type="button"
            variant={label ? 'outline' : 'ghost'}
            size={label ? 'sm' : 'icon-sm'}
            aria-label={title}
            title={title}
          />
        }
      >
        <UserRoundPlus aria-hidden="true" />
        {label && (
          <>
            {m.library_follow()}
            <ChevronDown aria-hidden="true" />
          </>
        )}
      </PopoverTrigger>
      {visible ? (
        <PopoverContent align="start" className="max-w-[calc(100vw-2rem)] gap-2 wrap-anywhere">
          <PopoverTitle>{title}</PopoverTitle>
          {visible.targetId === undefined ? (
            loading
          ) : visible.targetId ? (
            <Suspense fallback={loading}>
              <FollowTargetControl
                targetId={visible.targetId}
                panelTarget={`@${handle}`}
                origin={{ lifetime: visible.request, isCurrent: visible.isCurrent }}
                intentOwner={intent}
              />
            </Suspense>
          ) : (
            <>
              <p role="status">{m.library_follow_unavailable()}</p>
              <Button className="ui-control" type="button" variant="outline" onClick={() => void resolve()}>
                {m.library_follow_retry()}
              </Button>
            </>
          )}
        </PopoverContent>
      ) : null}
    </Popover>
  );
}
