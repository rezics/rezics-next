import { expect } from 'bun:test';
import { writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { libraryHostExecutable } from '../src/shared/identity';

export const hostScript = resolve(import.meta.dir, 'host.ts');
export const extensionHost =
  process.env.REZICS_TEST_PACKAGED_HOST === '1'
    ? [resolve(import.meta.dir, '../.temp/installers/win-unpacked', libraryHostExecutable)]
    : [process.execPath, hostScript];

interface CommandOptions {
  timeout?: number;
  env?: NodeJS.ProcessEnv;
  cwd?: string;
  windowsHide?: boolean;
  stdin?: Buffer | Blob | 'ignore';
}

// Start draining both streams immediately, including for commands interrupted during staging.
export function startCommand(argv: string[], { timeout = 10_000, ...options }: CommandOptions = {}) {
  const child = Bun.spawn(argv, {
    stdin: 'ignore',
    ...options,
    stdout: 'pipe',
    stderr: 'pipe',
    signal: AbortSignal.timeout(timeout),
  });
  const done = Promise.all([child.exited, new Response(child.stdout).text(), new Response(child.stderr).text()]).then(
    ([code, stdout, stderr]) => ({ code, stdout, stderr }),
  );
  return { child, done };
}

interface HostOptions extends CommandOptions {
  request?: string;
  bunFlags?: string[];
  privateValues?: string[];
}

export function hostCli(dataDir: string, options: HostOptions = {}) {
  const { request = join(dataDir, 'request.json'), bunFlags = [], privateValues = [], ...commandOptions } = options;
  const prefix = [process.execPath, ...bunFlags, hostScript, '--data-dir', dataDir];

  async function startCli(command: string, input?: unknown) {
    const args: string[] = [];
    if (typeof input === 'string') args.push(input);
    else if (input !== undefined) {
      await writeFile(request, JSON.stringify(input));
      args.push(request);
    }
    return startCommand([...prefix, command, ...args], commandOptions);
  }

  async function cli(command: string, input?: unknown, expected: RegExp | 0 | 2 = 0) {
    const { done } = await startCli(command, input);
    const { code, stdout, stderr } = await done;
    for (const secret of privateValues) {
      expect(stdout).not.toContain(secret);
      expect(stderr).not.toContain(secret);
    }
    expect(code, stderr).toBe(expected instanceof RegExp ? 1 : expected);
    if (expected instanceof RegExp) {
      expect(stderr).toMatch(expected);
      expect(stdout).toBe('');
      return;
    }
    return JSON.parse(stdout);
  }

  return { cli, startCli };
}
