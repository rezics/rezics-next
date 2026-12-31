import { Menu } from '@base-ui/react/menu';
import { videoLanguageKey, type VideoPlayback } from '@rezics/definitions/video';
import { Check, ChevronDown, Copy, Download, LocateFixed, LocateOff, Search, X } from 'lucide-react';
import {
  type CSSProperties,
  useDeferredValue,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { m } from '../../paraglide/messages.js';
import { videoTime } from '../links';
import { chapterAt } from '../chapters';
import {
  downloadTranscript,
  lineAt,
  readTranscript,
  transcriptText,
  type CaptionFormat,
  type Line,
} from './transcript-cues';
import styles from './transcript.module.css';

type Props = { video: HTMLVideoElement; playback: VideoPlayback; locale: string; page?: boolean; visible?: boolean };

function initialTrack({ video, playback, locale }: Props) {
  const current = Array.from(video.querySelectorAll('track')).find((node) => node.track.mode === 'showing');
  const preferred = videoLanguageKey(locale);
  const selected = playback.subtitles.findIndex((item) => item.url === current?.getAttribute('src'));
  return selected >= 0
    ? selected
    : Math.max(
        0,
        playback.subtitles.findIndex(({ language }) => videoLanguageKey(language) === preferred),
      );
}

const formats: CaptionFormat[] = ['TXT', 'SRT', 'VTT'];

export function Transcript(props: Props) {
  const { video, playback, locale } = props;
  const o = { locale: locale as never };
  const [index, select] = useState(() => initialTrack(props));
  const track = playback.subtitles[index];
  // Keep the two most recent reads only for this mounted panel, including a failed read until retry.
  const [tracks, setTracks] = useState<{ url: string; lines: Line[] | null }[]>([]);
  const lines = tracks.find((item) => item.url === track?.url)?.lines;
  const [following, follow] = useState(true);
  const [query, search] = useState('');
  const term = useDeferredValue(query.trim());
  const [notice, setNotice] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const copySequence = useRef(0);
  const url = track?.url;
  useEffect(() => {
    if (!url || lines !== undefined) return;
    return readTranscript(video, url, (result) =>
      setTracks((previous) => [{ url, lines: result }, ...previous.slice(0, 1)]),
    );
  }, [video, url, lines]);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 2400);
    return () => window.clearTimeout(timer);
  }, [notice]);
  const matches = useMemo(() => {
    if (!term || !lines) return lines;
    const text = term.toLowerCase();
    // Cues and chapters are ordered. Visit each title once, even for a full-length transcript.
    const chapters = playback.chapters ?? [];
    let next = 0;
    let section = false;
    return lines.filter((line) => {
      while (next < chapters.length && chapters[next]!.startMs <= line.start) {
        section = chapters[next++]!.title.toLowerCase().includes(text);
      }
      return section || line.text.toLowerCase().includes(text);
    });
  }, [lines, term, playback.chapters]);

  const copy = m.video_transcript_copy({}, o);
  const download = m.video_transcript_export({}, o);
  const clear = m.video_transcript_clear({}, o);
  const language = m.video_transcript_language({}, o);
  const placeholder = m.video_transcript_search({}, o);
  const label = (item: (typeof playback.subtitles)[number]) => item.label || item.language;
  const auto = following && !query.trim();
  const sync = auto ? m.video_transcript_follow({}, o) : m.video_transcript_resume({}, o);
  async function copyLines() {
    if (!lines?.length) return;
    const token = ++copySequence.current;
    try {
      await navigator.clipboard.writeText(transcriptText(lines));
      if (token === copySequence.current) setNotice(m.video_transcript_copied({}, o));
    } catch {
      if (token === copySequence.current) setNotice(m.video_transcript_copy_failed({}, o));
    }
  }
  function save(format: CaptionFormat) {
    if (!lines?.length || !track) return;
    try {
      downloadTranscript(lines, format, track.language);
    } catch {
      setNotice(m.video_transcript_export_failed({}, o));
    }
  }
  return (
    <div
      className={styles.transcript}
      ref={root}
      data-page={props.page ? '' : undefined}
      data-interactive=""
      data-slot="video-transcript"
    >
      {track && (
        <div className={styles.toolbar}>
          <div className={styles.search}>
            <Search aria-hidden />
            <input
              ref={input}
              type="search"
              maxLength={128}
              dir="auto"
              placeholder={placeholder}
              aria-label={placeholder}
              value={query}
              onChange={(event) => search(event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing) return event.stopPropagation();
                if (event.key === 'Escape' && !query) return;
                event.stopPropagation();
                if (event.key === 'Escape') search('');
              }}
            />
            {query && (
              <>
                <output>{matches?.length}</output>
                <button
                  type="button"
                  className={styles.icon}
                  aria-label={clear}
                  title={clear}
                  onClick={() => {
                    search('');
                    input.current?.focus();
                  }}
                >
                  <X aria-hidden />
                </button>
              </>
            )}
          </div>
          <div className={styles.tools}>
            {playback.subtitles.length === 1 ? (
              <bdi className={styles.single} lang={track.language}>
                {label(track)}
              </bdi>
            ) : (
              <Menu.Root modal={false}>
                <Menu.Trigger
                  className={styles.language}
                  aria-label={language}
                  aria-description={label(track)}
                  title={language}
                >
                  <bdi lang={track.language}>{label(track)}</bdi>
                  <ChevronDown aria-hidden />
                </Menu.Trigger>
                <Menu.Portal container={root}>
                  <Menu.Positioner align="start" sideOffset={2} className={styles.positioner}>
                    <Menu.Popup className={styles.menu} aria-label={language}>
                      <Menu.RadioGroup
                        value={index}
                        onValueChange={(next) => {
                          if (next === index) return;
                          copySequence.current++;
                          setNotice('');
                          select(next);
                          follow(true);
                        }}
                      >
                        {playback.subtitles.map((item, i) => (
                          <Menu.RadioItem key={item.url} className={styles.choice} value={i} closeOnClick>
                            <bdi lang={item.language}>
                              {label(item)}
                              {item.captions && ' · CC'}
                            </bdi>
                            <Menu.RadioItemIndicator>
                              <Check aria-hidden />
                            </Menu.RadioItemIndicator>
                          </Menu.RadioItem>
                        ))}
                      </Menu.RadioGroup>
                    </Menu.Popup>
                  </Menu.Positioner>
                </Menu.Portal>
              </Menu.Root>
            )}
            <button
              type="button"
              className={styles.icon}
              title={sync}
              aria-label={sync}
              aria-pressed={auto}
              disabled={!lines?.length}
              onClick={() => {
                search('');
                follow(!auto);
              }}
            >
              {auto ? <LocateFixed aria-hidden /> : <LocateOff aria-hidden />}
            </button>
            <button
              type="button"
              className={styles.icon}
              title={copy}
              aria-label={copy}
              disabled={!lines?.length}
              onClick={copyLines}
            >
              <Copy aria-hidden />
            </button>
            <Menu.Root modal={false}>
              <Menu.Trigger className={styles.icon} title={download} aria-label={download} disabled={!lines?.length}>
                <Download aria-hidden />
              </Menu.Trigger>
              <Menu.Portal container={root}>
                <Menu.Positioner className={styles.positioner} align="end" sideOffset={2}>
                  <Menu.Popup className={styles.menu} aria-label={download}>
                    {formats.map((format) => (
                      <Menu.Item key={format} className={styles.choice} onClick={() => save(format)}>
                        {format}
                      </Menu.Item>
                    ))}
                  </Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            </Menu.Root>
          </div>
        </div>
      )}
      {track && matches?.length ? (
        <TranscriptLines
          key={index + '-' + term}
          lines={matches}
          chapters={playback.chapters}
          video={video}
          term={term}
          language={track.language}
          follow={auto && !term && props.visible !== false}
          detach={() => follow(false)}
          failed={() => setNotice(m.video_transcript_seek_failed({}, o))}
        />
      ) : (
        <div className={styles.status} role="status">
          {!track ? (
            m.video_transcript_empty({}, o)
          ) : lines === undefined ? (
            m.video_transcript_load({}, o)
          ) : lines === null ? (
            <>
              {m.video_transcript_error({}, o)}
              <button
                type="button"
                onClick={() => {
                  setTracks((items) => items.filter((item) => item.url !== url));
                }}
              >
                {m.video_transcript_retry({}, o)}
              </button>
            </>
          ) : lines.length ? (
            m.video_transcript_no_match({}, o)
          ) : (
            m.video_transcript_empty({}, o)
          )}
        </div>
      )}
      <div role="status" className={styles.notice}>
        {notice}
      </div>
    </div>
  );
}

