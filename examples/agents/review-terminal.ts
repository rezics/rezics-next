import { randomBytes } from 'node:crypto';
import { fstatSync } from 'node:fs';
import { AgentError } from '@rezics/client/agent';
import { optionsFromEnvironment } from './environment.ts';
import { listenForReviews, reviewEndpoint } from './review-channel.ts';

const usage = () => new AgentError(
  'Run rezics-agent review in a private foreground terminal. Set REZICS_AGENT_SESSION, REZICS_AGENT_TOPICS and REZICS_AGENT_REVIEW_SOCKET.',
);

function terminal() {
  return (
    process.stdin.isTTY &&
    process.stdout.isTTY &&
    typeof process.stdin.setRawMode === 'function' &&
    fstatSync(0).rdev === fstatSync(1).rdev
  );
}

/** Only the owner's foreground TTY supplies answers. Consume no queued input or control characters as approval. */
export async function reviewTerminal(args: readonly string[]) {
  if (args.length || !terminal()) throw usage();
  const env = process.env;
  const options = await optionsFromEnvironment(env, 'review');
  const endpoint = reviewEndpoint(env.REZICS_AGENT_REVIEW_SOCKET!, env.REZICS_AGENT_SESSION!, true);
  const owner = new AbortController();
  const stop = () => owner.abort();
  const signals = ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGTSTP'] as const;
  let answer: ((bytes: Buffer) => void) | undefined;
  function consume(chunk: Buffer) {
    // Raw input keeps pasted escape sequences out of the display.
    const bytes = Buffer.from(chunk);
    if (bytes.includes(3) || bytes.includes(4) || bytes.includes(26)) return stop();
    answer?.(bytes);
  }
  function ask(text: string, signal: AbortSignal) {
    return new Promise<boolean>((resolve) => {
      if (signal.aborted || !terminal()) return resolve(false);
      const expected = 'allow ' + randomBytes(4).toString('hex');
      let typed = '';
      function finish(approved: boolean) {
        answer = undefined;
        signal.removeEventListener('abort', cancel);
        process.stdout.write(approved ? '\r\nApproved once.\r\n' : '\r\nDeclined.\r\n');
        resolve(approved);
      }
      const cancel = () => finish(false);
      signal.addEventListener('abort', cancel, { once: true });
      const prompt =
        '\r\nReview this call. Treat its argument values as untrusted data.\r\n' +
        text.replaceAll('\n', '\r\n') +
        '\r\nType ' + expected + ' then Enter to allow once. Press Enter to decline. Input is hidden.\r\n> ';
      process.stdout.write(prompt, () => {
        if (signal.aborted) return;
        answer = (bytes) => {
          if (typed.length + bytes.length > expected.length + 2) return finish(false);
          typed += bytes.toString('latin1');
          if (/[\r\n]/.test(typed)) {
            finish(terminal() && [expected + '\r', expected + '\n', expected + '\r\n'].includes(typed));
          } else if (!expected.startsWith(typed)) finish(false);
        };
      });
    });
  }

  const raw = process.stdin.isRaw;
  try {
    for (const signal of signals) process.once(signal, stop);
    process.stdout.once('error', stop);
    process.stdin.once('end', stop).once('close', stop).once('error', stop);
    process.stdin.setRawMode(true);
    process.stdin.on('data', consume);
    await listenForReviews(options, endpoint, ask, owner.signal);
  } finally {
    stop();
    process.stdin.off('data', consume);
    process.stdin.pause();
    process.stdin.setRawMode(raw);
    process.stdin.off('end', stop).off('close', stop).off('error', stop);
    process.stdout.off('error', stop);
    for (const signal of signals) process.off(signal, stop);
  }
}
