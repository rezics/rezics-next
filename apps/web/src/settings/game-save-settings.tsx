import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { type ReactNode, type Ref, useId, useLayoutEffect, useRef, useState } from 'react';
import { AccountConfirmationDialog } from '../accounts/confirmation-dialog';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { useSettingsAmbient } from './adapters/ambient-view.tsx';
import {
  requestGameSaves,
  type RegisteredGame,
  type SaveRequest,
  type SaveResult,
  type SaveTransport,
} from './adapters/game-saves';
import { useSettingsOperation } from './adapters/shell';
import { usePreferenceRetry } from './preference-failure-retry';
import { useSettingsLiveness, type SettingsSessionOwner } from './settings-session-owner';

const action = 'ui-control';

function gameLabel(game: RegisteredGame) {
  return [game.name, game.origin, ...(game.retired ? [m.settings_game_save_retired()] : [])].join(' · ');
}

function DeleteSaves({ target, confirm }: { target: RegisteredGame; confirm: () => void }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Button ref={trigger} type="button" variant="destructive" className={action} onClick={() => setOpen(true)}>
        {m.settings_game_save_delete()}
      </Button>
      <AccountConfirmationDialog
        open={open}
        finalFocus={trigger}
        title={m.settings_game_save_confirm()}
        description={m.settings_game_save_consequences()}
        cancelLabel={m.action_cancel()}
        confirmLabel={m.settings_game_save_delete()}
        onCancel={() => setOpen(false)}
        onConfirm={() => {
          setOpen(false);
          confirm();
        }}
      >
        <p className="text-sm font-medium wrap-anywhere">
          <bdi>{target.name}</bdi> · <bdi>{target.game}</bdi>
          <br />
          <bdi dir="ltr">{target.origin}</bdi>
        </p>
      </AccountConfirmationDialog>
    </>
  );
}

function notice(result: SaveResult | null) {
  switch (result?.state) {
    case 'games':
      return result.games.length ? null : m.settings_game_save_no_games();
    case 'listed':
      return result.listing.slots.length ? null : m.settings_game_save_empty();
    case 'cleared':
      return m.settings_game_save_deleted();
    case 'conflict':
      return m.settings_game_save_conflict();
    case 'uncertain':
      return m.settings_game_save_uncertain();
    case 'denied':
    case 'failed':
      return m.settings_game_save_unavailable();
  }
}

