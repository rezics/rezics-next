import { useSparseNavigation } from '../search/use-sparse-navigation';
import { readSparseWindows, resolvedCursorPages } from '../search/read-sparse-windows';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { cursorPageNavigation, firstCursorPage, type CursorHistory, type CursorPage } from '../search/visited-pages';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { videoTime, type VideoReference } from '@rezics/document/snapshot';
import type { VideoResolution, VideoTarget } from '@rezics/definitions/video';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { NativeCheckbox } from '@rezics/ui/native-checkbox';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { useContext, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { m } from '../paraglide/messages.js';
import { browserSessionOwner } from '../reader/lifetime/index';
import { VideoReaderContext } from './sources';
import { externalPassages, passageReference, selectedPassage, type Passage } from './passage';
import { watchDestinations } from './resolve';
import { passageTiming, timingTarget } from './passage-timing';

type Fields = {
  subjectId: string;
  value: Passage | undefined;
  use: VideoTarget['use'];
  change: (value?: Passage) => void;
};

function Cuts({ subjectId, use, change, value }: Fields) {
  const [pages, setPages] = useState(() => firstCursorPage());
  const cursor = pages.at(-1)?.cursor;
  const [requireSource, fix] = useState<boolean | undefined>(value?.sourceId ? true : undefined);
  const reader = useContext(VideoReaderContext);
  const [origin] = useState(browserSessionOwner.getSnapshot);
  const owner = useSyncExternalStore(
    browserSessionOwner.subscribe,
    browserSessionOwner.getSnapshot,
    browserSessionOwner.getServerSnapshot,
  );
  const [response, show] = useState<{ pages: CursorPage[]; result: VideoResolution | 'error' }>();
  const result = response?.pages === pages && owner === origin ? response.result : undefined;
  useEffect(() => {
    const controller = new AbortController();
    if (owner !== origin) return;
    void reader
      .resolve(
        { reference: { subjectId }, use, context: PAGE_GLOBAL_CONTEXT, ...(cursor && { cursor }) },
        { signal: controller.signal },
      )
      .then(
        (read) => {
          if (!controller.signal.aborted) show({ pages, result: read });
        },
        () => {
          if (!controller.signal.aborted) show({ pages, result: 'error' });
        },
      );
    return () => controller.abort();
  }, [pages, cursor, subjectId, use, reader, owner, origin]);
  const admitted = result && result !== 'error' && !result.blocked ? result : undefined;
  const sources = admitted?.sources.filter((source) => source.subjectId === subjectId) ?? [];
  const watch = admitted ? watchDestinations(admitted.watch) : [];
  const fixed = requireSource ?? (!sources.length && !!watch.length && !watch.some((choice) => choice.timelineId));
  const external = externalPassages(watch, fixed);
  const sparse = useSparseNavigation({
    cursor: cursor ?? null,
    prior: pages.slice(0, -1).map((page) => page.cursor),
    next: !sources.length && !external.length ? admitted?.nextCursor : null,
    replace: (position) => {
      if (origin === browserSessionOwner.getSnapshot()) setPages(resolvedCursorPages(pages, position));
    },
  });
  if (owner !== origin) return null;
  if (!result || sparse.pending) return <p role="status">{m.candidate_loading()}</p>;
  if (result === 'error')
    return (
      <div role="alert">
        {m.document_video_read_failed()}{' '}
        <Button type="button" variant="outline" className="ui-control" onClick={() => setPages([...pages])}>
          {m.asset_model_retry()}
        </Button>
      </div>
    );
  const identifiers = external.map((cut) => (cut.sourceId ?? cut.timelineId)!);
  const hostedIds = sources.map((source) => (fixed ? source.publicationId : source.packageRevisionId));
  const next = sparse.cycle ? undefined : admitted?.nextCursor;
  return (
    <div className="grid min-w-0 gap-1">
      {(!!watch.length || !!sources.length || fixed) && !result.blocked && (
        <label className="ui-touch-target flex items-center gap-2">
          <NativeCheckbox checked={fixed} onChange={(event) => fix(event.currentTarget.checked)} />
          {m.document_video_require_source()}
        </label>
      )}
      {sources.map((source) => (
        <Button
          type="button"
          key={source.publicationId}
          variant="outline"
          className="ui-control h-auto w-full justify-start whitespace-normal text-start"
          onClick={() => change(selectedPassage(source, fixed))}
        >
          <span className="min-w-0 flex-1 wrap-anywhere">{source.label}</span>
          <bdi className="tabular-nums">{videoTime(source.durationMs)}</bdi>
          <bdi className="font-mono text-xs">
            {shortenIdentifier(fixed ? source.publicationId : source.packageRevisionId, hostedIds)}
          </bdi>
        </Button>
      ))}
      {external.map((cut, index) => (
        <Button
          type="button"
          key={'watch:' + identifiers[index]}
          variant="outline"
          className="ui-control h-auto w-full justify-start whitespace-normal text-start"
          onClick={() => change(cut)}
        >
          <span className="min-w-0 flex-1 wrap-anywhere">
            <bdi>{cut.label}</bdi>
            {cut.externalTiming === 'whole' && (
              <span className="block text-xs text-muted-foreground">{m.document_video_whole_cut_only()}</span>
            )}
          </span>
          <bdi className="font-mono text-xs">{shortenIdentifier(identifiers[index]!, identifiers)}</bdi>
        </Button>
      ))}
      {sparse.cycle ? (
        <div role="status">
          {m.search_window_repeated()}
          <Button type="button" variant="outline" className="ui-control" onClick={() => setPages(firstCursorPage())}>
            {m.av_first_page()}
          </Button>
        </div>
      ) : (
        !sources.length && !external.length && !next && <p role="status">{m.document_video_no_cuts()}</p>
      )}
      <VisitedPageNavigation section={m.document_video_cut()} {...cursorPageNavigation(pages, next, setPages)} />
    </div>
  );
}

function CheckTiming({
  reference,
  value,
  use,
  change,
}: {
  reference: VideoReference;
  value: Passage;
  use: Fields['use'];
  change: (value: Passage) => void;
}) {
  const reader = useContext(VideoReaderContext);
  const [status, show] = useState<'pending' | 'failed' | 'unavailable' | 'whole' | 'cycle' | { cursor: string }>();
  const attempted = useRef<string | null>(null);
  const history = useRef<CursorHistory | undefined>(undefined);
  const request = useRef<AbortController | null>(null);
  const current = useRef(change);
  useLayoutEffect(() => {
    current.current = change;
  });
  useLayoutEffect(() => () => request.current?.abort(), []);
  async function check() {
    request.current?.abort();
    const owner = browserSessionOwner.getSnapshot();
    const controller = new AbortController();
    request.current = controller;
    const cursor = typeof status === 'object' ? status.cursor : status === 'failed' ? attempted.current : null;
    if (!cursor) history.current = undefined;
    show('pending');
    try {
      const turn = await readSparseWindows<ReturnType<typeof passageTiming>>({
        cursor,
        signal: controller.signal,
        current: () => owner === browserSessionOwner.getSnapshot(),
        history: history.current,
        read: async (position, signal) => {
          attempted.current = position;
          const delivery = await reader.resolve(
            { reference, use, context: PAGE_GLOBAL_CONTEXT, ...(position && { cursor: position }) },
            { signal },
          );
          return passageTiming(reference, value, delivery);
        },
        next: (value) => (typeof value === 'object' && 'cursor' in value ? value.cursor : null),
      });
      if (controller.signal.aborted) return;
      if (owner !== browserSessionOwner.getSnapshot()) return show('failed');
      history.current = turn.history;
      const result = turn.value;
      if (turn.reason === 'cycle') show('cycle');
      else if (typeof result === 'string' || 'cursor' in result) show(result);
      else current.current(result);
    } catch {
      if (!controller.signal.aborted) show('failed');
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      {status !== 'whole' && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="ui-control-sm h-auto max-w-full whitespace-normal"
          aria-busy={status === 'pending'}
          disabled={status === 'pending'}
          onClick={() => void check()}
        >
          {status === 'pending'
            ? m.candidate_loading()
            : status === 'failed'
              ? m.asset_model_retry()
              : typeof status === 'object'
                ? m.document_video_more()
                : m.document_video_check_time()}
        </Button>
      )}
      <span role="status" className="text-muted-foreground empty:hidden">
        {status === 'whole'
          ? m.document_video_whole_cut_only()
          : status === 'cycle'
            ? m.search_window_repeated()
            : status === 'unavailable'
              ? m.video_player_cut_missing()
              : status === 'failed'
                ? m.document_video_read_failed()
                : typeof status === 'object'
                  ? m.video_player_no_match()
                  : null}
      </span>
    </div>
  );
}

export function PassageFields({ subjectId, use, value, change }: Fields) {
  const [choosing, choose] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const error = useId();
  const valid = !!passageReference(subjectId, value);
  const wholeOnly = !!value && (!value.timelineId || value.externalTiming === 'whole');
  const target = value && timingTarget(subjectId, value);
  const start = useRef<HTMLInputElement>(null);
  const editing = useRef(false);
  useLayoutEffect(() => {
    if (editing.current && document.activeElement === document.body) start.current?.focus();
    editing.current = false;
  }, [value]);
  function select(next?: Passage) {
    change(next);
    choose(false);
    toggle.current?.focus();
  }
  return (
    <div className="grid min-w-0 gap-2 text-sm">
      <div className="flex flex-wrap items-baseline gap-2">
        {value ? (
          <span className="grid min-w-0 gap-1 wrap-anywhere font-medium">
            {value.sourceId && (
              <span>
                {m.video_player_fixed()} · <bdi className="font-mono">{shortenIdentifier(value.sourceId)}</bdi>
              </span>
            )}
            {(value.timelineId || value.label) && (
              <span>
                <bdi>{value.label || m.document_video_cut()}</bdi>
                {value.timelineId && (
                  <>
                    {' '}
                    · <bdi className="font-mono">{shortenIdentifier(value.timelineId)}</bdi>
                  </>
                )}
                {value.durationMs !== undefined && ' · ' + videoTime(value.durationMs)}
              </span>
            )}
          </span>
        ) : (
          <span>{m.document_video_follow()}</span>
        )}
        <Button
          type="button"
          variant="link"
          size="sm"
          className="ui-control-sm"
          ref={toggle}
          aria-expanded={choosing}
          onClick={() => choose(!choosing)}
        >
          {choosing ? m.action_cancel() : m.document_video_choose()}
        </Button>
        {value?.sourceId && value.timelineId && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="ui-control-sm"
            onClick={() => {
              const { sourceId: _source, label: _label, externalTiming: _timing, ...cut } = value;
              select(cut);
            }}
          >
            {m.document_video_any_source()}
          </Button>
        )}
        {value && (
          <Button type="button" variant="ghost" size="sm" className="ui-control-sm" onClick={() => select()}>
            {m.document_video_follow()}
          </Button>
        )}
      </div>
      {choosing && (
        <Cuts key={JSON.stringify([subjectId, use])} subjectId={subjectId} use={use} value={value} change={select} />
      )}
      {wholeOnly && <p className="text-muted-foreground">{m.document_video_whole_cut_only()}</p>}
      {value && target && (
        <>
          {value.start && (
            <div className="flex flex-wrap items-center gap-2">
              <bdi dir="ltr" className="tabular-nums">
                {value.start}
                {value.end && '–' + value.end}
              </bdi>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="ui-control-sm"
                onClick={() => select({ ...value, start: '', end: '' })}
              >
                {m.document_video_remove_time()}
              </Button>
            </div>
          )}
          {!choosing && (
            <CheckTiming
              key={JSON.stringify([target, use, value.start, value.end])}
              reference={target}
              value={value}
              use={use}
              change={(next) => {
                editing.current = true;
                change(next);
              }}
            />
          )}
        </>
      )}
      {value && !wholeOnly && !target && (
        <>
          <div className={value.start.length > 13 || value.end.length > 13 ? 'grid gap-2' : 'grid grid-cols-2 gap-2'}>
            {(['start', 'end'] as const).map((key) => (
              <label key={key} className="grid min-w-0 gap-1 font-medium">
                {key === 'start' ? m.document_video_start() : m.document_video_end()}
                <Input
                  ref={key === 'start' ? start : undefined}
                  dir="ltr"
                  autoComplete="off"
                  maxLength={20}
                  placeholder={key === 'start' ? '00:42' : '00:49.000'}
                  aria-invalid={!valid}
                  aria-describedby={valid ? undefined : error}
                  value={value[key]}
                  onChange={(event) => change({ ...value, [key]: event.currentTarget.value })}
                />
              </label>
            ))}
          </div>
          {!valid && (
            <p id={error} role="alert" className="text-destructive">
              {m.document_video_time_error()}
            </p>
          )}
          {value.externalTiming === 'approximate' && (value.start || value.end) && (
            <p className="text-muted-foreground">{m.document_video_provider_time()}</p>
          )}
        </>
      )}
      {value?.packageRevisionId && (
        <label className="ui-touch-target flex items-center gap-2">
          <NativeCheckbox
            checked={value.exact}
            onChange={(event) => change({ ...value, exact: event.currentTarget.checked })}
          />
          <span>
            {m.document_video_package()} ·{' '}
            <bdi className="font-mono text-xs">{shortenIdentifier(value.packageRevisionId)}</bdi>
          </span>
        </label>
      )}
    </div>
  );
}
