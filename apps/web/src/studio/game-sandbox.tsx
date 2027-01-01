import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Check, CloudOff, Download, Lightbulb, LightbulbOff, Radio, RefreshCw, Trophy } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@rezics/ui/shadcn/alert-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { downloadLocalBlob } from '../shell/local-download';
import { PageHeading } from '../shell/page-heading';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { browserObservation } from '../reader/lifetime';
import { browserGameHost, openGame, previewScores, turnLimit, type GameSnapshot } from '../game-saves/game-services';
import { acknowledge, fiveLights, flip, lamps, loadLights } from '../game-saves/five-lights';
import sdk from '../game-saves/game-services.ts?raw';
import sample from '../game-saves/five-lights.ts?raw';
import { gameSandboxTitle } from './game-sandbox-title';
import { sandboxCopy } from './game-sandbox-copy';

type Props = { locale: Locale; accountId: string };

export default function GameSandbox({ locale, accountId }: Props) {
  const observation = browserObservation(useQueryClient());
  const owner = useSyncExternalStore(observation.subscribe, observation.getSnapshot, observation.getServerSnapshot);
  const current = useCallback(() => observation.getSnapshot() === owner, [observation, owner]);
  if (owner.state !== 'signed-in' || owner.observation.subject !== accountId) {
    return <p role="status">{m.studio_workspace_loading({}, { locale })}</p>;
  }
  return <Session key={owner.observation.id} locale={locale} accountId={accountId} current={current} />;
}

type Command = 'read' | 'replay' | 'resend' | 'clear' | number;

