import { FollowSignIn } from '../library/follow-sign-in';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { UserRoundPlus } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { QueryClientContext } from '@tanstack/react-query';
import {
  type ReactNode,
  lazy,
  Suspense,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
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
type Presentation = {
  returnFocus?: (() => HTMLElement | null) | undefined;
  render?: ((button: ReactNode, following: boolean) => ReactNode) | undefined;
};
type Props = Presentation & { authorId: string; handle: string; viewerId: string; isCurrent: () => boolean };

/** Observe the shell's existing session and exposure. Resolve only the author the reader chooses. */
export function PostAuthorFollow({
  authorId,
  handle,
  viewerId: reader,
  render,
  returnFocus,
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
  if (!reader && authorId && handle && source.read()?.state === 'signed-out')
    return render ? render(<FollowSignIn author={handle} full />, false) : <FollowSignIn author={handle} />;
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
    return render?.(null, false) ?? null;

  return (
    <AuthorControl
      key={JSON.stringify([authorId, handle, viewerId, owner.revision, address.key, gates.dispatch])}
      render={render}
      returnFocus={returnFocus}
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

function AuthorControl({ authorId, handle, viewerId, isCurrent, render, returnFocus }: Props) {
  const [following, setFollowing] = useState(false);
  const [open, setOpen] = useState(false);
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const active = useRef<AbortController | null>(null);
  const [intent] = useState(createFollowIntent);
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

  const text = following ? m.library_following() : m.library_follow();
  const label = `${text}: @${handle}`;
  const visible = lookup?.isCurrent() && isCurrent() ? lookup : null;
  const loading = (
    <span className="text-sm text-muted-foreground" role="status">
      {m.library_follow_loading()}
    </span>
  );
  return (
    <Dialog
      open={open}
      onOpenChange={(open) => {
        setOpen(open);
        if (open) void resolve();
      }}
    >
      {render ? (
        render(
          <DialogTrigger
            render={
              <Button
                type="button"
                variant={following ? 'outline' : 'default'}
                className="min-w-20 rounded-full px-4 pointer-coarse:min-h-11"
                aria-label={label}
              />
            }
          >
            {text}
          </DialogTrigger>,
          following,
        )
      ) : (
        <DialogTrigger render={<Button type="button" variant="ghost" size="icon" aria-label={label} title={label} />}>
          <UserRoundPlus aria-hidden />
        </DialogTrigger>
      )}
      <DialogContent finalFocus={returnFocus ?? true} className="max-h-[90dvh] gap-3 overflow-y-auto">
        <DialogTitle className="pe-8 wrap-anywhere">{label}</DialogTitle>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {visible?.targetId === undefined ? (
            loading
          ) : visible.targetId ? (
            <Suspense fallback={loading}>
              <FollowTargetControl
                targetId={visible.targetId}
                onFollowingChange={setFollowing}
                dismissPanel={() => setOpen(false)}
                labelContext={`@${handle}`}
                origin={{ lifetime: visible.request, isCurrent: visible.isCurrent }}
                intentOwner={intent}
              />
            </Suspense>
          ) : (
            <>
              <span role="status" className="text-sm text-muted-foreground">
                {m.library_follow_unavailable()}
              </span>
              <Button className="ui-control" type="button" variant="outline" onClick={() => void resolve()}>
                {m.library_follow_retry()}
              </Button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
