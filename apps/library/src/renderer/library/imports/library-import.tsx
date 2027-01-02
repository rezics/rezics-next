import { IndexedPageNavigation } from '@rezics/ui/page-navigation';
import type {
  LibraryImportDesktopApi,
  LibraryImportGame,
  LibraryImportPreview,
  LibraryImportResult,
  LibraryImportSource,
} from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { RadioGroup, RadioGroupItem } from '@rezics/ui/shadcn/radio-group';
import { FolderOpen, LibraryBig } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Failure, Pending, useAction } from '../../actions';
import type { ImportCollection } from '../collections/import-collection';
import { PortraitChoice, preparePortraits, storePortraits, type Portraits } from './library-import-covers';

type Row = {
  game: LibraryImportGame;
  name: string;
  selected?: number | undefined;
  result?: LibraryImportResult | undefined;
};
const pageSize = 10;
const status = { imported: 'Added', existing: 'Already in your library', archived: 'Archived' };

function GameRow({
  row,
  update,
  disabled,
  collection,
}: {
  row: Row;
  update: (next: Row) => void;
  disabled: boolean;
  collection: ImportCollection;
}) {
  const { game, result, name, selected } = row;
  const field = useId();
  const multiple = game.candidates.length > 1;
  const finished = result && result.status !== 'error';
  const select = (id?: number) => update({ ...row, selected: id, result: undefined });
  const existing = game.candidates.find(({ id }) => id === selected)?.duplicate;
  const choices = game.candidates.map(({ id, executable, duplicate }) => {
    const unavailable =
      disabled || (!!duplicate && (duplicate.archived || !collection?.canInclude(duplicate.instanceId)));
    return (
      <div key={id} className="flex items-start gap-3 py-1 text-sm">
        {multiple ? (
          <RadioGroupItem id={field + id} value={String(id)} disabled={unavailable} aria-label={executable} />
        ) : (
          <Checkbox
            id={field + id}
            checked={selected === id}
            disabled={unavailable}
            aria-label={executable}
            onCheckedChange={(checked) => select(checked ? id : undefined)}
          />
        )}
        <FieldLabel htmlFor={field + id} className="block min-w-0 [overflow-wrap:anywhere]">
          <bdi>{executable}</bdi>
          {duplicate && (
            <span className="muted block">
              {duplicate.archived
                ? 'Archived as “' + duplicate.name + '”. Restore it from Archived instances.'
                : 'Already in your library as “' + duplicate.name + '”.'}
            </span>
          )}
        </FieldLabel>
      </div>
    );
  });

  return (
    <li className="grid min-w-0 gap-2 py-4 [overflow-wrap:anywhere]">
      <h3>
        <bdi>{game.name}</bdi>
        {game.steamAppId && <span className="muted ml-2 font-normal">Steam · {game.steamAppId}</span>}
      </h3>
      {game.otherSteamCopy && (
        <p className="muted text-sm">
          The same Steam AppID is linked to “<bdi>{game.otherSteamCopy}</bdi>”. If the game moved,
          update that installation in Settings. Adding this file creates another copy.
        </p>
      )}
      {finished ? (
        <p role="status">
          {status[result.status]} · {result.name}
        </p>
      ) : (
        <>
          {!choices.length && (
            <p className="muted text-sm">
              No supported game executable found in {game.directory}. Check the installation in Steam.
            </p>
          )}
          {multiple ? (
            <>
              <p className="muted text-sm">Choose the file you normally play.</p>
              <RadioGroup
                value={String(selected ?? '')}
                aria-label={'Executable for ' + game.name}
                onValueChange={(value) => select(value ? Number(value) : undefined)}
              >
                {choices}
                <label className="flex items-center gap-3 text-sm">
                  <RadioGroupItem value="" disabled={disabled} />
                  Skip this game
                </label>
              </RadioGroup>
            </>
          ) : (
            choices
          )}
          {selected !== undefined && !existing && (
            <Field className="mt-1">
              <FieldLabel htmlFor={field}>Library name</FieldLabel>
              <Input
                id={field}
                name={'game-' + selected}
                value={name}
                maxLength={120}
                disabled={disabled}
                aria-invalid={!name.trim()}
                onChange={(event) => update({ ...row, name: event.target.value, result: undefined })}
              />
              {!name.trim() && <p role="alert">Enter a name or skip this game.</p>}
            </Field>
          )}
          {result?.status === 'error' && <Failure error={result.message} />}
        </>
      )}
    </li>
  );
}

