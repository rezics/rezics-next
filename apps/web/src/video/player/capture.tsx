import { Archive, CameraOff, Check, CircleAlert, Copy, Download, LoaderCircle, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { downloadLocalBlob } from '../../shell/local-download';
import { captureArchive, captureFrame, fileStem, type Capture } from './capture-frame';
import styles from './capture.module.css';

const maxFrames = 20;
const maxBytes = 64 * 1024 * 1024;

type Notice = { text: string; frame?: Capture };
type Session = { controller: AbortController; pending: boolean; counter: number };

function Actions({ frame, locale, failed }: { frame: Capture; locale: string; failed: () => void }) {
  const o = { locale: locale as never };
  const [result, setResult] = useState<'copied' | 'failed'>();
  const canCopy =
    typeof ClipboardItem !== 'undefined' &&
    typeof navigator.clipboard?.write === 'function' &&
    (!ClipboardItem.supports || ClipboardItem.supports('image/png'));
  useEffect(() => {
    if (!result) return;
    const id = window.setTimeout(() => setResult(undefined), 2000);
    return () => window.clearTimeout(id);
  }, [result]);

  const copy = async () => {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': frame.png })]);
      setResult('copied');
    } catch {
      setResult('failed');
    }
  };
  const label =
    result === 'copied'
      ? m.video_capture_copied({}, o)
      : result === 'failed'
        ? m.video_capture_copy_failed({}, o)
        : m.video_capture_copy({}, o);
  const download = m.video_capture_download({}, o);
  return (
    <>
      {canCopy && (
        <button type="button" className={styles.action} aria-label={label} title={label} onClick={copy} data-copy="">
          {result === 'copied' ? <Check /> : result === 'failed' ? <CircleAlert className={styles.error} /> : <Copy />}
          <span className="sr-only" role="status">
            {result && label}
          </span>
        </button>
      )}
      <button
        type="button"
        className={styles.action}
        aria-label={download}
        title={download}
        onClick={() => {
          try {
            downloadLocalBlob(frame.png, frame.filename);
          } catch {
            failed();
          }
        }}
      >
        <Download />
      </button>
    </>
  );
}

function Feedback({
  openGallery,
  notice,
  close,
  locale,
  failed,
}: {
  openGallery: () => void;
  notice: Notice;
  close: () => void;
  locale: string;
  failed: () => void;
}) {
  const { frame, text } = notice;
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const preview = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const card = preview.current;
    const stage = card?.parentElement;
    const tools = stage?.querySelector('[data-video-tools]');
    if (!card || !stage || !tools || !frame) return;
    // Available tracks and optional controls change how much room remains on the top row.
    const fit = () => {
      const room = tools.getBoundingClientRect().left - card.getBoundingClientRect().left - 5;
      card.style.setProperty('--preview-gap', Math.floor(room) + 'px');
    };
    const observer = new ResizeObserver(fit);
    observer.observe(stage);
    observer.observe(tools);
    fit();
    return () => observer.disconnect();
  }, [frame]);
  useEffect(() => {
    if (hovered || focused) return;
    const id = window.setTimeout(close, 4200);
    return () => window.clearTimeout(id);
  }, [notice, hovered, focused, close]);
  const gallery = m.video_player_screenshots({}, { locale: locale as never });
  const dismiss = m.video_player_close({}, { locale: locale as never });
  return (
    <div
      ref={preview}
      className={styles.feedback}
      data-interactive=""
      data-slot="video-capture-preview"
      onPointerEnter={(event) => setHovered(event.pointerType === 'mouse')}
      onPointerLeave={() => setHovered(false)}
      onFocusCapture={(event) => setFocused(event.target.matches(':focus-visible'))}
      onBlurCapture={() => setFocused(false)}
    >
      {frame ? (
        <button
          type="button"
          className={styles.preview}
          title={gallery}
          aria-label={gallery}
          onClick={() => {
            close();
            openGallery();
          }}
        >
          <img src={frame.thumbnail} alt="" />
        </button>
      ) : (
        <CameraOff />
      )}
      <div className={styles.message} role="status">
        {frame ? (
          <>
            <span>{text}</span>
            <bdi dir="ltr">{frame.stamp}</bdi>
          </>
        ) : (
          text
        )}
      </div>
      {frame && <Actions key={frame.filename} frame={frame} locale={locale} failed={failed} />}
      <button
        className={styles.action}
        type="button"
        aria-label={dismiss}
        title={dismiss}
        onClick={(event) => {
          event.currentTarget.closest<HTMLElement>('[data-slot=video-player]')?.focus({ preventScroll: true });
          close();
        }}
      >
        <X />
      </button>
    </div>
  );
}

