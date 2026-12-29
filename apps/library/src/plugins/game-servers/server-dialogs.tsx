import {
  serverLimits,
  type GameServerApi,
  type GameServerEntry,
  type Instance,
  type MinecraftStatus,
  type ServerLibrary,
} from '@rezics/launcher-contract';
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
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Copy, Play, Radio } from 'lucide-react';
import { useId, useState, type ComponentType } from 'react';
import { Failure, useAction } from '../../renderer/actions';
import { ConfirmAction } from '../../renderer/confirm-action';

export type Draft = { id?: string; server?: GameServerEntry; revision: string };
export function ServerEditor({
  api,
  draft,
  close,
  changed,
}: {
  api: GameServerApi;
  draft: Draft;
  close(): void;
  changed(library: ServerLibrary): void;
}) {
  const action = useAction();
  const prefix = useId();
  const { id, server, revision } = draft;
  const [values, set] = useState({
    name: server?.name ?? '',
    address: server?.address ?? '',
    game: server?.game ?? '',
    version: server?.version ?? '',
    region: server?.region ?? '',
  });
  const labels = { name: 'Server name', address: 'Address', game: 'Game', version: 'Version', region: 'Region' };
  function field(key: keyof typeof labels) {
    const required = key === 'name' || key === 'address';
    return (
      <Field>
        <FieldLabel htmlFor={prefix + key}>
          {labels[key]}
          {!required && ' (optional)'}
        </FieldLabel>
        <Input
          id={prefix + key}
          autoComplete="off"
          required={required}
          disabled={action.pending}
          placeholder={key === 'address' ? 'play.example.org:25565' : undefined}
          maxLength={serverLimits[key]}
          value={values[key]}
          onChange={(event) => set({ ...values, [key]: event.target.value })}
        />
      </Field>
    );
  }
  function save() {
    const { name, address, game, version, region } = values;
    const entry = {
      name: name.trim(),
      address: address.trim(),
      ...(game.trim() && { game: game.trim() }),
      ...(server?.gameId && game.trim() === (server.game ?? '') && { gameId: server.gameId }),
      ...(version.trim() && { version: version.trim() }),
      ...(region.trim() && { region: region.trim() }),
    };
    void action.run(async () =>
      changed(await api.changeGameServers({ action: 'save', revision, ...(id && { id }), server: entry })),
    );
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !action.pending) close();
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-auto">
        <DialogHeader>
          <DialogTitle>{id ? 'Edit server' : server ? 'Save server' : 'Add server'}</DialogTitle>
          <DialogDescription>Saved on this device. Use a host or IP with an optional port.</DialogDescription>
        </DialogHeader>
        <form
          className="grid min-w-0 gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          {field('name')}
          {field('address')}
          {field('game')}
          <div className="grid gap-3 sm:grid-cols-2">
            {field('version')}
            {field('region')}
          </div>
          <Failure error={action.error} />
          <DialogFooter>
            <Button type="button" variant="outline" disabled={action.pending} onClick={close}>
              Cancel
            </Button>
            <Button type="submit" disabled={action.pending}>
              Save
            </Button>
          </DialogFooter>
        </form>
        {id && (
          <div>
            <ConfirmAction
              destructive
              label="Remove server"
              disabled={action.pending}
              title="Remove saved server?"
              description={'Remove ' + server?.name + ' from Saved on this device? Recent launches will remain.'}
              confirm={async () => changed(await api.changeGameServers({ revision, action: 'remove', id }))}
            />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function StatusReadout({ status }: { status: MinecraftStatus | undefined }) {
  if (!status) return null;
  const { online, maximum, latencyMs, version, checkedAt } = status;
  const players =
    online === undefined ? undefined : online + (maximum === undefined ? '' : ' / ' + maximum) + ' online';
  return (
    <div role="status" className="grid text-sm wrap-anywhere">
      <strong>{[players, latencyMs + ' ms', version].filter(Boolean).join(' · ')}</strong>
      <span className="muted text-xs">Checked at {new Date(checkedAt).toLocaleTimeString()}</span>
    </div>
  );
}

export type Review = {
  server: GameServerEntry;
  preferred: string | undefined;
  lastStatus: MinecraftStatus | undefined;
  report(status: MinecraftStatus | undefined): void;
};

export type ServerInstallationProps = {
  instances: readonly Instance[];
  sessionActive: boolean;
  InstallationPicker: ComponentType<{ games: Instance[]; choose(id: string): void }>;
};

export function ServerReview({
  api,
  review,
  instances,
  sessionActive,
  InstallationPicker,
  close,
  launched,
}: ServerInstallationProps & {
  api: GameServerApi;
  review: Review;
  close(): void;
  launched(message: string): void;
}) {
  const { server } = review;
  const { name, address, game, region, version } = server;
  const ready = instances.filter((item) => item.kind === 'minecraft' && item.minecraft?.prepared);
  const [selection, select] = useState(review.preferred ?? (ready.length === 1 ? ready[0]?.id : undefined));
  const chosen = ready.find((item) => item.id === selection);
  const [remember, setRemember] = useState(false);
  const [copied, setCopied] = useState(false);
  const [status, setStatus] = useState(review.lastStatus);
  const [java, setJava] = useState(
    !!review.lastStatus || (!!game && /\bminecraft\b/i.test(game) && !/bedrock/i.test(game)),
  );
  const copy = useAction();
  const check = useAction();
  const join = useAction();
  const busy = join.pending || check.pending;
  const rememberId = useId();
  const suggested = status?.version ?? version;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !join.pending) close();
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-auto wrap-anywhere">
        <DialogHeader>
          <DialogTitle className="pe-5">
            <bdi>{name}</bdi>
          </DialogTitle>
          <DialogDescription>
            {[game, version, region].filter(Boolean).join(' · ') || 'Server address'}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <code dir="ltr" className="text-sm">
            {address}
          </code>
          <Button
            variant="outline"
            size="sm"
            disabled={copy.pending}
            onClick={() =>
              void copy.run(async () => {
                setCopied(false);
                await api.copyServerAddress(address);
                setCopied(true);
              })
            }
          >
            <Copy aria-hidden />
            {copied ? 'Copied' : 'Copy address'}
          </Button>
        </div>
        <Failure error={copy.error} />
        {!java ? (
          <Button variant="outline" onClick={() => setJava(true)}>
            Use Minecraft Java
          </Button>
        ) : (
          <section className="grid min-w-0 gap-3 border-t pt-4" aria-label="Minecraft Java">
            <h3 className="font-semibold">Minecraft Java</h3>
            <p className="muted text-sm">
              Checking status or joining connects to this server and shares your IP address with it.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() =>
                  void check.run(async () => {
                    setStatus(undefined);
                    review.report(undefined);
                    const current = await api.checkMinecraftServer(address);
                    setStatus(current);
                    review.report(current);
                  })
                }
              >
                <Radio aria-hidden />
                {check.pending ? 'Checking…' : 'Check status'}
              </Button>
              <StatusReadout status={status} />
            </div>
            <Failure error={check.error} />
            {sessionActive ? (
              <p role="status">Finish the current session before joining.</p>
            ) : !ready.length ? (
              <p>Prepare a Minecraft Java installation in your Library to join, or copy the address to your game.</p>
            ) : !chosen ? (
              <>
                <h4>Choose a prepared installation</h4>
                <InstallationPicker games={ready} choose={select} />
              </>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                  <div className="grid min-w-0 gap-1">
                    <strong>{chosen.name}</strong>
                    <span className="muted text-sm">
                      {chosen.minecraft?.version} · {chosen.minecraft?.loader}
                    </span>
                  </div>
                  {ready.length > 1 && (
                    <Button size="sm" variant="ghost" disabled={join.pending} onClick={() => select(undefined)}>
                      Change
                    </Button>
                  )}
                </div>
                {suggested && suggested !== chosen.minecraft?.version && (
                  <p role="status">
                    The server lists {suggested}. Check compatibility with {chosen.minecraft?.version} before joining.
                  </p>
                )}
                <p className="muted text-sm">
                  Joining needs a signed-in Minecraft account and a version with multiplayer Quick Play.
                </p>
                <Field orientation="horizontal">
                  <Checkbox
                    id={rememberId}
                    checked={remember}
                    disabled={join.pending}
                    onCheckedChange={(value) => setRemember(value === true)}
                  />
                  <FieldLabel htmlFor={rememberId}>Remember this launch in Recent on this device</FieldLabel>
                </Field>
                <Button
                  disabled={busy}
                  onClick={() =>
                    void join.run(async () => {
                      const result = await api.joinGameServer({ server, instanceId: chosen.id, remember });
                      launched(result.historyError ?? 'Started ' + chosen.name + ' for ' + name + '.');
                    })
                  }
                >
                  <Play aria-hidden />
                  {join.pending ? 'Starting…' : 'Join with Minecraft'}
                </Button>
              </>
            )}
            <Failure error={join.error} />
          </section>
        )}
      </DialogContent>
    </Dialog>
  );
}