export function LibraryImport({
  api,
  back,
  done,
  onImported,
  collection,
}: {
  api: LibraryImportDesktopApi;
  collection?: ImportCollection;
  back: () => void;
  onImported?: ((ids: string[]) => void) | undefined;
  done: () => void;
}) {
  const action = useAction();
  const artAction = useAction();
  const [portraits, setPortraits] = useState<Portraits>(new Map());
  const [artNotice, setArtNotice] = useState('');
  const [savedNotice, setSavedNotice] = useState('');
  const reviewBusy = artAction.pending || action.pending;
  const request = useRef<string | null>(null);
  const [preview, setPreview] = useState<LibraryImportPreview>();
  const [rows, setRows] = useState<Row[]>([]);
  const [page, setPage] = useState(0);
  const [review, setReview] = useState(false);
  const [batch, setBatch] = useState(1);
  const [previousAdded, setPreviousAdded] = useState(0);
  const [continuation, setContinuation] = useState<string>();
  const [scanning, setScanning] = useState(false);
  const [sourcePicker, setSourcePicker] = useState<LibraryImportSource>();
  const heading = useRef<HTMLHeadingElement>(null);
  const selected = rows.flatMap(({ selected: id, name, game }) => {
    if (id === undefined) return [];
    const candidate = game.candidates.find((item) => item.id === id)!;
    return [
      {
        id,
        name: candidate.duplicate?.name ?? name.trim(),
        file: candidate.executable,
        existing: !!candidate.duplicate,
      },
    ];
  });
  const newGames = selected.filter((item) => !item.existing);
  const finished = previousAdded > 0 || rows.some(
    ({ result }) => result?.status === 'imported' || (collection && result?.status === 'existing'),
  );
  const added = rows.filter((row) => row.result?.status === 'imported').length;
  const failures = rows.filter((row) => row.result?.status === 'error').length;

  useEffect(
    () => () => {
      if (request.current) void api.cancelGameFolderScan(request.current).catch(() => {});
    },
    [api],
  );

  function scan(source: LibraryImportSource) {
    void action.run(async () => {
      const id = crypto.randomUUID();
      request.current = id;
      setSourcePicker(source);
      setScanning(true);
      try {
        const result = await api.scanGameFolder(source, id);
        if (result && request.current === id) {
          setPreview(result);
          setRows(result.games.map((game) => ({ game, name: game.name })));
          setPage(0);
        }
      } finally {
        setScanning(false);
      }
    });
  }

  function nextBatch() {
    if (!preview?.nextBatch || selected.length) return;
    const session = request.current;
    void action.run(async () => {
      const id = crypto.randomUUID();
      setContinuation(id);
      try {
        const result = await api.continueGameFolderScan(preview.token, id);
        if (!result || request.current !== session) return;
        setPreviousAdded((previous) => previous + added);
        setBatch((number) => number + 1);
        setSavedNotice('');
        setPreview(result);
        setRows(result.games.map((game) => ({ game, name: game.name })));
        setPage(0);
        heading.current?.focus();
      } finally {
        setContinuation(undefined);
      }
    });
  }

  function chooseArt() {
    if (!preview || preview.source !== 'steam' || !review || reviewBusy) return;
    void artAction.run(async () => {
      const input = await api.scanSteamCovers(
        preview.token,
        newGames.map((item) => item.id),
      );
      if (!input) return;
      const prepared = await preparePortraits(input);
      setPortraits(prepared.portraits);
      const count = prepared.portraits.size;
      const message = count
        ? count + ' of ' + newGames.length + ' games have a cached cover.'
        : 'No readable portraits found. You can still add the games.';
      setArtNotice(message + (prepared.limited ? ' Cache scan limit reached.' : ''));
    });
  }

  function clearArt() {
    setPortraits(new Map());
    setArtNotice('');
  }

  function confirm() {
    if (!preview || !review || !selected.length) return;
    void action.run(async () => {
      const results = await api.importScannedGames(
        preview.token,
        selected.map(({ id, name }) => ({ id, name })),
      );
      onImported?.(results.flatMap((result) => ('instanceId' in result ? [result.instanceId] : [])));
      await collection?.include(
        results.flatMap((result) =>
          'instanceId' in result
            ? [{ id: result.instanceId, name: result.name, existing: result.status === 'existing' }]
            : [],
        ),
      );
      const { saved, failed } = await storePortraits(results, portraits);
      setSavedNotice(
        [
          saved ? 'Covers saved · ' + saved : '',
          failed ? 'Some covers could not be saved. Choose a cover in the library.' : '',
        ]
          .filter(Boolean)
          .join(' · '),
      );
      clearArt();
      const byId = new Map(results.map((item) => [item.id, item]));
      const next = rows.map((row) => {
        const result = row.selected === undefined ? undefined : byId.get(row.selected);
        return result ? { ...row, result, selected: result.status === 'error' ? row.selected : undefined } : row;
      });
      setRows(next);
      setPage(
        Math.floor(
          Math.max(
            0,
            next.findIndex((row) => row.result?.status === 'error'),
          ) / pageSize,
        ),
      );
      setReview(false);
      heading.current?.focus();
    });
  }

  function reset() {
    if (request.current) void api.cancelGameFolderScan(request.current).catch(() => {});
    request.current = null;
    clearArt();
    setSavedNotice('');
    setPreview(undefined);
    setBatch(1);
    setPreviousAdded(0);
    setRows([]);
    setReview(false);
  }

  if (collection?.recovery && !action.pending) return collection.recovery;
  const first = page * pageSize;
  return (
    <section className="form-panel stack" aria-labelledby="folder-import">
      <h1 ref={heading} tabIndex={-1} id="folder-import">
        {review ? 'Confirm games' : preview ? 'Choose games' : 'Scan a folder'}
      </h1>
      {collection?.notice}
      {!preview ? (
        <>
          <p>
            Choose a folder on this computer. You’ll review the files before adding anything. Scanning works offline and
            never runs a game.
          </p>
          <div className="grid gap-2 border-b pb-5">
            <h2>Local games</h2>
            <p className="muted text-sm">Choose one game folder or a folder containing several games.</p>
            <Button className="justify-self-start" disabled={action.pending} onClick={() => scan('folder')}>
              <FolderOpen aria-hidden="true" />
              Choose games folder
            </Button>
            {sourcePicker === 'folder' && <Failure reveal error={action.error} />}
          </div>
          <div className="grid gap-2">
            <h2>Steam library</h2>
            <p className="muted text-sm">
              Choose the <strong>steamapps</strong> folder. Launcher reads local manifests and looks in common for
              installed games. Steam and a valid license may still be required to play.
            </p>
            <Button
              className="justify-self-start"
              variant="outline"
              disabled={action.pending}
              onClick={() => scan('steam')}
            >
              <LibraryBig aria-hidden="true" />
              Choose steamapps
            </Button>
            {sourcePicker === 'steam' && <Failure reveal error={action.error} />}
          </div>
          {scanning ? (
            <div className="actions">
              <Pending>Looking for games…</Pending>
              <Button variant="ghost" onClick={reset}>
                Cancel scan
              </Button>
            </div>
          ) : (
            <Button className="self-start" variant="ghost" onClick={back}>
              Back to import
            </Button>
          )}
        </>
      ) : review ? (
        <>
          <p>Add these games to your local library? The files stay where they are. Only add files you trust.</p>
          {preview.source === 'steam' && newGames.length > 0 && (
            <>
              <p className="muted">
                These entries open the selected files directly. If a game requires Steam, play it through Steam.
              </p>
              <section className="grid gap-2 border-y py-4" aria-label="Steam covers">
                <h2>
                  Local Steam covers <span className="muted text-sm font-normal">Optional</span>
                </h2>
                <p className="muted text-sm">
                  Choose Steam’s <strong>appcache/librarycache</strong> folder to preview covers for these games.
                  Checked covers are saved on this device when you add the games. Existing artwork stays in place.
                </p>
                <div className="actions">
                  <Button variant="outline" disabled={reviewBusy} onClick={chooseArt}>
                    Choose librarycache
                  </Button>
                  {!!portraits.size && (
                    <Button variant="ghost" disabled={reviewBusy} onClick={clearArt}>
                      Skip covers
                    </Button>
                  )}
                </div>
                {artAction.pending ? (
                  <Pending>Checking local covers…</Pending>
                ) : (
                  artNotice && (
                    <p role="status" className="text-sm">
                      {artNotice}
                    </p>
                  )
                )}
                <Failure error={artAction.error} />
              </section>
            </>
          )}
          <ul className="divide-y [overflow-wrap:anywhere]">
            {selected.map(({ id, file, name, existing }) => (
              <li key={id} className="py-3">
                <h3>
                  <bdi>{name}</bdi>
                  {existing && <span className="muted ml-2 text-sm">Already in your library</span>}
                </h3>
                <p className="muted text-sm">
                  <bdi>{file}</bdi>
                </p>
                {portraits.has(id) && (
                  <PortraitChoice
                    portrait={portraits.get(id)!}
                    name={name}
                    disabled={reviewBusy}
                    toggle={(included) =>
                      setPortraits((previous) => new Map(previous).set(id, { ...previous.get(id)!, included }))
                    }
                  />
                )}
              </li>
            ))}
          </ul>
          {action.pending && <Pending>Adding games…</Pending>}
          <div className="actions">
            <Button disabled={reviewBusy} onClick={confirm}>
              Add to library ({selected.length})
            </Button>
            <Button
              variant="outline"
              disabled={reviewBusy}
              onClick={() => {
                clearArt();
                setReview(false);
              }}
            >
              Edit selection
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="muted text-sm [overflow-wrap:anywhere]">
            <bdi>{preview.root}</bdi>
          </p>
          {preview.source === 'steam' && (
            <div className="grid gap-1">
              <h2>Steam · Batch {batch}{previousAdded > 0 && ' · ' + previousAdded + ' added earlier'}</h2>
              <p className="muted text-sm">
                These files open directly. Steam may still be required. A local file does not confirm ownership.
              </p>
              {preview.nextBatch && (
                <div className="actions">
                  {continuation ? (
                    <>
                      <Pending>Reading the next batch…</Pending>
                      <Button variant="outline" onClick={() => void api.cancelGameFolderScan(continuation)}>
                        Pause scan
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button disabled={action.pending || !!selected.length} variant="outline" onClick={nextBatch}>
                        Scan next batch
                      </Button>
                      <span className="muted text-sm">
                        {selected.length ? 'Add or clear your selection first.' : 'Unselected games stay behind.'}
                      </span>
                    </>
                  )}
                </div>
              )}
            </div>
          )}
          {savedNotice && <p role="status">{savedNotice}</p>}
          {preview.warnings.map((message) => (
            <p key={message} className="text-sm">
              {message}
            </p>
          ))}
          {!rows.length ? (
            <p role="status">
              {preview.source === 'steam'
                ? 'No readable Steam games in this batch.'
                : 'No supported games found. Try a smaller folder or import one executable.'}
            </p>
          ) : (
            <p role="status">
              {rows.length} found · {selected.length} selected · {added} added{collection && ' to library'}
              {failures > 0 && ' · ' + failures + ' to retry'}
            </p>
          )}
          <ul className="divide-y">
            {rows.slice(first, first + pageSize).map((row, index) => (
              <GameRow
                key={row.game.directory}
                row={row}
                collection={collection}
                disabled={action.pending}
                update={(next) => setRows((previous) => previous.map((item, i) => (i === first + index ? next : item)))}
              />
            ))}
          </ul>
          <IndexedPageNavigation
            labels={{ navigation: 'Found games' }}
            page={page + 1}
            pages={Math.ceil(rows.length / pageSize)}
            onPageChange={(target) => {
              setPage(target - 1);
              heading.current?.focus();
            }}
          />
          <div className="actions">
            {!!rows.length && (
              <Button
                disabled={action.pending || !selected.length || selected.some((item) => !item.name)}
                onClick={() => {
                  setReview(true);
                  heading.current?.focus();
                }}
              >
                Review selection ({selected.length})
              </Button>
            )}
            <Button variant="outline" disabled={action.pending} onClick={reset}>
              Scan another folder
            </Button>
            <Button variant="ghost" disabled={action.pending} onClick={finished ? done : back}>
              {finished ? 'Done' : 'Back to import'}
            </Button>
          </div>
        </>
      )}
      {preview && <Failure reveal error={action.error} />}
    </section>
  );
}
