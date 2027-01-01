import { gameClipByteLimit } from '@rezics/launcher-contract';

export type Recording = { file: Blob; marks: number[] };
type Take = { recorder: MediaRecorder; start: number; chunks: Blob[]; bytes: number };

/** Overlap independent WebM streams. Dropping arbitrary MediaRecorder chunks would lose the file header. */
export function recordWindows(
  stream: MediaStream,
  finish: (recording: Recording | null) => void,
  clock: () => number = () => performance.now(),
) {
  const takes: Take[] = [];
  let marks: number[] = [];
  let closed = false;
  let selected: Take | undefined;
  let timer: number | undefined;
  const release = () => stream.getTracks().forEach((track) => track.stop());
  const stop = (save = true) => {
    if (closed) return;
    closed = true;
    window.clearInterval(timer);
    if (save) selected = takes[0];
    for (const take of takes) if (take.recorder.state !== 'inactive') take.recorder.stop();
    release();
    if (!selected) finish(null);
  };
  const roll = () => {
    if (closed) return;
    try {
      if (takes.length === 2) {
        const retired = takes.shift()!;
        if (retired.recorder.state !== 'inactive') retired.recorder.stop();
        retired.chunks = [];
      }
      const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8', videoBitsPerSecond: 3_000_000 });
      const take: Take = { recorder, start: clock(), chunks: [], bytes: 0 };
      recorder.ondataavailable = (event) => {
        if (!takes.includes(take) || !event.data.size) return;
        take.bytes += event.data.size;
        if (take.bytes > gameClipByteLimit || clock() - take.start > 35_000) {
          take.chunks = [];
          stop(false);
        } else take.chunks.push(event.data);
      };
      recorder.onerror = () => {
        if (takes.includes(take)) stop(false);
      };
      recorder.onstop = () => {
        if (!takes.includes(take)) return;
        if (!closed) stop();
        if (take !== selected) return;
        const file = new Blob(take.chunks, { type: 'video/webm' });
        finish(
          file.size
            ? { file, marks: marks.filter((mark) => mark >= take.start).map((mark) => (mark - take.start) / 1000) }
            : null,
        );
      };
      recorder.start(1000);
      takes.push(take);
      marks = marks.filter((mark) => mark >= takes[0]!.start);
    } catch {
      stop(false);
    }
  };
  const [track] = stream.getVideoTracks();
  const settings = track?.getSettings();
  const surface = settings && 'displaySurface' in settings && settings.displaySurface;
  if (
    stream.getVideoTracks().length !== 1 ||
    !track ||
    (surface && surface !== 'window') ||
    track.readyState !== 'live' ||
    stream.getAudioTracks().length
  ) {
    release();
    throw new Error('Choose a window without audio.');
  }
  track.addEventListener('ended', () => stop(), { once: true });
  roll();
  if (!closed) timer = window.setInterval(roll, 15_000);
  return {
    stop,
    mark() {
      marks = [...marks.slice(-31), clock()];
      return marks.length;
    },
  };
}
