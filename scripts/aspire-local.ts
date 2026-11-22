import { randomBytes } from 'node:crypto';
import { link, mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

export const repository = resolve(import.meta.dir, '..');
const git = Bun.spawnSync(['git', 'rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: repository });
const checkout = git.success ? resolve(git.stdout.toString().trim(), '..') : repository;
export const aspireState = resolve(checkout, '.temp/local-stack/aspire');

export type AspireCredentials = { browser: string; api: string; otlp: string };
type CredentialFile = 'credentials.json' | 'apphost-credentials.json';

export async function readAspireCredentials(file: CredentialFile): Promise<AspireCredentials> {
  const value = JSON.parse(await readFile(resolve(aspireState, file), 'utf8')) as Partial<AspireCredentials>;
  const { browser, api, otlp } = value;
  if (![browser, api, otlp].every((key) => typeof key === 'string' && /^[a-f0-9]{64}$/.test(key)))
    throw new Error('Invalid local Aspire Dashboard credentials');
  return { browser: browser!, api: api!, otlp: otlp! };
}

export async function ensureAspireCredentials(file: CredentialFile) {
  await mkdir(aspireState, { recursive: true, mode: 0o700 });
  const key = () => randomBytes(32).toString('hex');
  const temporary = resolve(aspireState, `credentials-${randomBytes(8).toString('hex')}.tmp`);
  await writeFile(temporary, JSON.stringify({ browser: key(), api: key(), otlp: key() }), {
    flag: 'wx',
    mode: 0o600,
  });
  try {
    await link(temporary, resolve(aspireState, file));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
  } finally {
    await unlink(temporary);
  }
  return readAspireCredentials(file);
}
