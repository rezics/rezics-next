import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Identifier } from './identifier';
import type { Instance, WorkbenchContribution } from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { ArrowLeft, Puzzle } from 'lucide-react';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { DesktopApi } from '../shared/desktop';
import { Failure, Pending, useAction, useRemote } from './actions';
import { PaletteResults, type CommandTarget, type PaletteSources } from './command-palette-results';
import './command-palette.css';

export type CommandPaletteProps = PaletteSources & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  api: Pick<DesktopApi, 'workbenchContext' | 'runWorkbenchCommand' | 'onExtensionsChanged' | 'onInstalledChanged'>;
  instance?: Instance | undefined;
  openGame: (game: Instance) => void;
  openCollection: (id: string) => void;
};

export function CommandPalette(props: CommandPaletteProps) {
  const { open, onOpenChange } = props;
  useEffect(() => {
    if (open) return;
    function shortcut(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.repeat ||
        event.isComposing ||
        event.altKey ||
        !(event.ctrlKey || event.metaKey) ||
        !event.shiftKey ||
        (event.key.toLowerCase() !== 'p' && event.code !== 'KeyP')
      )
        return;
      if (
        event
          .composedPath()
          .some(
            (node) =>
              node instanceof HTMLElement &&
              (node.isContentEditable ||
                node.matches(
                  'input, textarea, select, [contenteditable], [role="textbox"], [role="searchbox"], [role="combobox"]',
                )),
          )
      )
        return;
      const popups = document.querySelectorAll(
        'dialog[open], [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]',
      );
      if ([...popups].some((node) => !node.closest('[hidden], [aria-hidden="true"], [inert], [data-closed]'))) return;
      event.preventDefault();
      onOpenChange(true);
    }
    document.addEventListener('keydown', shortcut);
    return () => document.removeEventListener('keydown', shortcut);
  }, [open, onOpenChange]);
  return open ? <PaletteSession {...props} /> : null;
}

const empty: readonly WorkbenchContribution[] = [];
type Api = CommandPaletteProps['api'];

function useCommands(api: Api, scope: 'library' | 'game', instanceId?: string) {
  const read = useRemote(
    useCallback(async () => {
      if (scope === 'library') return (await api.workbenchContext()).commands;
      return instanceId ? (await api.workbenchContext(instanceId)).commands : empty;
    }, [api, scope, instanceId]),
  );
  return { ...read, commands: read.pending || read.error ? empty : (read.data ?? empty) };
}

function PaletteSession(host: CommandPaletteProps) {
  const { api, instance, instances, onOpenChange } = host;
  const search = useRef<HTMLInputElement>(null);
  const navigating = useRef(false);
  const current = instance && instances.find((game) => game.id === instance.id);
  const library = useCommands(api, 'library');
  const scoped = useCommands(api, 'game', current?.id);
  const [review, setReview] = useState<CommandTarget>();
  const [notice, setNotice] = useState('');
  const reloadLibrary = library.reload;
  const reloadGame = scoped.reload;
  useEffect(
    () =>
      api.onExtensionsChanged(() => {
        reloadLibrary();
        reloadGame();
      }),
    [api, reloadLibrary, reloadGame],
  );
  useEffect(() => api.onInstalledChanged(() => reloadGame()), [api, reloadGame]);

  // Never transfer an argument to a replaced provider or another game.
  const available =
    review &&
    (review.game
      ? review.game.id === current?.id && review.game.name === current.name && scoped.commands.includes(review.command)
      : library.commands.includes(review.command));
  useLayoutEffect(() => {
    if (review && !available) {
      setReview(undefined);
      setNotice('Available commands changed. Choose a command again.');
    }
    if (!review) search.current?.focus();
  }, [review, available]);

  return (
    <Dialog
      open
      onOpenChange={(open, details) => {
        if (!open && details.reason === 'escape-key' && review) {
          details.cancel();
          setReview(undefined);
          return;
        }
        onOpenChange(open);
      }}
    >
      <DialogContent className="command-palette" initialFocus={search} finalFocus={() => !navigating.current}>
        <DialogTitle className="ps-2 pe-9">{review ? 'Review command' : 'Command palette'}</DialogTitle>
        <DialogDescription className="sr-only">
          {review
            ? 'Check the extension and target before running this command. Escape returns to search.'
            : 'Use the arrow keys to move and Enter to open a result. Start with > for commands only. Escape closes the palette.'}
        </DialogDescription>
        <div hidden={!!review} className="min-w-0">
          <PaletteResults
            host={host}
            search={search}
            current={current}
            libraryCommands={library.commands}
            gameCommands={scoped.commands}
            pending={library.pending || scoped.pending}
            select={(entry) => {
              if (entry.kind === 'Command') {
                setNotice('');
                setReview(entry.target);
                return;
              }
              navigating.current = true;
              onOpenChange(false);
              if (entry.kind === 'Game') host.openGame(entry.game);
              else if (entry.kind === 'Collection') host.openCollection(entry.id);
              else entry.open();
            }}
          />
          {notice && (
            <p className="px-3 pt-2 text-muted-foreground" role="status">
              {notice}
            </p>
          )}
          {(library.pending || scoped.pending) && <Pending>Checking extension commands…</Pending>}
          <Failure error={library.error && 'Library commands unavailable. ' + library.error} retry={reloadLibrary} />
          <Failure error={scoped.error && 'Game commands unavailable. ' + scoped.error} retry={reloadGame} />
        </div>
        {review && available && <CommandReview api={api} target={review} back={() => setReview(undefined)} />}
      </DialogContent>
    </Dialog>
  );
}

