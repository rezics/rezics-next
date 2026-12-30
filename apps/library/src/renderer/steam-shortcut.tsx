import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { identityPeers } from '@rezics/ui/short-identifier';
import { installSourceLabel, type Instance } from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@rezics/ui/shadcn/dialog';
import { Input } from '@rezics/ui/shadcn/input';
import { RadioGroup, RadioGroupItem } from '@rezics/ui/shadcn/radio-group';
import { FolderOpen, Pencil } from 'lucide-react';
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { SteamAccount, SteamReview, SteamShortcutDesktopApi } from '../shared/steam-shortcuts';
import { Failure, Pending, useAction, useRemote } from './actions';
import { GameArt } from './library/shelf/library-covers';

function Account({ account, verify }: { account: SteamAccount; verify: boolean }) {
  return (
    <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
      <bdi>{account.name ?? 'Steam account'}</bdi>
      {(!account.name || verify) && <span className="text-xs text-muted-foreground tabular-nums">{account.id}</span>}
    </span>
  );
}

function Path({ value }: { value: string }) {
  return (
    <bdi dir="ltr">
      {value.split(/(?<=[\\/])/u).map((part, i) => (
        <Fragment key={i}>
          {part}
          <wbr />
        </Fragment>
      ))}
    </bdi>
  );
}

function Details({ review }: { review: SteamReview }) {
  return (
    <NativeDisclosure label="Launch command and backup">
      <dl className="mt-2 grid gap-1 text-xs">
        <dt className="text-muted-foreground">Installed Library host</dt>
        <dd>
          <Path value={review.executable} />
        </dd>
        <dt className="mt-1 text-muted-foreground">Start in</dt>
        <dd>
          <Path value={review.workingDirectory} />
        </dd>
        <dt className="mt-1 text-muted-foreground">Launch options</dt>
        <dd>
          <Path value={review.launchOptions} />
        </dd>
        <dt className="mt-1 text-muted-foreground">Backup</dt>
        <dd>{review.backup ? <Path value={review.backup} /> : 'No previous file to back up.'}</dd>
      </dl>
    </NativeDisclosure>
  );
}

