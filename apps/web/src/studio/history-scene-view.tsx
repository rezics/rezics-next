import type { DocumentSnapshot } from '@rezics/document';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { readWithin } from '../kernel/read-deadline';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { ResourceIdentifier } from '../resource-identifier';
import { sceneIndex, type SceneRange } from './chapter-scene';
import { sceneCopy } from './chapter-scene-copy';
import { ScenePicker, ScenePreview, scenePager } from './chapter-scene-view';
import { fitsHistoryScene } from './history-scene';
import { historySceneCopy } from './history-scene-copy';
import type { ManuscriptView } from './manuscript-contract';
import type { ManuscriptEditorVisit } from './manuscript-editor-visit';
import { manuscriptCopy } from './manuscript-editor-copy';

export type SceneInsertion = Exclude<Awaited<ReturnType<ManuscriptEditorVisit['insertScene']>>, void | string>;
export type HistorySceneHost = {
  visit: ManuscriptEditorVisit;
  state: ReturnType<ManuscriptEditorVisit['snapshot']>;
  applied: (receipt: SceneInsertion) => void;
};
type Props = HistorySceneHost & { source: ManuscriptView; locale: Locale; blockQuery?: string | undefined };
type Selection = { range: SceneRange; proof: DocumentSnapshot };
const button = 'ui-control h-auto whitespace-normal';

export function HistoryScene({ disabled, ...props }: Props & { disabled: boolean }) {
  const { state, source, locale } = props;
  const copy = historySceneCopy(locale);
  const [origin, setOrigin] = useState<typeof state>();
  const trigger = useRef<HTMLButtonElement>(null);
  const open = origin === state && !disabled;
  const close = () => setOrigin(undefined);
  useLayoutEffect(() => {
    if (!open) close();
  }, [open]);
  return (
    <>
      <div className="studio-action-row">
        <Button
          ref={trigger}
          type="button"
          variant="outline"
          className={button}
          disabled={disabled}
          aria-haspopup="dialog"
          onClick={() => setOrigin(state)}
        >
          {copy.entry}
        </Button>
        {disabled && state.dirty && <p className="studio-help">{m.studio_revision_unsaved({}, { locale })}</p>}
      </div>
      <ResponsiveDialog
        open={open}
        title={copy.entry}
        description={copy.help}
        closeLabel={m.editor_workbench_close({}, { locale })}
        onOpenChange={(next) => !next && close()}
        finalFocus={() => trigger.current ?? false}
        className="sm:max-w-2xl"
      >
        {open && <ChooseScene key={source.revisionId} {...props} close={close} />}
      </ResponsiveDialog>
    </>
  );
}

function ChooseScene(props: Props & { close: () => void }) {
  const { source, state, locale, close } = props;
  const copy = historySceneCopy(locale);
  const [selection, select] = useState<Selection>();
  const picker = useRef<HTMLDivElement>(null);
  const index = useMemo(
    () => (fitsHistoryScene(source.body) && fitsHistoryScene(state.working.body) ? sceneIndex(source.body) : null),
    [source, state],
  );
  if (!index) return <p role="alert">{copy.limit}</p>;
  if (source.body.doc.attrs?.lang !== state.working.body.doc.attrs?.lang)
    return <p role="alert">{m.studio_book_chapter_unavailable({}, { locale })}</p>;
  return (
    <>
      <div hidden={!!selection} ref={picker}>
        <ScenePicker
          item={source}
          source={index}
          blockQuery={props.blockQuery}
          locale={locale}
          close={close}
          action={copy.choose}
          apply={(range, proof) => select({ range, proof })}
        />
      </div>
      {selection && (
        <PlaceScene
          {...props}
          selection={selection}
          back={() => {
            select(undefined);
            requestAnimationFrame(() => picker.current?.querySelector('h3')?.focus());
          }}
        />
      )}
    </>
  );
}

