import type { VideoRequest } from '@rezics/definitions/video';
import { IndexedPageNavigation } from '@rezics/ui/page-navigation';
import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { Button } from '@rezics/ui/shadcn/button';
import { useAdmittedWindow } from '../search/use-admitted-page-trail';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { useContext, useLayoutEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import { m } from '../paraglide/messages.js';
import { videoHref } from './links';
import { resolveVideo, resumePoint, type VideoOption, type VideoRequirements } from './resolve';
import {
  type Admission,
  accessChanged,
  readPage,
  DeviceChoice,
  LanguageSelection,
  providerName,
  SourceAction,
  VideoReaderContext,
  type ViewProps,
} from './sources';

const pageSize = 12;

// Only this chooser creates and reads the pair. The service sees its original cursor alone.
function sourceAddress(cursor: string | undefined, offset: number) {
  return cursor || offset ? JSON.stringify([cursor ?? null, offset]) : undefined;
}

/** Browsing alternatives has its own page and draft filters. Only committing a play action changes the player. */
export function SourcePicker({
  selection,
  initial,
  preferences,
  selected,
  active,
  failed,
  file,
  cue,
  authorize,
  withdrawn,
  play,
  choose,
  reference,
  locale,
  standaloneHref,
  correction,
  requirements,
  screen,
}: Pick<ViewProps, 'reference' | 'locale' | 'standaloneHref' | 'correction' | 'requirements' | 'screen'> & {
  selection: VideoRequest['resolve'];
  initial: Admission;
  preferences: VideoRequirements;
  selected: VideoOption | undefined;
  active: boolean;
  failed: boolean;
  file: File | undefined;
  cue: { timelineId: string; seconds: number } | undefined;
  authorize: ComponentProps<typeof SourceAction>['authorize'];
  withdrawn: () => void;
  play: (option: VideoOption, page: Admission, preferences: VideoRequirements) => void;
  choose: (value?: File) => void;
}) {
  const o = { locale: locale as never };
  const client = useContext(VideoReaderContext);
  const [page, setPage] = useState(initial);
  const [requestedOffset, setOffset] = useState(0);
  const [filters, setFilters] = useState(preferences);
  const [status, setStatus] = useState<'idle' | 'pending' | 'failed' | 'refresh'>(
    initial.delivery.watch.length ? 'refresh' : 'idle',
  );
  const retry = useRef({ cursor: initial.cursor, offset: 0 });
  const read = useRef<AbortController | null>(null);
  const results = useRef<HTMLDivElement>(null);
  const { cursor, delivery } = page;
  const choices = useMemo(
    () => resolveVideo({ reference, delivery, requirements: filters }),
    [reference, delivery, filters],
  );
  useLayoutEffect(() => {
    function hidden() {
      if (!document.hidden) return;
      read.current?.abort();
      setStatus((previous) => (previous === 'failed' ? 'failed' : 'refresh'));
    }
    document.addEventListener('visibilitychange', hidden);
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      read.current?.abort();
    };
  }, []);
  useVisibleRead(page, status === 'refresh' ? 0 : null, () => void browse(cursor, requestedOffset, true));

  async function browse(cursor: string | undefined, offset: number, automatic = false) {
    retry.current = { cursor, offset };
    read.current?.abort();
    const trigger = results.current?.ownerDocument.activeElement;
    const controller = new AbortController();
    read.current = controller;
    const signal = controller.signal;
    setStatus('pending');
    try {
      const next = await readPage(client, selection, signal, cursor);
      if (signal.aborted) return;
      if (next.delivery.blocked) {
        withdrawn();
        return;
      }
      setPage(next);
      setStatus('idle');
      if ((!automatic || trigger === results.current) && results.current?.ownerDocument.activeElement === trigger)
        move(offset);
      else setOffset(offset);
    } catch (error) {
      if (signal.aborted) return;
      if (accessChanged(error)) {
        withdrawn();
        return;
      }
      setStatus('failed');
    }
  }
  function move(offset: number) {
    setOffset(offset);
    results.current?.focus();
    results.current?.scrollIntoView({ block: 'nearest' });
  }

  const counts = new Map<string, number>();
  const groups = choices.options.filter(choices.meetsRequirements).map((option) => {
    const host = providerName(option);
    const ordinal = (counts.get(host) ?? 0) + 1;
    counts.set(host, ordinal);
    return { option, host, ordinal };
  });
  const index = groups.findIndex(({ option }) => option.key === selected?.key);
  if (index > 0) groups.unshift(...groups.splice(index, 1));
  const pages = Math.max(1, Math.ceil(groups.length / pageSize));
  // A revisited delivery may have lost options since the earlier read.
  const offset = Math.min(requestedOffset, (pages - 1) * pageSize);
  const next = offset + pageSize;
  const current = sourceAddress(cursor, offset);
  const offered =
    next < groups.length
      ? sourceAddress(cursor, next)
      : delivery.nextCursor && delivery.nextCursor !== cursor
        ? sourceAddress(delivery.nextCursor, 0)
        : undefined;
  const sparse = useAdmittedWindow(
    JSON.stringify([selection, filters, locale]),
    current,
    offered ?? null,
    status === 'idle' ? 'ready' : 'pending',
    undefined,
    !groups.length && status === 'idle' ? (address) => choosePage(address, true) : undefined,
  );
  const pending = status === 'pending' || status === 'refresh' || sparse.pending;
  const cycle = sparse.cycle || (!!delivery.nextCursor && delivery.nextCursor === cursor && next >= groups.length);
  const navigation = m.document_video_choose({}, o);
  function choosePage(address: string | undefined, automatic = false) {
    const [native, start]: [string | null, number] = address ? JSON.parse(address) : [null, 0];
    if ((native ?? undefined) !== cursor) return void browse(native ?? undefined, start, automatic);
    setStatus('idle');
    move(start);
  }
  const sourceId = reference.sourceId ?? requirements?.sourceId;
  return (
    <div className="grid min-w-0 gap-1">
      {!pending &&
        status === 'idle' &&
        !requirements &&
        (choices.options.length > 1 || !!filters.audio || !!filters.subtitles || filters.captions) && (
          <LanguageSelection
            locale={locale}
            options={choices.options}
            value={filters}
            onChange={(value) => {
              read.current?.abort();
              setStatus('idle');
              setFilters(value);
              setOffset(0);
            }}
          />
        )}
      <div ref={results} tabIndex={-1} className="min-w-0 focus:outline-none" aria-busy={pending}>
        {pending ? (
          <p role="status">{m.candidate_loading({}, o)}</p>
        ) : status === 'failed' ? null : groups.length > 0 ? (
          <ul className="grid min-w-0 gap-1">
            {groups.slice(offset, next).map(({ option, host, ordinal }) => (
              <li key={option.key} className="min-w-0">
                <SourceAction
                  option={option}
                  refreshPage={() => setStatus('refresh')}
                  reference={reference}
                  locale={locale}
                  active={active && selected?.key === option.key}
                  selected={!file && selected?.key === option.key}
                  retry={failed && selected?.key === option.key}
                  ordinal={counts.get(host)! > 1 ? ' · ' + ordinal : ''}
                  resume={resumePoint(reference, option, cue)}
                  different={!!cue && cue.timelineId !== option.timelineId}
                  correction={correction}
                  authorize={authorize}
                  pin={
                    standaloneHref && !sourceId
                      ? videoHref(
                          standaloneHref,
                          reference,
                          option.mode === 'stream' ? option.source.publicationId : option.choice.statement,
                        )
                      : undefined
                  }
                  play={() => play(option, page, filters)}
                />
              </li>
            ))}
          </ul>
        ) : (
          <p role="status" className="text-sm text-muted-foreground">
            {choices.options.length || cursor || delivery.nextCursor
              ? m.video_player_no_match({}, o)
              : m.subject_gallery_no_playback({}, o)}
          </p>
        )}
      </div>
      {status === 'failed' && (
        <div role="status" className="text-sm">
          {m.video_player_read_failed({}, o)}
          <Button
            type="button"
            variant="outline"
            className="ui-control"
            onClick={() => void browse(retry.current.cursor, retry.current.offset)}
          >
            {m.changes_retry({}, o)}
          </Button>
        </div>
      )}
      {cycle && !pending && <p role="status">{m.search_window_repeated({}, o)}</p>}
      {status === 'failed' ? null : !cursor && !delivery.nextCursor ? (
        <IndexedPageNavigation
          page={1 + offset / pageSize}
          pages={pages}
          labels={{ navigation }}
          locale={locale}
          onPageChange={(number) => move((number - 1) * pageSize)}
        />
      ) : (
        <VisitedPageNavigation
          current={current}
          offered={cycle ? undefined : offered}
          trail={sparse.trail}
          section={navigation}
          locale={locale}
          busy={pending}
          onSelect={(address) => choosePage(address)}
        />
      )}
      {!pending && status === 'idle' && choices.local && !screen && (
        <DeviceChoice locale={locale} file={file} choose={choose} />
      )}
    </div>
  );
}
