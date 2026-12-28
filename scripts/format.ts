import { lstatSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

// Code-point order, with `$schema` first when present.
export function sortedKeys(keys: readonly string[]): string[] {
  const rest = keys.filter((key) => key !== '$schema').sort();
  return keys.includes('$schema') ? ['$schema', ...rest] : rest;
}

// JSON.parse keeps only the final value for a repeated key. Consume whole strings so quoted text
// inside a translation cannot be confused with a key in these flat message files.
export function readMessages(source: string, file: string): Record<string, string> {
  const messages = JSON.parse(source);
  if (!messages || typeof messages !== 'object' || Array.isArray(messages))
    throw new Error(file + ' must be a message object');
  const seen = new Set<string>();
  for (const [, token, colon] of source.matchAll(/("(?:\\.|[^"\\])*")\s*(:)?/g)) {
    if (!colon) continue;
    const name = JSON.parse(token!) as string;
    if (seen.has(name)) throw new Error(file + ' contains a duplicate message key ' + name);
    if (typeof messages[name] !== 'string') throw new Error(file + '/' + name + ' must be a string');
    seen.add(name);
  }
  return messages;
}

function orderMessages(paths: string[], check: boolean) {
  const catalogues = new Set<string>();
  for (const app of ['web', 'auth']) {
    const settings = JSON.parse(readFileSync(`apps/${app}/project.inlang/settings.json`, 'utf8'));
    for (const locale of settings.locales) catalogues.add(join('apps', app, 'messages', locale + '.json'));
  }

  // Validate the whole selection before writing. A duplicate in any locale needs an author's decision.
  const changes = new Map<string, string>();
  for (const path of paths.length ? paths : catalogues) {
    const file = relative(process.cwd(), path);
    if (!catalogues.has(file) || !lstatSync(file).isFile())
      throw new Error('Expected a Web or Auth message file, received ' + path);
    const messages = readMessages(readFileSync(file, 'utf8'), file);
    const keys = Object.keys(messages);
    const ordered = sortedKeys(keys);
    if (keys.some((key, index) => key !== ordered[index])) {
      changes.set(file, JSON.stringify(messages, ordered, 2) + '\n');
    }
  }
  if (check && changes.size)
    throw new Error('To sort message keys, run bun run format:messages ' + [...changes.keys()].join(' '));
  for (const [file, text] of changes) writeFileSync(file, text);
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const messagesOnly = args[0] === '--messages';
  // Leave path expansion, exclusions, stdin and other options entirely to oxfmt.
  if (messagesOnly || args.every((arg) => arg === '--check')) {
    orderMessages(
      args.slice(1).filter((arg) => arg !== '--check'),
      args.includes('--check'),
    );
  }
  if (!messagesOnly) {
    const result = Bun.spawnSync(['oxfmt', ...args], { stdio: ['inherit', 'inherit', 'inherit'] });
    process.exit(result.exitCode);
  }
}