export function SteamShortcutDialog({
  api,
  game,
  trigger,
  close,
}: {
  api: SteamShortcutDesktopApi;
  game: Instance;
  trigger: RefObject<HTMLButtonElement | null>;
  close: () => void;
}) {
  const [request] = useState(() => crypto.randomUUID());
  const profiles = useRemote(useCallback(() => api.readSteamAccounts(request, false), [api, request]));
  useEffect(
    () => () => {
      void api.discardSteamShortcut(request).catch(() => {});
    },
    [api, request],
  );
  const [selected, setSelected] = useState<string>();
  const accounts = profiles.data ?? [];
  const peers = identityPeers(
    accounts,
    (row) => row.id,
    (row) => [row.name],
  );
  const account = accounts.length === 1 ? accounts[0] : accounts.find((entry) => entry.id === selected);
  const [title, setTitle] = useState(game.name);
  const [review, setReview] = useState<SteamReview>();
  const [stopped, setStopped] = useState(false);
  const [added, setAdded] = useState(false);
  const action = useAction();
  const [edited, setEdited] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const source =
    game.kind === 'minecraft'
      ? 'Minecraft Java'
      : game.openSource
        ? 'REZICS'
        : game.installSource && game.installSource.platform !== 'unknown'
          ? installSourceLabel(game.installSource)
          : game.kind === 'visual-novel'
            ? 'Visual novel'
            : 'Local game';

  useLayoutEffect(() => {
    heading.current?.focus();
  }, [review, added]);

  function reset() {
    setReview(undefined);
    setStopped(false);
  }

  function edit() {
    if (review) void api.discardSteamShortcut(request, review.ticket).catch(() => {});
    reset();
  }

  async function browse() {
    setEdited(false);
    const choices = await api.readSteamAccounts(request, true);
    if (!choices) return;
    setSelected(undefined);
    profiles.accept(choices);
  }

  async function submit() {
    if (!account || !title.trim()) return;
    setEdited(false);
    if (!review) {
      const next = await api.previewSteamShortcut(request, game.id, account.id, title.trim());
      setTitle(next.title);
      setReview(next);
    } else if (stopped && !added) {
      try {
        await api.applySteamShortcut(request, review.ticket, stopped, true);
        setAdded(true);
      } catch (error) {
        reset();
        throw error;
      }
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !action.pending) close();
      }}
    >
      <DialogContent
        className="library-dialog gap-4 [overflow-wrap:anywhere] sm:max-w-lg [@media(max-height:640px)]:gap-2.5 [@media(max-height:640px)]:py-4"
        initialFocus={heading}
        finalFocus={trigger}
        showCloseButton={!action.pending}
      >
        <DialogHeader className="pr-8">
          <DialogTitle ref={heading} tabIndex={-1} className="outline-none">
            {added ? 'Added to Steam' : review ? 'Review Steam shortcut' : 'Add to Steam'}
          </DialogTitle>
          <DialogDescription>
            {review && game.kind === 'minecraft'
              ? 'Keep REZICS Library open and signed in to Minecraft when you play from Steam.'
              : added
                ? 'Open your Steam Library and choose Play.'
                : review
                  ? 'Steam will use the installed REZICS Library host.'
                  : 'Create a non-Steam shortcut on this PC.'}
          </DialogDescription>
        </DialogHeader>
        <div className="flex min-w-0 items-center gap-3">
          <span className="relative size-11 shrink-0 overflow-hidden rounded-lg">
            <GameArt game={game} compact />
          </span>
          <div className="min-w-0">
            <strong>
              <bdi>{review?.instanceName ?? game.name}</bdi>
            </strong>
            <p className="text-xs text-muted-foreground">
              <bdi>{source}</bdi>
            </p>
          </div>
        </div>
        {profiles.pending && <Pending>Looking for local Steam accounts…</Pending>}
        <Failure error={profiles.error} />
        {!profiles.pending && !profiles.error && !review && (
          <>
            <div className="grid min-w-0 gap-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">Steam account</span>
                <Button size="sm" variant="ghost" disabled={action.pending} onClick={() => void action.run(browse)}>
                  <FolderOpen /> Browse
                </Button>
              </div>
              {accounts.length ? (
                <RadioGroup
                  aria-label="Steam account"
                  className="max-h-40 gap-0 overflow-y-auto py-1"
                  disabled={action.pending}
                  value={account?.id ?? ''}
                  onValueChange={(value) => {
                    if (typeof value === 'string') {
                      setEdited(true);
                      setSelected(value);
                    }
                  }}
                >
                  {accounts.map((choice) => (
                    <label
                      key={choice.id}
                      className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 hover:bg-accent"
                    >
                      <RadioGroupItem value={choice.id} />
                      <Account account={choice} verify={peers.has(choice.id)} />
                    </label>
                  ))}
                </RadioGroup>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No accounts found. Browse to Steam’s userdata folder or one account’s config folder. Sign in to Steam
                  on this PC first if the folder is missing.
                </p>
              )}
            </div>
            <label className="grid min-w-0 gap-2 font-medium">
              Shortcut title
              <Input
                name="steamTitle"
                autoComplete="off"
                value={title}
                maxLength={160}
                disabled={action.pending}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    void action.run(submit);
                  }
                }}
                onChange={(event) => {
                  setEdited(true);
                  setTitle(event.target.value);
                }}
              />
            </label>
          </>
        )}
        {review && account && (
          <>
            <div className="flex min-w-0 items-start justify-between gap-3 border-t pt-4">
              <div className="grid min-w-0 gap-1">
                <span className="text-xs text-muted-foreground">In Steam Library</span>
                <strong>
                  <bdi>{review.title}</bdi>
                </strong>
                <Account account={account} verify />
              </div>
              {!added && (
                <Button variant="outline" size="sm" disabled={action.pending} onClick={edit}>
                  <Pencil /> Edit
                </Button>
              )}
            </div>
            <div className="grid min-w-0 gap-1">
              <p className="text-xs text-muted-foreground">{added ? 'Saved to' : 'Destination'}</p>
              <p>
                <Path value={review.destination} />
              </p>
              {!added && (
                <p className="text-xs text-muted-foreground">
                  {review.backup
                    ? 'Launcher will save a backup beside this file before adding the shortcut.'
                    : 'Launcher will create a new shortcuts file.'}
                </p>
              )}
            </div>
            <Details review={review} />
            {!added ? (
              <div className="grid gap-2 border-t pt-4">
                <p className="text-sm text-muted-foreground">
                  Choose Steam → Exit so Steam won’t overwrite this shortcut.
                </p>
                <label className="flex cursor-pointer items-start gap-3 py-1 font-medium">
                  <Checkbox
                    className="mt-0.5"
                    checked={stopped}
                    onCheckedChange={setStopped}
                    disabled={action.pending}
                  />
                  Steam and all shortcut editors are closed
                </label>
              </div>
            ) : (
              <p className="text-muted-foreground">
                To undo this addition, remove the shortcut from your Steam Library.
              </p>
            )}
          </>
        )}
        <Failure error={edited ? undefined : action.error} reveal />
        <DialogFooter>
          <Button variant={added ? 'default' : 'ghost'} disabled={action.pending} onClick={close}>
            {added ? 'Done' : profiles.error ? 'Close' : 'Cancel'}
          </Button>
          {!added && !profiles.error && (
            <Button
              disabled={action.pending || !account || !title.trim() || (!!review && !stopped)}
              onClick={() => void action.run(submit)}
            >
              {review ? (action.pending ? 'Adding…' : 'Add to Steam') : 'Review shortcut'}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
