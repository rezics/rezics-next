export const colors = {
  white: '#ffffff',
  blue: '#8cdcff',
  gold: '#ffe184',
  pink: '#ffa6d5',
} as const;

export type DanmakuComment = {
  startMs: number;
  text: string;
  color: keyof typeof colors;
  position: 'scroll' | 'top' | 'bottom';
  mine?: boolean;
};

export type DisplayOptions = {
  area: number;
  density: number;
  size: number;
};

type Cue = { comment: DanmakuComment; endMs: number; left: number; y: number; speed: number; span: number };

// All moving lines travel at the same pixels per media millisecond. Once the previous
// tail has passed the entry edge a follower cannot catch it, even after a rate change.
function schedule(
  comments: readonly DanmakuComment[],
  measure: (text: string) => number,
  width: number,
  rows: number,
  line: number,
  density: number,
  still: boolean,
) {
  const lanes = Array.from({ length: rows }, () => ({ enter: 0, clear: 0 }));
  const cues: Cue[] = [];
  let longest = 0;
  let sample = 100 - density;
  let next = 0;
  if (!rows) return { cues, longest };
  for (const comment of comments) {
    const { startMs, position, mine } = comment;
    if (!mine) {
      sample += density;
      if (sample < 100) continue;
      sample -= 100;
    }
    const speed = position === 'scroll' && !still ? Math.max(0.065, width / 6300) : 0;
    const span = measure(comment.text) + 12;
    // A locally sent line starts in view, including when paused at the insertion time.
    const left = speed ? (mine ? Math.max(6, width - span) : width) : (width - Math.min(width, span)) / 2 + 6;
    const duration = speed ? (left + span) / speed : 3800;
    const first = speed ? next : position === 'bottom' ? rows - 1 : 0;
    for (let i = 0; i < (mine ? rows + 1 : rows); i++) {
      const lane = (first + (position === 'bottom' ? -i : i) + rows) % rows;
      const slot = lanes[lane]!;
      const y = (lane + 0.5) * line;
      if ((speed && !mine ? slot.enter : slot.clear) > startMs) {
        if (i < rows) continue;
        // At capacity a new local send replaces the visible occupants of just this lane.
        for (let j = cues.length - 1; j >= 0 && cues[j]!.comment.startMs + longest > startMs; j--) {
          const previous = cues[j]!;
          if (previous.y === y && previous.endMs > startMs) previous.endMs = startMs;
        }
      }
      const endMs = startMs + duration;
      slot.enter = speed ? startMs + (left + span + 14 - width) / speed : endMs;
      slot.clear = endMs;
      if (speed) next = (lane + 1) % rows;
      cues.push({ comment, endMs, left, y, speed, span });
      longest = Math.max(longest, duration);
      break;
    }
  }
  return { cues, longest };
}

// Seek directly to the first possible visible cue without replaying missed comments.
function lowerBound(cues: Cue[], time: number) {
  let start = 0;
  let end = cues.length;
  while (start < end) {
    const mid = (start + end) >>> 1;
    if (cues[mid]!.comment.startMs < time) start = mid + 1;
    else end = mid;
  }
  return start;
}

export function attachDanmaku(
  canvas: HTMLCanvasElement,
  video: HTMLVideoElement,
  comments: readonly DanmakuComment[],
  options: DisplayOptions,
  controls?: { upper: HTMLElement[]; center: HTMLElement | null },
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let cues: Cue[] = [];
  let longest = 0;
  let width = 0;
  let line = 0;
  let height = 0;
  let frame = 0;

  const draw = () => {
    cancelAnimationFrame(frame);
    const time = video.currentTime * 1000;
    if (document.hidden) return;
    // Clear outside the fractional letterbox edge before clipping the next frame.
    ctx.clearRect(-1, -1, width + 2, height + 2);
    if (video.ended || !video.readyState) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, width, height);
    ctx.clip();
    for (let i = lowerBound(cues, time - longest); i < cues.length; i++) {
      const { comment, endMs, left, y, speed, span } = cues[i]!;
      if (comment.startMs > time) break;
      if (endMs <= time) continue;
      const x = left - speed * (time - comment.startMs);
      const max = speed ? undefined : width - 12;
      if (comment.mine) {
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(x - 5, y - line / 2 + 1, (speed ? span : Math.min(width, span)) - 2, line - 2, 5);
        ctx.fillStyle = 'rgba(0, 0, 0, .38)';
        ctx.fill();
        ctx.strokeStyle = colors[comment.color];
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
      }
      ctx.fillStyle = colors[comment.color];
      ctx.strokeText(comment.text, x, y, max);
      ctx.fillText(comment.text, x, y, max);
    }
    ctx.restore();
    if (!video.paused && !video.seeking && video.readyState >= 3) frame = requestAnimationFrame(draw);
  };

  const layout = () => {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    const ratio = Math.min(devicePixelRatio, 2, 3200 / w, 2160 / h);
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
    const aspect = video.videoWidth / video.videoHeight || w / h;
    width = Math.min(w, h * aspect);
    const picture = Math.min(h, w / aspect);
    const x = (w - width) / 2;
    const top = (h - picture) / 2;
    let y = top + 8;
    // Keep the subtitle band clear. On touch screens a single row may fit between
    // the upper controls and Play. Measure the final positions, ignoring transitions.
    let bottom = Math.min(top + picture * 0.75, h - 80);
    if (controls) {
      for (const item of controls.upper) {
        if (item.offsetHeight && getComputedStyle(item).position === 'absolute')
          y = Math.max(y, item.offsetTop + item.offsetHeight);
      }
      if (controls.center?.offsetHeight) bottom = Math.min(bottom, controls.center.offsetTop);
    }
    const available = Math.floor(bottom - y);
    const requested = (Math.min(28, Math.max(15, Math.round(width / 46))) * options.size) / 100;
    const font = Math.min(requested, Math.max(10, available * 0.76));
    line = Math.max(1, Math.min(available, Math.ceil(font * 1.5)));
    const rows =
      available >= 13
        ? Math.max(1, Math.min(Math.floor(available / line), Math.round((available * options.area) / 100 / line)))
        : 0;
    height = rows * line;
    ctx.setTransform(ratio, 0, 0, ratio, x * ratio, y * ratio);
    ctx.font = '650 ' + font + 'px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(2.5, font / 6);
    ctx.strokeStyle = 'rgba(0,0,0,0.85)';
    ({ cues, longest } = schedule(
      comments,
      (text) => ctx.measureText(text).width,
      width,
      rows,
      line,
      options.density,
      reduced.matches,
    ));
    draw();
  };

  const resize = new ResizeObserver(layout);
  resize.observe(canvas);
  for (const item of controls?.upper ?? []) resize.observe(item);
  if (controls?.center) resize.observe(controls.center);
  video.addEventListener('resize', layout);
  reduced.addEventListener('change', layout);
  const events = ['playing', 'pause', 'timeupdate', 'seeked', 'ended', 'emptied'];
  for (const name of events) video.addEventListener(name, draw);
  document.addEventListener('visibilitychange', draw);
  layout();
  return () => {
    resize.disconnect();
    cancelAnimationFrame(frame);
    video.removeEventListener('resize', layout);
    reduced.removeEventListener('change', layout);
    for (const name of events) video.removeEventListener(name, draw);
    document.removeEventListener('visibilitychange', draw);
  };
}