type LinesProps = Pick<Props, 'video'> & {
  lines: Line[];
  chapters: VideoPlayback['chapters'];
  term: string;
  language: string;
  follow: boolean;
  detach: () => void;
  failed: () => void;
};

// Leave several screens on both sides for touch scrolling. Restore a visible line's actual position
// when replacing estimated spacer heights with wrapped text, without scrolling the surrounding page.
const windowSize = 128;
const estimate = 52;
type ViewTarget = { index: number; offset?: number; focus?: boolean };

function TranscriptLines({ video, lines, chapters, term, language, follow, detach, failed }: LinesProps) {
  const list = useRef<HTMLOListElement>(null);
  const pending = useRef<ViewTarget | null>(null);
  const scrollTop = useRef(0);
  const [start, setStart] = useState(0);
  const [{ current, active }, setCurrent] = useState(() => lineAt(lines, Math.round(video.currentTime * 1000)));
  const end = Math.min(start + windowSize, lines.length);
  useEffect(() => {
    const update = () => {
      const next = lineAt(lines, Math.round(video.currentTime * 1000));
      setCurrent((before) => (before.current === next.current && before.active === next.active ? before : next));
    };
    update();
    video.addEventListener('timeupdate', update);
    video.addEventListener('seeking', update);
    return () => {
      video.removeEventListener('timeupdate', update);
      video.removeEventListener('seeking', update);
    };
  }, [video, lines]);

  function centerWindow(target: ViewTarget) {
    const next = Math.max(0, Math.min(target.index - windowSize / 2, lines.length - windowSize));
    if (next === start) return;
    pending.current = target;
    setStart(next);
  }
  function show(target: ViewTarget) {
    const view = list.current!;
    const row = view.children[target.index - start] as HTMLLIElement | undefined;
    if (!row) return centerWindow(target);
    if (target.focus) row.querySelector('button')?.focus({ preventScroll: true });
    const top = row.offsetTop;
    const height = view.clientHeight;
    if (target.offset !== undefined) view.scrollTop = top - target.offset;
    else if (top < view.scrollTop || top + row.offsetHeight > view.scrollTop + height) {
      // Start the viewport at a whole line when following a cue.
      const center = top - Math.max(0, (height - row.offsetHeight) / 2);
      let first = row;
      while (first.previousElementSibling instanceof HTMLElement && first.previousElementSibling.offsetTop >= center)
        first = first.previousElementSibling as HTMLLIElement;
      view.scrollTop = first.offsetTop;
    }
    scrollTop.current = view.scrollTop;
  }
  useLayoutEffect(() => {
    if (!pending.current) return;
    const target = pending.current;
    pending.current = null;
    show(target);
  }, [start]);
  useLayoutEffect(() => {
    if (follow) show({ index: Math.max(0, current) });
  }, [follow, current]);
  // A paused cue has no timeupdate to reveal it after the panel moves or the lines wrap.
  const resized = useEffectEvent(() => {
    const view = list.current;
    if (!view?.clientHeight) return;
    if (follow) show({ index: Math.max(0, current) });
    else if (!view.scrollTop) view.scrollTop = scrollTop.current;
  });
  useLayoutEffect(() => {
    const observer = new ResizeObserver(() => resized());
    observer.observe(list.current!);
    return () => observer.disconnect();
  }, []);
  function scroll() {
    const view = list.current!;
    if (!view.clientHeight) return;
    // The browser clamps the old position before delivering a resize to the observer.
    const expected = Math.min(scrollTop.current, view.scrollHeight - view.clientHeight);
    if (follow && Math.abs(view.scrollTop - expected) > 1) detach();
    scrollTop.current = view.scrollTop;
    if (lines.length <= windowSize) return;
    const top = view.scrollTop;
    const bottom = top + view.clientHeight;
    const first = view.firstElementChild as HTMLLIElement;
    const last = view.lastElementChild as HTMLLIElement;
    if ((!start || top > first.offsetTop + 500) && (end === lines.length || bottom < last.offsetTop - 500)) return;
    const anchor = Array.from(view.children).find(
      (node) => (node as HTMLElement).offsetTop + node.clientHeight > top,
    ) as HTMLElement | undefined;
    if (anchor && anchor.offsetTop < bottom)
      centerWindow({ index: Number(anchor.dataset.index), offset: anchor.offsetTop - top });
    else {
      const delta =
        top < first.offsetTop ? top / estimate : end + (top - last.offsetTop - last.offsetHeight) / estimate;
      centerWindow({ index: Math.max(0, Math.min(lines.length - 1, Math.floor(delta))), offset: 0 });
    }
  }
  const selected = current >= start && current < end ? current : start;
  const query = term.toLowerCase();
  return (
    <ol
      ref={list}
      className={styles.lines}
      style={
        {
          '--before-lines': start * estimate + 'px',
          '--after-lines': (lines.length - end) * estimate + 'px',
        } as CSSProperties
      }
      onScroll={scroll}
      onWheel={detach}
      onTouchMove={detach}
      lang={language}
    >
      {lines.slice(start, end).map((line, offset) => {
        const index = start + offset;
        const chapter = chapterAt(chapters, line.start);
        const heading = chapter && (!index || chapter !== chapterAt(chapters, lines[index - 1]!.start));
        const match = query ? line.text.toLowerCase().indexOf(query) : -1;
        return (
          <li key={index} data-index={index} aria-setsize={lines.length} aria-posinset={index + 1}>
            {heading && (
              <h3 className={styles.chapter}>
                <bdi>{chapter.title}</bdi>
              </h3>
            )}
            <button
              type="button"
              className={styles.line}
              aria-current={active && index === current ? 'time' : undefined}
              tabIndex={index === selected ? 0 : -1}
              onClick={() => {
                try {
                  video.currentTime = line.start / 1000;
                } catch {
                  failed();
                }
              }}
              onKeyDown={(event) => {
                const target =
                  event.key === 'ArrowUp'
                    ? index - 1
                    : event.key === 'ArrowDown'
                      ? index + 1
                      : event.key === 'Home'
                        ? 0
                        : event.key === 'End'
                          ? lines.length - 1
                          : undefined;
                if (target === undefined) return;
                event.preventDefault();
                event.stopPropagation();
                if (target < 0 || target >= lines.length) return;
                detach();
                show({ index: target, focus: true });
              }}
            >
              <time dir="ltr">{videoTime(line.start - (line.start % 1000))}</time>
              <bdi>
                {match < 0 ? (
                  line.text
                ) : (
                  <>
                    {line.text.slice(0, match)}
                    <mark>{line.text.slice(match, match + query.length)}</mark>
                    {line.text.slice(match + query.length)}
                  </>
                )}
              </bdi>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