function Session({ locale, accountId, current }: Props & { current: () => boolean }) {
  const words = sandboxCopy[locale];
  const [snapshot, show] = useState<GameSnapshot>();
  const [connected, connect] = useState(false);
  const [status, report] = useState<'busy' | 'ready' | 'failure' | 'replayed'>('busy');
  const running = useRef(false);
  const [confirming, confirm] = useState(false);
  const cancel = useRef<HTMLButtonElement>(null);
  const [target, changeTarget] = useState(8);
  const [aggregate, changeStat] = useState<'best' | 'sum'>('best');
  const [order, changeOrder] = useState<'low' | 'high'>('low');

  const execute = useCallback(
    async (command: Command, previous?: GameSnapshot, online = false) => {
      if (!current() || running.current) return;
      running.current = true;
      report('busy');
      try {
        const game = openGame(fiveLights(), browserGameHost('studio.' + accountId, current));
        const last = previous?.turns.at(-1)?.id ?? null;
        let state = game.snapshot();
        if (typeof command === 'number') {
          state = await game.record(flip(previous?.save ?? null, command), last);
          if (online) state = await game.replay(acknowledge);
        } else if (command === 'clear') {
          state = await game.clear(last);
          connect(false);
        } else if (command !== 'read') {
          state = await game.replay(acknowledge, command === 'resend');
          connect(true);
        }
        if (!current()) return;
        for (const turn of state.turns) loadLights(turn.save);
        show(state);
        report(command === 'replay' || command === 'resend' ? 'replayed' : 'ready');
      } catch {
        if (current()) report('failure');
      } finally {
        running.current = false;
      }
    },
    [accountId, current],
  );

  useEffect(() => {
    void execute('read');
    const online = () => void execute('replay');
    const offline = () => connect(false);
    window.addEventListener('online', online);
    window.addEventListener('offline', offline);
    return () => {
      window.removeEventListener('online', online);
      window.removeEventListener('offline', offline);
    };
  }, [execute]);

  if (status === 'failure') {
    return (
      <div className="grid justify-items-start gap-3">
        <p role="alert">{words.failure}</p>
        <Button className="ui-control" onClick={() => void execute('read')}>
          {m.studio_revision_refresh({}, { locale })}
        </Button>
      </div>
    );
  }
  if (!snapshot) return <p role="status">{m.studio_workspace_loading({}, { locale })}</p>;
  const { turns, sent, save } = snapshot;
  const { lights, moves } = loadLights(save);
  const rules = fiveLights(target, aggregate, order);
  const { stats, unlocked, boards } = previewScores(rules, turns);
  const finishes = boards[0]!.entries;
  const busy = status === 'busy';
  const full = turns.length >= turnLimit;
  const format = new Intl.NumberFormat(locale);
  const selectClass = 'ui-control rounded-md border bg-background px-2 text-foreground';
  return (
    <>
      <header className="grid gap-2">
        <PageHeading>{gameSandboxTitle[locale]}</PageHeading>
        <p className="text-sm text-muted-foreground">{words.scope}</p>
      </header>
      <section
        aria-labelledby="lights-title"
        className="grid min-w-0 gap-5 sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] sm:gap-8"
      >
        <div className="grid content-start gap-3">
          <h2 id="lights-title" className="text-xl font-semibold">
            {words.game}
          </h2>
          <p className="text-sm">{words.goal}</p>
          <div dir="ltr" className="grid grid-cols-5 gap-2">
            {lamps.map((lamp) => {
              const lit = Boolean(lights & (1 << lamp));
              const Icon = lit ? Lightbulb : LightbulbOff;
              return (
                <button
                  key={lamp}
                  type="button"
                  aria-pressed={lit}
                  aria-label={words.light + ' ' + (lamp + 1)}
                  className={cn(
                    'ui-control grid min-h-20 place-content-center justify-items-center gap-1 rounded-xl border font-medium focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60',
                    lit
                      ? 'border-amber-400 bg-amber-100 text-amber-950 hover:bg-amber-200'
                      : 'bg-muted text-muted-foreground hover:bg-accent',
                  )}
                  disabled={busy || full}
                  onClick={() => void execute(lamp, snapshot, connected)}
                >
                  <Icon className="size-6" aria-hidden />
                  {lamp + 1}
                </button>
              );
            })}
          </div>
          <p role="status" className="text-sm font-medium">
            {full ? words.full : lights === 31 ? words.round : words.moves + ' · ' + format.format(moves)}
          </p>
        </div>
        <div className="grid content-start gap-4 border-t pt-4 sm:border-s sm:border-t-0 sm:ps-6 sm:pt-0">
          <dl className="grid grid-cols-2 gap-2 text-sm">
            {(
              [
                [words.wins, stats.wins!],
                [words[aggregate], stats.points!],
              ] as const
            ).map(([label, value]) => (
              <div key={label}>
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="text-2xl font-semibold tabular-nums">{format.format(value)}</dd>
              </div>
            ))}
          </dl>
          <div className="grid gap-1 text-sm">
            <div className="flex flex-wrap items-center gap-2 font-medium">
              <Trophy className="size-4" aria-hidden />
              {words.award}
              {unlocked.length > 0 ? (
                <span className="inline-flex items-center gap-1">
                  <Check className="size-4" aria-hidden />
                  {words.unlocked}
                </span>
              ) : null}
            </div>
            <progress
              value={Math.min(target, stats.points!)}
              aria-label={words.award}
              max={target}
              className="h-2 w-full accent-primary"
            />
            <p className="text-muted-foreground">
              {words.target} · {target}
            </p>
          </div>
          <section>
            <h3 className="font-medium">{words.board}</h3>
            {finishes.length ? (
              <ol className="mt-1 list-inside list-decimal text-sm">
                {finishes.slice(0, 5).map(({ id, turn, value }) => (
                  <li key={id}>
                    {words.event} {turn} · {words.moves} {value}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-sm text-muted-foreground">{words.first}</p>
            )}
          </section>
        </div>
      </section>

      <section className="grid gap-2 border-t pt-4" aria-labelledby="replay-title">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 id="replay-title" className="flex flex-wrap items-center gap-2 font-semibold">
              {connected ? (
                <Radio aria-hidden className="size-4" />
              ) : (
                <>
                  <CloudOff aria-hidden className="size-4" />
                  {words.offline} ·{' '}
                </>
              )}
              {words.received} {sent}/{turns.length}
            </h2>
            {status === 'replayed' && (
              <p role="status" className="text-sm text-muted-foreground">
                {words.replayed}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              className="ui-control"
              variant={connected ? 'outline' : 'default'}
              disabled={busy}
              onClick={() => (connected ? connect(false) : void execute('replay'))}
            >
              {connected ? words.pause : words.connect}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="ui-control"
              disabled={busy || !connected || !turns.length}
              onClick={() => void execute('resend')}
            >
              <RefreshCw aria-hidden />
              {words.resend}
            </Button>
          </div>
        </div>
        <details>
          <summary className="ui-control cursor-pointer py-2 text-sm">
            {words.log} · {turns.length}/{turnLimit}
          </summary>
          <ol className="max-h-56 overflow-auto text-sm tabular-nums">
            {turns.map((turn, i) => (
              <li className="flex flex-wrap items-center justify-between gap-2 border-t py-2" key={turn.id}>
                <span>
                  {words.event} {i + 1} · {words.moves} {loadLights(turn.save).moves} · +{turn.values.points}
                </span>
                <span className="text-muted-foreground">{i < sent ? words.received : words.offline}</span>
              </li>
            ))}
          </ol>
        </details>
      </section>

      <details className="border-t pt-2">
        <summary className="ui-control cursor-pointer py-2 font-medium">{words.rules}</summary>
        <p className="text-sm text-muted-foreground">{words.preview}</p>
        <div className="my-4 grid gap-3 text-sm sm:grid-cols-3">
          <label className="grid gap-1">
            {words.stat}
            <select
              className={selectClass}
              value={aggregate}
              onChange={(e) => changeStat(e.target.value === 'sum' ? 'sum' : 'best')}
            >
              <option value="best">{words.best}</option>
              <option value="sum">{words.sum}</option>
            </select>
          </label>
          <label className="grid gap-1">
            {words.target}
            <select className={selectClass} value={target} onChange={(e) => changeTarget(Number(e.target.value))}>
              {Array.from({ length: 9 }, (_, i) => (
                <option value={i + 1} key={i}>
                  {i + 1}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1">
            {words.board}
            <select
              className={selectClass}
              value={order}
              onChange={(e) => changeOrder(e.target.value === 'high' ? 'high' : 'low')}
            >
              <option value="low">{words.low}</option>
              <option value="high">{words.high}</option>
            </select>
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['game-services.ts', sdk],
              ['five-lights.ts', sample],
              ['rules.json', JSON.stringify(rules, null, 2)],
            ] as const
          ).map(([name, body]) => (
            <Button
              key={name}
              className="ui-control"
              variant="outline"
              onClick={() => downloadLocalBlob(new Blob([body], { type: 'text/plain;charset=utf-8' }), name)}
            >
              <Download aria-hidden />
              {name}
            </Button>
          ))}
        </div>
      </details>

      {turns.length > 0 && (
        <AlertDialog open={confirming} onOpenChange={confirm}>
          <AlertDialogTrigger
            render={
              <Button variant="ghost" className="ui-control justify-self-start text-muted-foreground" disabled={busy} />
            }
          >
            {words.clear}
          </AlertDialogTrigger>
          <AlertDialogContent initialFocus={cancel}>
            <AlertDialogTitle>{words.clear}</AlertDialogTitle>
            <AlertDialogDescription>{words.confirm}</AlertDialogDescription>
            <AlertDialogFooter>
              <AlertDialogCancel ref={cancel} className="ui-control">
                {m.action_cancel({}, { locale })}
              </AlertDialogCancel>
              <AlertDialogAction
                className="ui-control"
                variant="destructive"
                onClick={() => {
                  confirm(false);
                  void execute('clear', snapshot);
                }}
              >
                {words.clear}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </>
  );
}
