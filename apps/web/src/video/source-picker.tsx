import type { VideoRequest } from '@rezics/definitions/video';
import { Button } from '@rezics/ui/shadcn/button';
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
  const [offset, setOffset] = useState(0);
  const [filters, setFilters] = useState(preferences);
  const [status, setStatus] = useState<'idle' | 'pending' | 'failed'>('idle');
  const read = useRef<AbortController | null>(null);
  const results = useRef<HTMLDivElement>(null);
  const { cursor, delivery } = page;
  const choices = useMemo(
    () => resolveVideo({ reference, delivery, requirements: filters }),
    [reference, delivery, filters],
  );
  useLayoutEffect(() => () => read.current?.abort(), []);

  async function browse(cursor?: string) {
    read.current?.abort();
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
      move(0);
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
  const next = offset + pageSize;
  const sourceId = reference.sourceId ?? requirements?.sourceId;
  return (
    <div className="grid min-w-0 gap-1">
      {!requirements && (choices.options.length > 1 || !!filters.audio || !!filters.subtitles || filters.captions) && (
        <LanguageSelection
          locale={locale}
          options={choices.options}
          value={filters}
          onChange={(value) => {
            setFilters(value);
            setOffset(0);
          }}
        />
      )}
      <div ref={results} tabIndex={-1} className="min-w-0 focus:outline-none" aria-busy={status === 'pending'}>
        {groups.length > 0 ? (
          <ul className="grid min-w-0 gap-1">
            {groups.slice(offset, next).map(({ option, host, ordinal }) => (
              <li key={option.key} className="min-w-0">
                <SourceAction
                  option={option}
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
        <p role="status" className="text-sm">
          {m.video_player_read_failed({}, o)}
        </p>
      )}
      {(cursor || offset > 0 || delivery.nextCursor || next < groups.length) && (
        <div className="flex flex-wrap gap-2">
          {(cursor || offset > 0) && (
            <Button
              type="button"
              variant="outline"
              disabled={status === 'pending'}
              className="ui-control"
              onClick={() => (cursor ? void browse() : move(0))}
            >
              {m.video_player_first({}, o)}
            </Button>
          )}
          {(next < groups.length || delivery.nextCursor) && (
            <Button
              type="button"
              variant="outline"
              disabled={status === 'pending'}
              className="ui-control"
              onClick={() => (next < groups.length ? move(next) : void browse(delivery.nextCursor ?? undefined))}
            >
              {m.video_player_more({}, o)}
            </Button>
          )}
        </div>
      )}
      {choices.local && !screen && <DeviceChoice locale={locale} file={file} choose={choose} />}
    </div>
  );
}
