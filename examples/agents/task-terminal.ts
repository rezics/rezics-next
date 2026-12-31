import { emitKeypressEvents, type Key } from 'node:readline';

export type Line = string | { clip: string };
export interface Screen {
  title: string;
  lines: Line[];
  keys: Record<string, string>;
  confirm?: string;
  jump?: number;
  code?: boolean;
  until?: number;
}

export type ReadScreen = (screen: Screen) => Promise<string>;
export class TaskInterrupted extends Error {}

// Only the renderer adds terminal controls. Keep remote titles on one line, including in confirmations.
export function label(value: string) {
  return Bun.stripANSI(value.toWellFormed())
    .replace(/[\s\p{Cc}\p{Bidi_Control}]+/gu, ' ')
    .trim();
}

const style = (code: number) => (text: string) => '\x1b[' + code + 'm' + text + '\x1b[0m';
export const heading = style(1);
export const warning = style(33);
export const keep = style(32);
const accent = style(36);

function layout(screen: Screen, columns: number, rows: number, offset: number, input: string) {
  const width = Math.min(104, columns - 2);
  if (width < 34 || rows < 14) return;
  const wrap = (line: string) => Bun.wrapAnsi(line, width, { hard: true, trim: false }).split('\n');
  const lines = screen.lines.flatMap((line) =>
    typeof line === 'string' ? wrap(line) : [Bun.sliceAnsi(line.clip, 0, width, { ellipsis: '…' })],
  );
  const keys = Object.entries(screen.keys).map(([key, action]) => {
    const hint = key === 'move' ? '↑↓' : key === 'escape' ? 'Esc' : key.charAt(0).toUpperCase() + key.slice(1);
    return accent(hint) + ' ' + action;
  });
  const footer: string[] = [];
  for (const key of keys) {
    const combined = (footer.at(-1) ?? '') + '   ' + key;
    if (footer.length && Bun.stringWidth(combined) <= width) footer[footer.length - 1] = combined;
    else footer.push(key);
  }
  const title = wrap(heading(screen.title));
  const limit = rows - title.length - footer.length - 4;
  if (limit < 2) return;
  const start = Math.min(offset, Math.max(0, lines.length - limit));
  const end = Math.min(lines.length, start + limit);
  const more = end < lines.length;
  const body = lines.slice(start, end);
  if (start || more) body.push(accent('← → or PgUp/PgDn') + '   ' + (start + 1) + '–' + end + ' of ' + lines.length);
  if (screen.confirm || screen.jump || screen.code) {
    if (more) body.push(warning('Read to the end to continue.'));
    else {
      const prompt = screen.code
        ? 'Code  '
        : (screen.confirm ? 'Type ' + heading(screen.confirm) : 'Page') + ' + Enter  › ';
      body.push(Bun.sliceAnsi(prompt + input + '▏', 0, width, { ellipsis: '…' }));
    }
  }
  const rule = accent('─'.repeat(width));
  const output = [...title, rule, ...body, rule, ...footer].map((line) => ' ' + line).join('\r\n');
  return { output, start, more, limit };
}

/** One active question, no queued approvals. Ignore input while the owner host is working. */
export function openTaskTerminal() {
  const input = process.stdin;
  const output = process.stdout;
  const previous = input.isRaw;
  const clear = '\x1b[H\x1b[2J';
  let waiting: ((key: string) => void) | undefined;
  let pasting = false;
  let enteringCode = false;
  let stopped = false;
  const stop = () => {
    stopped = true;
    waiting?.('stop');
  };
  function press(text: string, key: Key) {
    if (key.ctrl && (key.name === 'c' || key.name === 'd')) return stop();
    if (key.name === 'paste-start') {
      pasting = true;
      return;
    }
    if (key.name === 'paste-end') {
      pasting = false;
      return;
    }
    // Only the proposal field takes pasted text. A paste cannot submit or confirm a decision.
    if (enteringCode && /^[0-9a-f-]$/i.test(text)) return waiting?.(text.toLowerCase());
    // Bun marks a lone Escape as Meta. It still needs to dismiss the current question.
    if (pasting || key.ctrl || (key.meta && key.sequence !== '\x1b')) return;
    if (!key.name) return waiting?.('invalid');
    waiting?.(key.name === 'return' ? 'enter' : key.name);
  }
  const resize = () => waiting?.('resize');
  emitKeypressEvents(input);
  input.setRawMode(true);
  input.on('keypress', press).on('end', stop).resume();
  output.on('resize', resize);
  process.on('SIGINT', stop).on('SIGTERM', stop);
  output.write('\x1b[?1049h\x1b[?25l\x1b[?2004h' + clear + ' Opening private task…');

  function read(screen: Screen, current: () => boolean) {
    return new Promise<string>((resolve, reject) => {
      let offset = 0;
      let typed = '';
      const timer = setInterval(check, 2000);
      function finish(key?: string) {
        clearInterval(timer);
        waiting = undefined;
        enteringCode = false;
        output.write(clear + ' Checking task…');
        if (key) resolve(key);
        else reject(new TaskInterrupted());
      }
      function check() {
        try {
          if (!stopped && (!screen.until || Date.now() < screen.until) && current()) return true;
        } catch {
          // The private checkpoint or paired session may no longer be accessible.
        }
        finish();
        return false;
      }
      function draw(key: string) {
        if (!check()) return;
        const view = layout(screen, output.columns, output.rows, offset, typed);
        if (!view) {
          output.write(clear + ' Enlarge to 36 × 14 or use Ctrl+C.');
          return;
        }
        if (key === 'pageup' || key === 'pagedown' || key === 'left' || key === 'right') {
          offset = Math.max(0, view.start + (key === 'pageup' || key === 'left' ? -1 : 1) * view.limit);
          typed = '';
        } else if (key === 'resize') {
          offset = 0;
          typed = '';
        } else if (Object.hasOwn(screen.keys, key) || (screen.keys.move && (key === 'up' || key === 'down'))) {
          return finish(key);
        } else if (!view.more && screen.code) {
          if (key === 'enter' && typed) return finish(typed);
          if (key === 'backspace') typed = typed.slice(0, -1);
          else if (/^[a-f0-9-]$/.test(key) && typed.length < 26) typed += key;
        } else if (!view.more && (screen.confirm || screen.jump)) {
          if (key === 'enter') {
            if (screen.confirm && typed === screen.confirm) return finish(typed);
            if (screen.jump && /^[1-9]\d*$/.test(typed) && Number(typed) <= screen.jump) return finish(typed);
            typed = '';
          } else if (key === 'backspace') typed = typed.slice(0, -1);
          else if (typed.length < 17) typed += /^[a-z0-9]$/.test(key) ? key : '?';
        }
        const next = layout(screen, output.columns, output.rows, offset, typed);
        if (next) output.write(clear + next.output);
      }
      enteringCode = !!screen.code;
      waiting = draw;
      draw('resize');
    });
  }

  return {
    read,
    stopped: () => stopped,
    close() {
      input.off('keypress', press).off('end', stop).pause();
      output.off('resize', resize);
      process.off('SIGINT', stop).off('SIGTERM', stop);
      input.setRawMode(previous);
      output.write(clear + '\x1b[?2004l\x1b[?25h\x1b[?1049l');
    },
  };
}
