import { spawn } from 'node:child_process';
import { isAbsolute, join } from 'node:path';
import { createInterface } from 'node:readline';

// lstat exposes junctions and symbolic links but omits some Windows reparse tags.
// Ask the system for attributes only. Paths are data on stdin, never command text.
export function windowsAttributes(signal: AbortSignal, unsafe: string, rejectHidden = false) {
  const system = process.env.SystemRoot;
  if (!system || !isAbsolute(system) || (rejectHidden && !/^C:\\Windows$/iu.test(system))) throw new Error(unsafe);
  // ReparsePoint (0x400), optionally Hidden, System, Device and Offline.
  const script = [
    "$ErrorActionPreference = 'Stop'",
    'while ($null -ne ($line = [Console]::ReadLine())) {',
    '$path = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($line))',
    `[Console]::WriteLine([int]([IO.File]::GetAttributes($path) -band ${rejectHidden ? 0x1446 : 0x400}))`,
    '}',
  ].join('\n');
  const child = spawn(
    join(system, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
    ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script],
    {
      cwd: system,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'ignore'],
      ...(rejectHidden && { env: { SystemRoot: system, WINDIR: system, PATH: join(system, 'System32') } }),
    },
  );
  const lines = createInterface({ input: child.stdout });
  const replies = lines[Symbol.asyncIterator]();
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    lines.close();
    child.stdin.destroy();
    child.kill();
    signal.removeEventListener('abort', close);
  };
  child.on('error', () => lines.close());
  child.stdin.on('error', () => lines.close());
  signal.addEventListener('abort', close, { once: true });
  return {
    async check(path: string) {
      const timeout = setTimeout(close, 10_000);
      try {
        child.stdin.write(Buffer.from(path).toString('base64') + '\n');
        const result = await replies.next();
        signal.throwIfAborted();
        if (result.done)
          throw new Error('Could not verify Windows file attributes. Choose a local, accessible folder.');
        if (result.value !== '0') throw new Error(unsafe);
      } finally {
        clearTimeout(timeout);
      }
    },
    close,
  };
}
