import { FIC_PAGE_LIMIT, type FicDraft, type FicItem } from '@rezics/operations/fic';
import { FIC_FILE_BYTES, FIC_FILE_LIMIT, ficDiaryFilename } from '@rezics/operations/fic-file';
import { NativeCheckbox } from '@rezics/ui/native-checkbox';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Download } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { getLocale } from '../../paraglide/runtime.js';
import { downloadLocalBlob } from '../../shell/local-download';
import { ficCopy } from './copy';
import { discoveryLabels } from './discovery/copy';
import { useScan } from './discovery/scan';
import { Status } from './discovery/status';
import { editCopy } from './edit-copy';
import { FicEditor } from './editor';
import { fileCopy } from './file-copy';
import { formatChapter, formatFicPoint } from './point';
import { compareFicFile, portableFile, portableVersion, readFicFile } from './portable';
import { readCopy } from './read-copy';
import { covered } from './today';
import { control, message, useFic } from './visit';

type Move = { first?: string; part: number };

function Export() {
  const locale = getLocale();
  const text = ficCopy[locale];
  const labels = fileCopy[locale];
  const { shelf, viewer } = useFic();
  const [move, prepare] = useState<Move>();
  const [offered, setOffered] = useState(false);
  const [failed, setFailed] = useState(false);
  const request = useMemo(
    () =>
      move
        ? {
            first: move.first,
            initial: [] as FicDraft[],
            reduce: (before: FicDraft[], rows: FicItem[]) => [...before, ...rows.map(portableVersion)],
            enough: (rows: FicDraft[]) => rows.length + FIC_PAGE_LIMIT > FIC_FILE_LIMIT,
          }
        : undefined,
    [move],
  );
  const scan = useScan(shelf, request);
  const part = scan.pass;
  function select(next?: Move) {
    setFailed(false);
    setOffered(false);
    prepare(next);
  }
  function download() {
    if (!shelf.isCurrent() || !part || !move || part.status !== 'done' || !part.value.length) return;
    try {
      const blob = new Blob([JSON.stringify(portableFile(part.value))], { type: 'application/json' });
      if (blob.size > FIC_FILE_BYTES) throw new RangeError('Too many bytes');
      downloadLocalBlob(blob, ficDiaryFilename(move.part));
      setOffered(true);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }
  return (
    <section className="min-w-0 space-y-3 border-t pt-4">
      <h2 className="text-lg font-semibold">{labels.out}</h2>
      <p className="max-w-prose leading-relaxed text-muted-foreground">{labels.scope}</p>
      {!move ? (
        <Button type="button" className={control} variant="outline" onClick={() => select({ part: 1 })}>
          {labels.prepare}
        </Button>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {part?.status === 'done' ? (
            part.value.length ? (
              <>
                <p className="w-full font-medium">
                  #{move.part} · {part.value.length}
                </p>
                <Button className={control} type="button" onClick={download}>
                  <Download className="size-4" aria-hidden />
                  {labels.download}
                </Button>
                {part.cursor && (
                  <Button
                    className={control}
                    type="button"
                    variant="outline"
                    disabled={!offered}
                    onClick={() => select({ first: part.cursor!, part: move.part + 1 })}
                  >
                    {labels.nextFile}
                  </Button>
                )}
              </>
            ) : (
              <p>{text.noItems}</p>
            )
          ) : (
            <Status t={discoveryLabels(locale)} scan={scan} restart={() => select({ part: 1 })} />
          )}
          <Button className={control} type="button" variant="ghost" onClick={() => select()}>
            {text.cancel}
          </Button>
          {failed && <p role="alert">{readCopy[locale].unavailable}</p>}
        </div>
      )}
      {viewer && (
        <a
          className="ui-control inline-flex items-center text-destination underline underline-offset-4"
          href={'/' + locale + '/library/export'}
        >
          {labels.full}
        </a>
      )}
    </section>
  );
}

function Summary({ version }: { version: FicDraft }) {
  const locale = getLocale();
  const text = ficCopy[locale];
  const edit = editCopy[locale];
  const [open, setOpen] = useState(false);
  const rows = [
    [text.label, version.label],
    [text.author, version.author],
    [text.version, version.version],
    [text.source, version.source],
    [text.reason, version.reason],
    [text.note, version.note],
    [text.rating, version.rating],
    [text.language, version.language],
    [text.completion, version.completion && text[version.completion]],
    [text.words, version.words],
    [text.chapters, version.chapters],
    [text.fandom, version.fandom],
    [text.relationship, version.relationship],
    [text.characters, version.characters?.join(' · ')],
    [text.tags, version.tags?.join(' · ')],
    [text.warnings, version.warnings?.join(' · ') ?? text.unknownWarnings],
    [edit.work, version.subjectId],
    [edit.original, version.fandomId],
    [edit.people, version.characterIds?.join(' · ')],
    [
      text.waitFor,
      version.waiting &&
        [formatFicPoint(version.waiting, locale), version.waiting.subjectId].filter(Boolean).join(' · '),
    ],
    [
      text.canon,
      version.canon && [formatFicPoint(version.canon, locale), version.canon.subjectId].filter(Boolean).join(' · '),
    ],
  ] as const;
  return (
    <NativeDisclosure
      label={covered(version) ? edit.reveal + ' · ' + fileCopy[locale].contents : fileCopy[locale].contents}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      {open && (
        <>
          <dl className="space-y-2">
            {rows.map(
              ([title, value]) =>
                value !== undefined && (
                  <div key={title}>
                    <dt className="font-medium">{title}</dt>
                    <dd dir="auto" className="whitespace-pre-wrap">
                      {value === '' ? text.noWarnings : value}
                    </dd>
                  </div>
                ),
            )}
          </dl>
          {version.readings?.map((read, i) => (
            <p className="mt-2 break-words" key={i}>
              #{i + 1} ·{' '}
              <bdi>
                {[
                  text[read.status],
                  read.startedAt,
                  read.finishedAt,
                  read.chapter !== undefined ? formatChapter(read.chapter, locale) : undefined,
                  read.note,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </bdi>
            </p>
          ))}
        </>
      )}
    </NativeDisclosure>
  );
}

const perPage = 10;

function Review({ versions, close }: { versions: FicDraft[]; close: () => void }) {
  const { shelf, refresh } = useFic();
  const locale = getLocale();
  const text = ficCopy[locale];
  const copy = readCopy[locale];
  const labels = fileCopy[locale];
  const [items] = useState(() => versions.map((draft, index) => ({ draft, index, key: crypto.randomUUID() })));
  const [chosen, pick] = useState(new Set<number>());
  const [saved, keep] = useState(new Map<number, string>());
  const [comparison, compare] = useState<ReturnType<typeof compareFicFile>>();
  const scan = useScan(shelf, comparison);
  const incomplete = !!comparison && scan.pass?.status !== 'done';
  const matches = scan.pass?.status === 'done' ? new Set(scan.pass.value.values()) : undefined;
  const [offset, move] = useState(0);
  const [error, setError] = useState<string>();
  const [running, run] = useState(false);
  const retired = useRef(false);
  const stop = useRef(false);
  const lock = useRef(false);
  useEffect(() => {
    retired.current = false;
    return () => {
      retired.current = true;
      stop.current = true;
    };
  }, []);
  const page = items.slice(offset, offset + perPage);
  const pending = items.filter(({ index }) => chosen.has(index) && !saved.has(index));
  const selectedMatches = pending.filter(({ index }) => matches?.has(index)).map(({ index }) => index);
  const skipped = matches ? pending.filter(({ draft }) => covered(draft)).length : 0;
  const check = () => compare(compareFicFile(versions, saved));
  function toggle(indices: number[], selected: boolean) {
    const next = new Set(chosen);
    for (const index of indices)
      if (!saved.has(index)) {
        if (selected) next.add(index);
        else next.delete(index);
      }
    pick(next);
  }
  async function save() {
    if (lock.current || incomplete || !shelf.isCurrent()) return;
    lock.current = true;
    stop.current = false;
    setError(undefined);
    compare(undefined);
    run(true);
    const accepted = new Map(saved);
    try {
      for (const { draft, key, index } of pending) {
        if (stop.current || !shelf.isCurrent() || retired.current) break;
        const receipt = await shelf.commit({ kind: 'create', draft, key });
        if (!shelf.isCurrent()) break;
        accepted.set(index, receipt.id);
        if (!retired.current) keep(new Map(accepted));
      }
    } catch (reason) {
      if (!retired.current && shelf.isCurrent()) setError(message(reason));
    } finally {
      lock.current = false;
      if (!retired.current) run(false);
      if (accepted.size > saved.size && shelf.isCurrent()) refresh();
    }
  }
  const selectable = page.filter(({ index }) => !saved.has(index)).map(({ index }) => index);
  return (
    <section className="min-w-0 space-y-3" aria-busy={running}>
      <h2 className="text-lg font-semibold">
        {labels.review} · {items.length}
      </h2>
      <p className="leading-relaxed">{labels.fresh}</p>
      {!running && items.some(({ index, draft }) => !saved.has(index) && !covered(draft)) && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Button
            type="button"
            className={control}
            variant="outline"
            disabled={incomplete}
            focusableWhenDisabled
            onClick={check}
          >
            {labels.compare}
          </Button>
          {incomplete && (
            <>
              <Status t={discoveryLabels(locale)} scan={scan} restart={check} />
              <Button type="button" className={control} variant="ghost" onClick={() => compare(undefined)}>
                {text.cancel}
              </Button>
            </>
          )}
          {matches && (
            <p role="status" className="font-medium">
              {labels.same} · {matches.size}
            </p>
          )}
          {comparison && <p className="w-full leading-relaxed text-muted-foreground">{labels.criteria}</p>}
        </div>
      )}
      <fieldset disabled={running} className="min-w-0">
        {selectable.length > 1 && (
          <label className="ui-control inline-flex items-center gap-2">
            <NativeCheckbox
              checked={selectable.every((i) => chosen.has(i))}
              onChange={(event) => toggle(selectable, event.currentTarget.checked)}
            />
            {labels.pick}
          </label>
        )}
        <ul className="divide-y border-y">
          {page.map(({ index, draft }) => (
            <li key={index} className="py-2">
              <label className="ui-control flex items-center gap-3 font-semibold">
                <NativeCheckbox
                  checked={chosen.has(index)}
                  disabled={saved.has(index)}
                  onChange={(event) => toggle([index], event.currentTarget.checked)}
                />
                <span className="min-w-0">
                  #{index + 1} ·{' '}
                  <bdi>
                    {draft.waiting && covered(draft)
                      ? formatFicPoint(draft.waiting, locale)
                      : [draft.label, draft.author, draft.version].filter(Boolean).join(' · ')}
                  </bdi>
                  {matches?.has(index) && <span className="block font-normal">{labels.same}</span>}
                  {matches && !saved.has(index) && covered(draft) && (
                    <span className="block font-normal">{labels.skipped}</span>
                  )}
                </span>
                {saved.has(index) && <span>{copy.saved}</span>}
              </label>
              <Summary version={draft} />
            </li>
          ))}
        </ul>
        {items.length > perPage && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              className={control}
              disabled={!offset}
              onClick={() => move(offset - perPage)}
            >
              {text.previous}
            </Button>
            <span>
              {offset + 1}–{offset + page.length} / {items.length}
            </span>
            <Button
              type="button"
              variant="ghost"
              className={control}
              disabled={offset + page.length >= items.length}
              onClick={() => move(offset + perPage)}
            >
              {text.next}
            </Button>
          </div>
        )}
      </fieldset>
      {shelf.kind === 'device' && <p className="leading-relaxed text-muted-foreground">{copy.guest}</p>}
      <p role="status">
        {labels.chosen} · {pending.length}　{copy.saved} · {saved.size}
        {skipped > 0 && (
          <span className="block">
            {labels.skipped} · {skipped}
          </span>
        )}
      </p>
      {!!matches?.size && (
        <Button
          type="button"
          variant="outline"
          className={control}
          disabled={!selectedMatches.length}
          focusableWhenDisabled
          onClick={() => toggle(selectedMatches, false)}
        >
          {labels.uncheck} · {selectedMatches.length}
        </Button>
      )}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {running ? (
          <Button
            type="button"
            className={control}
            onClick={() => {
              stop.current = true;
            }}
          >
            {labels.stop}
          </Button>
        ) : (
          <>
            <Button
              className={control}
              type="button"
              onClick={() => void save()}
              disabled={!pending.length || incomplete}
            >
              {error ? text.retry : shelf.kind === 'device' ? copy.saveHere : text.save}
            </Button>
            <Button className={control} type="button" variant="outline" onClick={close}>
              {labels.clear}
            </Button>
          </>
        )}
      </div>
    </section>
  );
}

export function FicTransfer({ saved }: { saved: (id: string) => void }) {
  const { shelf } = useFic();
  const locale = getLocale();
  const labels = fileCopy[locale];
  const help = useId();
  const [file, show] = useState<ReturnType<typeof readFicFile>>();
  const [mounted, setMounted] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const [pending, read] = useState(false);
  const current = useRef(0);
  useEffect(() => {
    setMounted(true);
    return () => {
      current.current++;
    };
  }, []);
  async function inspect(blob: File) {
    const token = ++current.current;
    setInvalid(false);
    read(true);
    try {
      if (!blob.size || blob.size > FIC_FILE_BYTES) throw new RangeError('Invalid file size');
      const value = readFicFile(new Uint8Array(await blob.arrayBuffer()));
      if (!value) throw new TypeError('Invalid file');
      if (token === current.current && shelf.isCurrent()) show(value);
    } catch {
      if (token === current.current) setInvalid(true);
    } finally {
      if (token === current.current) read(false);
    }
  }
  const close = () => show(undefined);
  if (file?.format === 'rezics-fic-link-v1')
    return <FicEditor seed={{ source: file.source }} close={close} saved={saved} />;
  if (file) return <Review versions={file.versions} close={close} />;
  return (
    <div className="max-w-2xl min-w-0 space-y-6">
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">{labels.take}</h2>
        <div id={help} className="max-w-prose space-y-3 leading-relaxed text-muted-foreground">
          <p>{labels.help}</p>
          {shelf.kind === 'device' && <p>{readCopy[locale].guest}</p>}
        </div>
        <Input
          type="file"
          accept=".json,application/json"
          data-rezics-import={mounted && !pending && !invalid ? 'fic' : undefined}
          aria-label={labels.take}
          aria-describedby={help}
          disabled={pending}
          onChange={(event) => {
            const selected = event.target.files?.[0];
            event.target.value = '';
            if (selected) void inspect(selected);
          }}
        />
        {invalid && (
          <p role="alert" className="text-destructive">
            {labels.bad}
          </p>
        )}
      </section>
      <Export />
    </div>
  );
}
