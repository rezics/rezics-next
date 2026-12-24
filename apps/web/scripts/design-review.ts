/** Compare screenshot receipts and record journey observations. The journey journal survives worktree cleanup. */
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

import { recordFinding, reviewIndex } from './design-findings';

const [name, action, source, observation, next, ...extra] = process.argv.slice(2);
const git = (...args: string[]) => execFileSync('git', args, { cwd: import.meta.dir, encoding: 'utf8' }).trim();
const root = join(dirname(git('rev-parse', '--path-format=absolute', '--git-common-dir')), '.temp', 'design');
if (name === undefined) {
  reviewIndex(root);
  process.exit(0);
}
if (!/^[a-z0-9][a-z0-9_-]*$/.test(name)) throw new Error('Expected a journey name.');
const directory = join(root, name);
if (action !== undefined) {
  if (
    (action !== 'revisit' && action !== 'observed') ||
    !source ||
    !/^[a-f0-9]{7,40}$/.test(source) ||
    !observation?.trim() ||
    !next?.trim() ||
    extra.length
  ) {
    throw new Error(
      'Usage: task design-review -- <journey> <revisit|observed> <commit> "<observation>" "<next step or limit>"',
    );
  }
  if (!lstatSync(directory).isDirectory()) throw new Error('Choose an existing local journey.');
  const revision = git('rev-parse', '--verify', source + '^{commit}').slice(0, 13);
  recordFinding(directory, { action, revision, observation, next });
  reviewIndex(root);
  process.exit(0);
}
mkdirSync(directory, { recursive: true });
if (lstatSync(directory).isSymbolicLink()) throw new Error('Choose a local journey directory.');
const journal = join(directory, 'task.md');
if (!existsSync(journal)) {
  writeFileSync(
    journal,
    `# ${name}

Started at ${git('rev-parse', 'HEAD')}. Record the actual source for each observation.

## Assignment

Owner and write boundary · entry · object and decision · effect · destination and return

## Next observation

Name the person, data and action most likely to disprove the design.

## Evidence

For each round, add the revision or local changes, story and image paths, what you saw at reading
size, effect on the user, alternatives considered, change chosen and what to check next.

## Handoff

Owner decision and revision · observed outcome and evidence · limits · unresolved cross-journey interaction, if any
`,
    { flag: 'wx' },
  );
}
type Capture = {
  storyId: string;
  locale: string;
  theme: string;
  requestedViewport: { width: number; height: number };
  actualViewport?: { width: number; height: number };
  image?: { file: string; width: number; height: number };
  screen?: { file: string; width: number; height: number };
  outcome?: { phase?: string; status?: string; storyId: string };
  pageErrors: string[];
  consoleErrors: string[];
};
type Receipt = {
  kind: string;
  captures: Capture[];
  failures: { job: { id: string; locale: string; theme: string; width?: number }; error: string }[];
  unmatchedSelectors: string[];
};
const issues: string[] = [];
const frames: {
  round: string;
  key: string;
  label: string;
  src: string;
  viewport: number;
  screen?: { src: string; width: number; height: number };
  width: number;
  height: number;
}[] = [];
for (const round of readdirSync(directory, { withFileTypes: true })) {
  if (!round.isDirectory()) continue;
  const folder = join(directory, round.name);
  const receipt = join(folder, 'capture.json');
  if (!existsSync(receipt) || !lstatSync(receipt).isFile()) continue;
  const data = JSON.parse(readFileSync(receipt, 'utf8')) as Receipt;
  if (data.kind !== 'storybook-screenshot') throw new Error(`Unsupported receipt at ${receipt}`);
  for (const selector of data.unmatchedSelectors) issues.push(`${round.name} · no match for ${selector}`);
  for (const { job, error } of data.failures) {
    issues.push(`${round.name} · ${job.id} · ${job.locale} ${job.theme} ${job.width ?? ''} · ${error}`);
  }
  for (const capture of data.captures) {
    const { storyId, locale, theme, actualViewport, requestedViewport, image, outcome } = capture;
    const { width, height } = requestedViewport;
    const key = [storyId, locale, theme, width, height].join('|');
    const label = `${storyId} · ${locale} · ${theme} · ${width}×${height}`;
    const prefix = `${round.name} · ${label}`;
    if (
      !image &&
      data.failures.some(
        ({ job }) =>
          job.id === storyId && job.locale === locale && job.theme === theme && (job.width ?? 1280) === width,
      )
    )
      continue;
    if (
      !image ||
      basename(image.file) !== image.file ||
      !image.file.endsWith('.png') ||
      outcome?.storyId !== storyId ||
      outcome.status !== 'success' ||
      outcome.phase !== 'finished' ||
      width !== actualViewport?.width ||
      height !== actualViewport.height
    ) {
      issues.push(`${prefix} · no matching successful capture`);
      continue;
    }
    const file = join(folder, image.file);
    if (!existsSync(file) || !lstatSync(file).isFile()) {
      issues.push(`${prefix} · missing image`);
      continue;
    }
    if (capture.pageErrors.length || capture.consoleErrors.length)
      issues.push(`${prefix} · inspect errors in capture.json`);
    if (image.width > width) issues.push(`${prefix} · image wider than viewport (${image.width}px)`);
    let visible;
    const view = capture.screen;
    if (view) {
      const path = join(folder, view.file);
      if (
        basename(view.file) !== view.file ||
        !view.file.endsWith('.screen.png') ||
        view.width !== width ||
        view.height !== height ||
        !existsSync(path) ||
        !lstatSync(path).isFile()
      ) {
        issues.push(`${prefix} · missing or mismatched visible screen`);
      } else {
        visible = { src: [round.name, view.file].map(encodeURIComponent).join('/'), width, height };
      }
    }
    frames.push({
      ...(visible ? { screen: visible } : {}),
      round: round.name,
      key,
      label,
      viewport: width,
      src: [round.name, image.file].map(encodeURIComponent).join('/'),
      width: image.width,
      height: image.height,
    });
  }
}
const template = readFileSync(join(import.meta.dir, 'design-review.html'), 'utf8');
const data = JSON.stringify({ name, frames, issues }).replaceAll('<', '\\u003c');
const report = join(directory, 'review.html');
writeFileSync(
  report,
  template.replace('<!-- REVIEW_DATA -->', () => data),
);
console.log(
  [
    journal,
    report,
    `${frames.length} frames · ${issues.length} capture ${issues.length === 1 ? 'notice' : 'notices'}`,
  ].join('\n'),
);
