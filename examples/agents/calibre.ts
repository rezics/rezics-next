import { lstatSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { AgentError } from '@rezics/client/agent';
import { CALIBRE_ROW_LIMIT_BYTES, validateCalibreBinding, type CalibreBinding } from '@rezics/client/reader-sync';

/** Host-only adapter. The SDK checks the returned ID, UUID, percentage and timestamp. */
export async function readCalibre(selection: CalibreBinding, signal: AbortSignal): Promise<string> {
  try {
    signal.throwIfAborted();
    if (!validateCalibreBinding(selection)) throw new Error();
    const { library, bookId, percentField, updatedField } = selection;
    // Check the approved path again on every read. A moved library needs owner review.
    if (!isAbsolute(library) || realpathSync(library) !== library || !lstatSync(join(library, 'metadata.db')).isFile())
      throw new Error();
    const executable = Bun.which('calibredb');
    if (!executable || !isAbsolute(executable)) throw new Error();
    const deadline = AbortSignal.any([signal, AbortSignal.timeout(30_000)]);
    const child = Bun.spawn({
      cmd: [
        executable,
        'list',
        '--with-library',
        library,
        '--fields',
        'uuid,*' + percentField + ',*' + updatedField,
        '--for-machine',
        '--search',
        'id:' + bookId,
        '--limit',
        '2',
      ],
      cwd: '/',
      env: { HOME: homedir(), PATH: '/usr/local/bin:/usr/bin:/bin', LANG: 'C.UTF-8' },
      stdin: 'ignore',
      stdout: 'pipe',
      stderr: 'ignore',
      maxBuffer: CALIBRE_ROW_LIMIT_BYTES,
      signal: deadline,
      killSignal: 'SIGKILL',
    });
    try {
      const bytes = new Uint8Array(CALIBRE_ROW_LIMIT_BYTES);
      let length = 0;
      await child.stdout.pipeTo(
        new WritableStream<Uint8Array>({
          write(chunk) {
            if (chunk.byteLength > bytes.length - length) throw new Error();
            bytes.set(chunk, length);
            length += chunk.byteLength;
          },
        }),
        { signal: deadline },
      );
      if ((await child.exited) !== 0 || !length) throw new Error();
      deadline.throwIfAborted();
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, length));
    } finally {
      if (child.exitCode === null && !child.signalCode) child.kill('SIGKILL');
      await child.exited;
    }
  } catch {
    // Diagnostics, filesystem errors and abort reasons can contain private paths or book data.
    throw new AgentError('Local reader position unavailable. Check the approved library in the trusted host.');
  }
}