function CommandReview({
  api,
  target: { command, game },
  back,
}: {
  api: Api;
  target: CommandTarget;
  back: () => void;
}) {
  const field = useId();
  const [argument, setArgument] = useState('');
  const [output, setOutput] = useState<string>();
  const action = useAction();
  return (
    <div className="grid min-w-0 gap-4 px-2 pb-2 wrap-anywhere">
      <div className="flex items-start gap-3">
        <Puzzle aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
        <div id={field + '-command'} className="grid gap-1">
          <strong>
            <bdi>{command.title}</bdi>
          </strong>
          <NativeDisclosure label="Verify command">
            <Identifier full value={command.id} label="Command" />
          </NativeDisclosure>
          <p>{game ? 'Game · ' + game.name : 'Library command'}</p>
        </div>
      </div>
      <Field>
        <FieldLabel htmlFor={field}>Command input (optional)</FieldLabel>
        <Input
          id={field}
          name="paletteArgument"
          autoFocus
          autoComplete="off"
          spellCheck={false}
          maxLength={4096}
          value={argument}
          disabled={action.pending}
          aria-describedby={field + '-command ' + field + '-help'}
          onChange={(event) => {
            setArgument(event.currentTarget.value);
            setOutput(undefined);
          }}
        />
        <p id={field + '-help'} className="text-xs text-muted-foreground">
          {command.extension} receives this input{game ? ' and the game name and type' : ''}
          {game?.minecraft ? ', version and loader' : ''}. Leave out passwords and tokens.
        </p>
      </Field>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="ghost" type="button" onClick={back}>
          <ArrowLeft aria-hidden="true" />
          Back to results
        </Button>
        <Button
          type="button"
          focusableWhenDisabled
          disabled={action.pending}
          onKeyDown={(event) => {
            if (event.repeat && event.key === 'Enter') event.preventDefault();
          }}
          onClick={() =>
            void action.run(async () => {
              setOutput(undefined);
              setOutput(
                await api.runWorkbenchCommand({
                  command: command.id,
                  ...(game && { instanceId: game.id }),
                  argument,
                }),
              );
            })
          }
        >
          {action.pending ? 'Running…' : 'Run command'}
        </Button>
      </div>
      <Failure error={action.error} />
      {output !== undefined && (
        <output
          htmlFor={field}
          aria-label="Command result"
          tabIndex={0}
          className="max-h-[35dvh] overflow-auto rounded-xl bg-muted p-3 whitespace-pre-wrap"
        >
          {output || 'Command completed.'}
        </output>
      )}
    </div>
  );
}
