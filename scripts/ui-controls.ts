import { lstatSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import type { Node } from 'oxc-parser';
import { git, gitList } from './check-source.ts';

const { parseSync, Visitor } = createRequire(new URL('../package.json', import.meta.url))(
  'oxc-parser',
) as typeof import('oxc-parser');

// Browser form owners that work without scripts. See packages/ui/README.md#fixed-choices.
const browserForms = new Map([
  ['apps/web/src/search/get-choice-field.tsx', 'GetChoiceField'],
  ['apps/web/src/library/copies-fallback.tsx', 'CopiesFallback'],
  ['apps/web/src/features/pages/rating-control-view.tsx', 'NoScriptForm'],
]);

const controls = new Set([
  'Button',
  'buttonVariants',
  'Input',
  'SelectTrigger',
  'ToggleGroup',
  'ToggleGroupItem',
  'Toggle',
]);
const mergers = new Set(['cn', 'clsx', 'twMerge']);
type Finding = { control: string; token: string; line: number };

function overrides(token: string, wraps: boolean): boolean {
  // Descendants and pseudo-elements often size an icon or a focus/interaction overlay.
  const parts = token.split(/:(?![^[]*\])/);
  const utility = parts.pop()!.replace(/^!|!$/g, '');
  if (parts.some((part) => /^(?:before|after|file|placeholder|\*{1,2}|\[&[>_])/.test(part))) return false;
  const pressed = /^(?:aria-pressed|data-pressed|(?:aria|data)-\[pressed(?:=.*)?\]|data-\[state=on\])$/;
  if (parts.some((part) => pressed.test(part))) return true;
  if (/^rounded(?:-|$)|^\[border(?:-[a-z-]+)?-radius:/.test(utility)) return true;
  if (/^(?:min-h|h|size)-(?:11|\[44px\]|\[2\.75rem\])$/.test(utility)) return false;
  if (wraps && /^min-h-(?:6|8|9|10)$/.test(utility)) return false;
  if (utility === 'min-h-0' || utility.includes('safe-area-inset')) return false;
  return /^(?:(?:min-|max-)?h|size)-(?:\d|px$|\[|\()|^\[(?:min-|max-)?height:/.test(utility);
}

export function controlFindings(file: string, source: string): Finding[] {
  const styles = !file.startsWith('packages/ui/src/shadcn/') && !/\.stories\.tsx?$/.test(file);
  const htmlSelect = /<\s*select\b/.test(source);
  const disclosure =
    file !== 'packages/ui/src/patterns/native-disclosure.tsx' && /<\s*(?:details|summary)\b/.test(source);
  if (!htmlSelect && !disclosure && !source.includes('shadcn/native-select') && !(styles && source.includes('shadcn/')))
    return [];
  const parsed = parseSync(file, source);
  if (parsed.errors.length) throw new Error(`${file}: ${parsed.errors[0]!.message}`);
  const program = parsed.program;
  const findings: Finding[] = [];
  const form = browserForms.get(file);
  let fallback: Node | undefined;
  const imports = new Map<string, string>();
  const constants = new Map<string, Node>();
  for (const statement of program.body) {
    const declaration = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement;
    if (form && declaration?.type === 'FunctionDeclaration' && declaration.id?.name === form) fallback = declaration;
    if (statement.type === 'ImportDeclaration' && statement.importKind !== 'type') {
      const path = statement.source.value;
      const entry = path.startsWith('.') ? join(dirname(file), path) : path;
      if (/^(?:@rezics\/ui|packages\/ui\/src)\/shadcn\/native-select(?:\.tsx?)?$/.test(entry)) {
        findings.push({
          control: 'select',
          token: 'NativeSelect',
          line: source.slice(0, statement.start).split('\n').length,
        });
      }
      if (!styles) continue;
      const shared =
        /^(?:@rezics\/ui|packages\/ui\/src)\/shadcn\/(?:button|input|select|toggle|toggle-group)(?:\.tsx?)?$/;
      if (!shared.test(entry)) continue;
      for (const spec of statement.specifiers) {
        if (spec.type !== 'ImportSpecifier' || spec.importKind === 'type' || spec.imported.type !== 'Identifier')
          continue;
        if (controls.has(spec.imported.name)) imports.set(spec.local.name, spec.imported.name);
      }
    }
    if (statement.type === 'VariableDeclaration' && statement.kind === 'const') {
      for (const item of statement.declarations) {
        if (item.id.type === 'Identifier' && item.init) constants.set(item.id.name, item.init);
      }
    }
  }
  if (!imports.size && !htmlSelect && !disclosure) return findings;

  const visited = new Set<Node>();
  function inspect(root: Node, control?: string) {
    const pieces: { value: string; start: number }[] = [];
    const seen = new Set<Node>();
    // Follow only class-producing expressions. Conditions, labels and handler arguments are unrelated.
    function collect(node: Node) {
      if (seen.has(node)) return;
      seen.add(node);
      if (node.type === 'Literal' && typeof node.value === 'string') {
        pieces.push({ value: node.value, start: node.start });
      } else if (node.type === 'Identifier') {
        const value = constants.get(node.name);
        if (value) collect(value);
      } else if (node.type === 'JSXExpressionContainer' || node.type === 'TSAsExpression') {
        collect(node.expression);
      } else if (node.type === 'TemplateLiteral') {
        for (const part of node.quasis) pieces.push({ value: part.value.raw, start: part.start });
        node.expressions.forEach(collect);
      } else if (node.type === 'ConditionalExpression') {
        collect(node.consequent);
        collect(node.alternate);
      } else if (node.type === 'LogicalExpression') {
        if (node.operator !== '&&') collect(node.left);
        collect(node.right);
      } else if (node.type === 'ObjectExpression') {
        for (const prop of node.properties) if (prop.type === 'Property') collect(prop.key);
      } else if (node.type === 'CallExpression' && node.callee.type === 'Identifier') {
        if (mergers.has(node.callee.name)) node.arguments.forEach(collect);
        if (imports.get(node.callee.name) !== 'buttonVariants') return;
        control ??= 'buttonVariants';
        const options = node.arguments[0];
        if (options?.type !== 'ObjectExpression') return;
        for (const prop of options.properties) {
          if (prop.type !== 'Property') continue;
          const key = prop.key;
          const name = key.type === 'Identifier' ? key.name : key.type === 'Literal' ? key.value : null;
          if (name === 'className' || name === 'class') collect(prop.value);
        }
      }
    }
    collect(root);
    if (!control) return;
    for (const node of seen) visited.add(node);
    const wraps = pieces.some(({ value }) => /\b(?:whitespace-normal|wrap-anywhere|ui-control|h-auto)\b/.test(value));
    for (const { value, start } of pieces) {
      for (const match of value.matchAll(/\S+/g)) {
        if (!overrides(match[0], wraps)) continue;
        const line = source.slice(0, start + match.index).split('\n').length;
        findings.push({ control, token: match[0], line });
      }
    }
  }

  new Visitor({
    JSXElement(node) {
      const tag = node.openingElement.name;
      if (!disclosure || tag.type !== 'JSXIdentifier' || tag.name !== 'details') return;
      // A composed or conditional trigger can supply the summary. Plain body content leaves the browser's default.
      const first = node.children.find((child) =>
        child.type === 'JSXText'
          ? child.value.trim()
          : child.type !== 'JSXExpressionContainer' || child.expression.type !== 'JSXEmptyExpression',
      );
      if (
        !first ||
        first.type === 'JSXText' ||
        (first.type === 'JSXElement' &&
          first.openingElement.name.type === 'JSXIdentifier' &&
          /^(?!summary$)[a-z]/.test(first.openingElement.name.name))
      ) {
        findings.push({
          control: 'disclosure',
          token: '<details>',
          line: source.slice(0, node.start).split('\n').length,
        });
      }
    },
    JSXOpeningElement(node) {
      if (node.name.type !== 'JSXIdentifier') return;
      if (disclosure && node.name.name === 'summary') {
        findings.push({
          control: 'disclosure',
          token: '<summary>',
          line: source.slice(0, node.start).split('\n').length,
        });
      }
      if (node.name.name === 'select' && !(fallback && node.start >= fallback.start && node.end <= fallback.end)) {
        findings.push({ control: 'select', token: '<select>', line: source.slice(0, node.start).split('\n').length });
      }
      const control = imports.get(node.name.name);
      if (!control) return;
      for (const attr of node.attributes) {
        if (attr.type !== 'JSXAttribute' || !attr.value) continue;
        if (attr.name.name === 'className') inspect(attr.value, control);
        if (attr.name.name !== 'style' || attr.value.type !== 'JSXExpressionContainer') continue;
        const style = attr.value.expression;
        if (style.type !== 'ObjectExpression') continue;
        for (const prop of style.properties) {
          if (prop.type !== 'Property' || prop.key.type !== 'Identifier' || prop.value.type !== 'Literal') continue;
          const key = prop.key.name;
          const value = prop.value.value;
          if (!/^(?:height|minHeight|maxHeight|border.*Radius)$/.test(key)) continue;
          if (!key.startsWith('border') && ['44', '44px', '2.75rem', 'auto', '100%'].includes(String(value))) continue;
          findings.push({ control, token: `${key}: ${value}`, line: source.slice(0, prop.start).split('\n').length });
        }
      }
    },
    CallExpression(node) {
      if (visited.has(node) || node.callee.type !== 'Identifier') return;
      const name = node.callee.name;
      if (imports.get(name) === 'buttonVariants' || mergers.has(name)) inspect(node);
    },
    TemplateLiteral(node) {
      if (!visited.has(node) && node.expressions.some((part) => part.type === 'CallExpression')) inspect(node);
    },
  }).visit(program);
  return findings;
}

// Match occurrences, so reformatting is free but a second copy of an old override still fails.
export function newFindings(previous: Finding[], current: Finding[]): Finding[] {
  const counts = new Map<string, number>();
  for (const { control, token } of previous) {
    const key = `${control}:${token}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return current.filter(({ control, token }) => {
    const key = `${control}:${token}`;
    const remaining = counts.get(key) ?? 0;
    if (!remaining) return true;
    counts.set(key, remaining - 1);
    return false;
  });
}

function defaultBase(root: string): string {
  const refs = git(root, ['for-each-ref', '--format=%(refname)', 'refs/heads/dev', 'refs/remotes/origin/dev']);
  const dev = refs.split('\n')[0];
  return dev ? git(root, ['merge-base', 'HEAD', dev]) : 'HEAD';
}

function review(root: string, base: string | undefined) {
  const paths = ['--', 'apps', 'packages'];
  const files = new Map<string, string | undefined>();
  if (base) {
    const changes = gitList(root, ['diff', '--name-status', '-z', '-M', '--diff-filter=AMR', base, ...paths]);
    for (let i = 0; i < changes.length;) {
      const status = changes[i++]!;
      const previous = changes[i++]!;
      const file = status.startsWith('R') ? changes[i++]! : previous;
      files.set(file, status === 'A' ? undefined : previous);
    }
  } else {
    for (const file of gitList(root, ['ls-files', '-z', ...paths])) files.set(file, undefined);
  }
  for (const file of gitList(root, ['ls-files', '-z', '--others', '--exclude-standard', ...paths])) {
    files.set(file, undefined);
  }

  let count = 0;
  let styles = false;
  for (const [file, previous] of files) {
    if (!/^(?:apps\/overlay\/ui|(?:apps|packages)\/[^/]+\/src)\/.+\.tsx?$/.test(file)) continue;
    if (/\.(?:test|spec|d)\.tsx?$/.test(file)) continue;
    const path = join(root, file);
    if (!lstatSync(path, { throwIfNoEntry: false })?.isFile()) continue;
    const current = controlFindings(file, readFileSync(path, 'utf8'));
    if (!current.length) continue;
    const before = previous ? controlFindings(previous, git(root, ['show', `${base}:${previous}`])) : [];
    for (const { control, token, line } of newFindings(before, current)) {
      if (control === 'disclosure') {
        console.error(
          `${file}:${line}: ${token} exposes a browser disclosure. Run bun run guide disclosure for shared controls.`,
        );
      } else if (control === 'select') {
        console.error(
          `${file}:${line}: ${token} requires a browser fallback. Run bun run guide select for the shared choices.`,
        );
      } else {
        styles = true;
        console.error(`${file}:${line}: ${control} overrides shared control styles with "${token}"`);
      }
      count++;
    }
  }
  if (styles) {
    console.error(
      'Use shared size, variant and state styles or ui-control for wrapping. See packages/ui/README.md#control-sizes.',
    );
  }
  if (count) process.exitCode = 1;
}

if (import.meta.main) {
  const root = join(import.meta.dir, '..');
  const { values } = parseArgs({ options: { base: { type: 'string' }, all: { type: 'boolean' } } });
  if (values.base !== undefined && values.all) throw new Error('Choose either --base <ref> or --all.');
  const base =
    values.base === undefined
      ? undefined
      : git(root, ['rev-parse', '--verify', '--end-of-options', `${values.base}^{commit}`]);
  review(root, values.all ? undefined : (base ?? defaultBase(root)));
}
