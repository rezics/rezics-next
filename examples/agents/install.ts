import { mkdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { launcher } from './commands.ts';

// Keep guide and workspace imports anchored in this trusted checkout even when
// the MCP client starts in an unrelated directory. Never replace an existing tool.
const directory = process.argv[2] ?? join(homedir(), '.local', 'bin');
if (process.argv.length > 3 || !isAbsolute(directory)) throw new Error('Supply one absolute installation directory.');
const executable = join(directory, 'rezics-agent');
await mkdir(directory, { recursive: true, mode: 0o700 });
await writeFile(executable, launcher(process.execPath, import.meta.dir), { flag: 'wx', mode: 0o700 });
console.log(executable);
