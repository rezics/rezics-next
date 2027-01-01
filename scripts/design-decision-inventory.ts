import { createHash } from 'node:crypto';
import { decisionSignals } from './design-decision-signals';

const catalog = /^(.+)\/messages\/en\.json$/;

function sourceRole(file: string) {
  if (catalog.test(file) || /\/(?:words\/en\.ts|values\/strings\.xml)$/.test(file)) return 'copy';
  if (/\.(mdx?|txt)$/.test(file)) return 'guide';
  if (/\.d\.ts$|(?:^|\/)(?:generated|node_modules)\/|\.gen\./.test(file)) return;
  if (!/\.(?:kt|swift|java|rs|xml|[cm]?[jt]sx?|py|html|css|sh|sql|ya?ml|json)$/.test(file)) return;
  if (/\.(?:stories|spec|test)\.|\/(?:androidTest|stories|fixtures|tests?|__tests__|fake|recorded)\//.test(file))
    return 'witness';
  if (/\.(?:kt|swift|java|rs|xml)$/.test(file)) return 'native';
  if (!file.endsWith('.json')) return 'source';
}

// Use the English words belonging to the caller. Cross-workspace key collisions can describe unrelated actions.
export function decisionInventory(
  files: ReadonlySet<string>,
  read: (file: string) => string,
  area: (file: string) => string,
) {
  const labels = new Map<string, Map<string, string>>();
  const empty = new Map<string, string>();
  for (const file of files) {
    const scope = file.match(catalog)?.[1];
    if (!scope) continue;
    const values = new Map<string, string>();
    for (const [key, value] of Object.entries(JSON.parse(read(file)))) {
      if (typeof value === 'string') values.set(key, value);
    }
    labels.set(scope, values);
  }

  const lines = ['source\tline\tarea\trole\tkind\tkey\tanchor'];
  let checked = 0;
  for (const file of files) {
    const role = sourceRole(file);
    if (!role) continue;
    const source = read(file);
    if (source.includes('\0')) continue;
    checked++;
    const group = area(file);
    const signals = decisionSignals(source, labels.get(group) ?? empty);
    if (!signals.length) continue;
    const rows = source.split(/\r\n?|\n/);
    for (const { line, kind, key } of signals) {
      const row = rows[line - 1]!.trim().replace(/\s+/g, ' ');
      // A line can move or repeat. Never use its digest alone as proof that a control survived or disappeared.
      const anchor = createHash('sha256').update(row).digest('hex').slice(0, 20);
      lines.push([file, line, group, role, kind, key, anchor].join('\t'));
    }
  }
  return { checked, leads: lines.length - 1, tsv: lines.join('\n') + '\n' };
}