export function useCaptures(video: HTMLVideoElement | undefined, title: string, locale: string, mini = false) {
  const [frames, setFrames] = useState<Capture[]>([]);
  const [notice, setNotice] = useState<Notice>();
  const [packing, setPacking] = useState(false);
  const session = useRef<Session | null>(null);
  const o = { locale: locale as never };
  const close = useCallback(() => setNotice(undefined), []);
  const failed = () => setNotice({ text: m.video_capture_export_failed({}, o) });

  useEffect(() => {
    if (mini && notice) close();
  }, [mini, notice, close]);

  useLayoutEffect(() => {
    const reset = () => {
      session.current?.controller.abort();
      session.current = video ? { controller: new AbortController(), pending: false, counter: 0 } : null;
      setFrames([]);
      setNotice(undefined);
      setPacking(false);
    };
    reset();
    video?.addEventListener('emptied', reset);
    return () => {
      video?.removeEventListener('emptied', reset);
      session.current?.controller.abort();
    };
  }, [video]);

  async function take() {
    const current = session.current;
    if (current?.pending) return;
    if (!video || !current) return setNotice({ text: m.video_capture_unavailable({}, o) });
    if (video.mediaKeys) return setNotice({ text: m.video_capture_blocked({}, o) });
    if (frames.length >= maxFrames) return setNotice({ text: m.video_capture_full({}, o) });
    current.pending = true;
    try {
      const frame = await captureFrame(video, title, ++current.counter);
      if (current.controller.signal.aborted) return;
      if (frame.png.size > maxBytes) return setNotice({ text: m.video_capture_unavailable({}, o) });
      if (frames.reduce((bytes, item) => bytes + item.png.size, frame.png.size) > maxBytes)
        return setNotice({ text: m.video_capture_full({}, o) });
      setFrames((list) => [frame, ...list]);
      setNotice({ frame, text: m.video_capture_taken({}, o) });
    } catch (error) {
      if (!current.controller.signal.aborted)
        setNotice({
          text:
            error instanceof DOMException && error.name === 'SecurityError'
              ? m.video_capture_blocked({}, o)
              : m.video_capture_unavailable({}, o),
        });
    } finally {
      current.pending = false;
    }
  }

  async function saveAll() {
    const signal = session.current?.controller.signal;
    if (!signal || packing) return;
    setPacking(true);
    try {
      const archive = await captureArchive(frames, signal);
      if (!signal.aborted) downloadLocalBlob(archive, fileStem(title) + '-frames.zip');
    } catch {
      if (!signal.aborted) failed();
    } finally {
      if (!signal.aborted) setPacking(false);
    }
  }

  return {
    take,
    count: frames.length,
    gallery: video && (
      <Gallery
        video={video}
        locale={locale}
        frames={frames}
        packing={packing}
        saveAll={saveAll}
        failed={failed}
        close={close}
        discard={(frame) => {
          setFrames((list) => list.filter((item) => item !== frame));
          if (notice?.frame === frame) close();
        }}
      />
    ),
    feedback: (openGallery: () => void) =>
      notice ? (
        <Feedback openGallery={openGallery} notice={notice} close={close} locale={locale} failed={failed} />
      ) : null,
  };
}

type GalleryProps = {
  video: HTMLVideoElement;
  locale: string;
  frames: readonly Capture[];
  packing: boolean;
  saveAll: () => void;
  failed: () => void;
  close: () => void;
  discard: (frame: Capture) => void;
};

function Gallery({ video, locale, frames, packing, saveAll, failed, close, discard }: GalleryProps) {
  // The gallery takes over the preview actions when the tab opens.
  useEffect(close, [close]);
  const o = { locale: locale as never };
  const remove = m.video_capture_remove({}, o);
  const archive = m.video_capture_archive({}, o);
  return (
    <div className={styles.gallery} data-interactive="" data-slot="video-capture-gallery">
      {!frames.length ? (
        <p className={styles.empty}>{m.video_capture_empty({}, o)}</p>
      ) : (
        <>
          <div className={styles.summary}>
            <span>{m.video_capture_session({}, o)}</span>
            {frames.length > 1 && (
              <button
                type="button"
                className={styles.archive}
                disabled={packing}
                title={archive}
                aria-label={archive}
                onClick={saveAll}
              >
                {packing ? <LoaderCircle className="animate-spin" /> : <Archive />} ZIP
              </button>
            )}
          </div>
          <ul className={styles.list}>
            {frames.map((frame) => (
              <li key={frame.filename}>
                <button
                  className={styles.seek}
                  type="button"
                  title={m.video_capture_jump({}, o)}
                  aria-label={m.video_capture_jump({}, o) + ' ' + frame.stamp}
                  onClick={() => {
                    video.pause();
                    video.currentTime = frame.time;
                    close();
                  }}
                >
                  <img src={frame.thumbnail} alt="" />
                  <span dir="ltr">
                    {frame.stamp}
                    <small>
                      {frame.width} × {frame.height}
                    </small>
                  </span>
                </button>
                <Actions frame={frame} locale={locale} failed={failed} />
                <button
                  type="button"
                  className={styles.action}
                  title={remove}
                  aria-label={remove}
                  onClick={(event) => {
                    const row = event.currentTarget.closest('li');
                    const next =
                      (row?.nextElementSibling ?? row?.previousElementSibling)?.querySelector('button') ??
                      row?.closest('[data-watch-panel]')?.querySelector<HTMLElement>('[aria-selected=true]');
                    next?.focus({ preventScroll: true });
                    discard(frame);
                  }}
                >
                  <Trash2 />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