/** Mounted only in the admitted player's active Account section. */
export function GameSaveSettings({
  owner,
  disclosure,
  trashLink,
  transport,
}: {
  owner: SettingsSessionOwner;
  disclosure?: Ref<HTMLDetailsElement>;
  trashLink?: ReactNode;
  transport?: SaveTransport;
}) {
  const id = useId();
  const ambient = useSettingsAmbient();
  const current = useSettingsLiveness(owner.isCurrent);
  const canWrite = useSettingsOperation('game_save.write');
  const [games, setGames] = useState<RegisteredGame[]>([]);
  const [target, setTarget] = useState<RegisteredGame | null>(null);
  const [result, setResult] = useState<SaveResult | null>(null);
  const [pending, setPending] = useState(false);
  const active = useRef<AbortController | null>(null);
  const expanded = useRef(false);
  const recheck = useRef<{ target: RegisteredGame; generation: number; minimumRevision: number } | null>(null);
  const [issue, setIssue] = useState<SaveResult | null>(null);
  useLayoutEffect(() => () => active.current?.abort(), []);
  const retryAt = result && 'retryAt' in result ? result.retryAt : 0;
  const waiting = usePreferenceRetry(undefined, retryAt);
  const listing = result?.state === 'listed' ? result.listing : null;

  async function run(request: SaveRequest) {
    const token = owner.credential();
    if (!token || !current() || active.current || ambient.now() < retryAt) return;
    if (request.op === 'clear' && (!canWrite || !listing?.writable || !listing.slots.length)) return;
    const controller = new AbortController();
    active.current = controller;
    setPending(true);
    if (!recheck.current) setIssue(null);
    if (request.op === 'list' && request.target !== target) {
      setTarget(request.target);
      setResult(null);
    }
    let response = await requestGameSaves(request, token, ambient, controller.signal, transport);
    if (!current() || controller.signal.aborted) return;
    if (
      request.op === 'clear' &&
      (response.state === 'conflict' || response.state === 'uncertain') &&
      !response.retryAt
    ) {
      // Keep the outcome separate. A slot list can never acknowledge deletion.
      setIssue(response);
      setResult(null);
      recheck.current = {
        target: request.target,
        generation: request.reviewed.generation,
        minimumRevision: request.reviewed.revision + (response.state === 'conflict' ? 1 : 0),
      };
      if (!expanded.current) {
        active.current = null;
        setPending(false);
        return;
      }
      response = await requestGameSaves(
        { op: 'list', target: request.target },
        token,
        ambient,
        controller.signal,
        transport,
      );
      if (!current() || controller.signal.aborted) return;
    }
    const previous = recheck.current;
    if (previous && response.state === 'listed') {
      if (response.listing.generation !== previous.generation) response = { state: 'denied', retryAt: 0 };
      else if (response.listing.revision < previous.minimumRevision) response = { state: 'failed', retryAt: 0 };
    }
    recheck.current = null;
    active.current = null;
    if (response.state === 'denied') {
      setIssue(null);
      setGames([]);
      setTarget(null);
    } else if (response.state === 'games') {
      setGames(response.games);
    }
    setResult(response);
    setPending(false);
  }

  if (!current()) return null;
  const items = games.map((game) => ({ value: game.game, label: gameLabel(game) }));
  const bytes = new Intl.NumberFormat(getLocale());
  return (
    <NativeDisclosure
      ref={disclosure}
      label={m.settings_game_save_heading()}
      className="border-t border-border pt-2"
      onToggle={(event) => {
        if (event.target !== event.currentTarget) return;
        expanded.current = event.currentTarget.open;
        if (!expanded.current) {
          if (recheck.current) {
            active.current?.abort();
            active.current = null;
            setPending(false);
          }
          return;
        }
        if (pending) return;
        if (recheck.current) void run({ op: 'list', target: recheck.current.target });
        else if (!result) void run({ op: 'games' });
      }}
    >
      <div className="grid min-w-0 gap-3 wrap-anywhere">
        <p className="text-muted-foreground">{m.settings_game_save_access()}</p>
        {games.length > 0 && (
          <Field className="min-w-0">
            <FieldLabel htmlFor={id}>{m.settings_game_save_choose()}</FieldLabel>
            <Select<string, false>
              items={items}
              value={target?.game ?? null}
              disabled={pending || waiting}
              onValueChange={(value) => {
                const game = games.find((entry) => entry.game === value);
                if (game && game !== target) void run({ op: 'list', target: game });
              }}
            >
              <SelectTrigger id={id} className="max-w-full whitespace-normal w-full min-w-0 data-[size=default]:h-auto">
                <SelectValue className="min-w-0 wrap-anywhere" placeholder={m.settings_game_save_placeholder()} />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                <SelectGroup>
                  {items.map(({ value, label }) => (
                    <SelectItem
                      key={value}
                      value={value}
                      className="[&>span:first-child]:min-w-0 [&>span:first-child]:shrink"
                    >
                      <span className="whitespace-normal wrap-anywhere">{label}</span>
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
        )}
        <p role="status" className="text-muted-foreground empty:sr-only">
          {!pending && issue && <span className="block">{notice(issue)}</span>}
          {pending ? m.settings_game_save_loading() : notice(result)}
          {waiting && ` ${m.settings_retry_wait()}`}
        </p>
        {listing && listing.slots.length > 0 && (
          <ul className="min-w-0 divide-y divide-border">
            {listing.slots.map((slot) => (
              <li key={slot.name} className="flex flex-wrap justify-between gap-x-4 py-2">
                <bdi>{slot.name}</bdi>
                <span className="tabular-nums text-muted-foreground">
                  {m.settings_game_save_bytes({ bytes: bytes.format(slot.bytes) })}
                </span>
              </li>
            ))}
          </ul>
        )}
        {(target || (result && !games.length)) && (
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            {result?.state === 'cleared' && !pending && trashLink}
            <Button
              type="button"
              variant="outline"
              className={action}
              disabled={pending || waiting}
              onClick={() => void run(target ? { op: 'list', target } : { op: 'games' })}
            >
              {m.settings_reload()}
            </Button>
            {target &&
              listing &&
              listing.slots.length > 0 &&
              !pending &&
              (canWrite && listing.writable ? (
                <DeleteSaves target={target} confirm={() => void run({ op: 'clear', target, reviewed: listing })} />
              ) : (
                <p className="text-muted-foreground">{m.settings_game_save_read_only()}</p>
              ))}
          </div>
        )}
      </div>
    </NativeDisclosure>
  );
}