function PlaceScene({
  visit,
  state,
  applied,
  source,
  locale,
  selection,
  back,
  close,
}: Props & { selection: Selection; back: () => void; close: () => void }) {
  const { proof, range } = selection;
  const saved = state.saved!;
  const copy = historySceneCopy(locale);
  const options = { locale };
  const [gap, setGap] = useState<number>();
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState<string>();
  const task = useRef<AbortController>(null);
  const focus = useRef<HTMLHeadingElement>(null);
  const blocks = useMemo(() => sceneIndex(state.working.body).blocks, [state]);
  const matches = useMemo(() => {
    const needle = query.trim().normalize().toLocaleLowerCase(locale);
    return !needle
      ? blocks
      : blocks.filter(
          (row) => String(row.first) === needle || row.label?.normalize().toLocaleLowerCase(locale).includes(needle),
        );
  }, [blocks, query, locale]);
  const start = (page - 1) * 5;
  const peers = [source.revisionId, saved.revisionId];
  useLayoutEffect(() => {
    focus.current?.focus();
  }, [gap]);
  useLayoutEffect(() => () => task.current?.abort(), []);
  const label = (i: number) => {
    const block = blocks[i];
    if (!block) return i < 0 ? copy.start : copy.end;
    const text = block.label === null ? copy.hidden : block.label || '—';
    return block.first + ' · ' + (text.length > 128 ? text.slice(0, 128) + '…' : text);
  };
  async function insert() {
    if (task.current || gap === undefined || !visit.isCurrent() || visit.snapshot() !== state) return;
    const controller = new AbortController();
    task.current = controller;
    setBusy(true);
    setIssue(undefined);
    try {
      await readWithin(
        async (signal) => {
          const result = await visit.insertScene(state, source, range, gap, signal);
          // Staging dismisses history. Deliver the receipt only to the exact new working state.
          if (result && result !== 'limit') {
            if (visit.isCurrent() && visit.snapshot() === result.staged) applied(result);
          } else if (!controller.signal.aborted)
            setIssue(result === 'limit' ? copy.limit : manuscriptCopy[locale].stale);
        },
        controller.signal,
        20000,
      );
    } catch {
      if (!controller.signal.aborted) setIssue(m.studio_book_chapter_unavailable({}, options));
    } finally {
      if (!controller.signal.aborted) {
        task.current = null;
        setBusy(false);
      }
    }
  }
  return (
    <div data-private-writing className="grid min-w-0 gap-3 text-sm wrap-anywhere" aria-busy={busy}>
      <div>
        <h3 ref={focus} tabIndex={-1} className="font-semibold outline-none">
          {m.studio_revision_current({}, options)} · <bdi>{saved.title}</bdi>{' '}
          <ResourceIdentifier
            label={m.studio_revision_id({}, options)}
            value={saved.revisionId}
            peers={peers}
            locale={locale}
          />
        </h3>
        <p className="text-muted-foreground">
          {m.studio_revision_selected({}, options)}{' '}
          <ResourceIdentifier
            label={m.studio_revision_id({}, options)}
            value={source.revisionId}
            peers={peers}
            locale={locale}
          />{' '}
          · {sceneCopy[locale].blocks} {range.first}–{range.last}
        </p>
      </div>
      {gap === undefined ? (
        <>
          <Input
            type="search"
            aria-label={m.editor_behavior_move_block_search({}, options)}
            placeholder={m.editor_behavior_move_block_search({}, options)}
            autoComplete="off"
            maxLength={256}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(1);
            }}
          />
          <div>
            <h4 className="font-semibold">{m.studio_book_move_before({}, options)}</h4>
            <ol className="divide-y">
              {matches.slice(start, start + 5).map((row) => (
                <li key={row.first}>
                  <Button
                    type="button"
                    variant="ghost"
                    className="ui-control h-auto min-h-11 w-full justify-start whitespace-normal text-start"
                    onClick={() => setGap(row.first - 1)}
                  >
                    <bdi className="line-clamp-2">{label(row.first - 1)}</bdi>
                  </Button>
                </li>
              ))}
            </ol>
            {!matches.length && <p role="status">{m.editor_workbench_no_matches({}, options)}</p>}
          </div>
          {scenePager(locale, page, Math.ceil(matches.length / 5), setPage)}
          <div className="studio-action-row">
            <Button type="button" variant="outline" className={button} onClick={() => setGap(blocks.length)}>
              {copy.end}
            </Button>
            <Button type="button" variant="ghost" className={button} onClick={back}>
              {m.atlas_reader_back({}, options)}
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="text-muted-foreground">
            <bdi>{label(gap - 1)}</bdi>
          </p>
          <div className="grid min-w-0 gap-2 border-s-2 border-foreground ps-3">
            <ScenePreview proof={proof} locale={locale} />
          </div>
          <p className="text-muted-foreground">
            <bdi>{label(gap)}</bdi>
          </p>
          <p>{copy.confirm}</p>
          {issue && <p role="alert">{issue}</p>}
          <div className="studio-action-row">
            <Button type="button" className={button} disabled={busy} onClick={() => void insert()}>
              {busy ? m.studio_workspace_reading_version({}, options) : copy.entry}
            </Button>
            <Button
              type="button"
              className={button}
              variant="outline"
              disabled={busy}
              onClick={() => {
                setGap(undefined);
                setIssue(undefined);
              }}
            >
              {m.knowledge_change_destination({}, options)}
            </Button>
            <Button
              type="button"
              className={button}
              variant="ghost"
              onClick={() => {
                task.current?.abort();
                close();
              }}
            >
              {m.action_cancel({}, options)}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
