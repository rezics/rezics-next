import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { inspectLiterals, inspectProof, estimateRanges } from '../../apps/local-editor/src/manuscript-report.ts';
import { comparePassages } from '../../apps/web/src/features/catalogue/cite/history.ts';
import { openProject } from '../../apps/web/src/features/catalogue/cite/project.ts';
import { inspectChapterStart } from '../../apps/web/src/studio/manuscript-proof-pages.ts';
import { retainedCopy } from '../../apps/web/src/studio/manuscript-review-text.ts';
import { hostedImportLimits } from '../../apps/web/src/studio/hosted-import-archive.ts';
import { fileLimit, readTable } from '../../packages/definitions/src/research-table.ts';
import { betaNotes, changedClaims, copyRoutes, freshRound, terminology } from './writing-tables.ts';

const usage = `bun examples/opportunities/writing.ts COMMAND
terms TABLE LANGUAGE FILE... [--page N]
beta CURRENT.txt (READER VERSION SENT.txt RETURN.txt)... [--page N]
round TABLE OLD_VERSION NEW_VERSION
markers BEFORE.json AFTER.json FILE [--page N]
excerpt FILE [ALIAS...] [--page N]
proof FILE HEADING_LINE... [--require LINE=TEXT] [--omit TEXT] [--page N | --reviewed DIGEST]
count FILE FIRST-LAST...
pages LAYOUT.txt HEADING [--omit TEXT] [--page N]
routes TABLE [TITLE FILE]...
claims OLD_BRIEF NEW_BRIEF TRANSLATIONS LOCALE...
See examples/opportunities/writing.md for file layouts and private output.`;

async function bytes(path: string | URL, limit: number) {
  const file = Bun.file(typeof path === 'string' ? resolve(path) : path);
  if (file.size > limit) throw new Error('File exceeds byte limit ' + limit);
  const data = new Uint8Array(await file.slice(0, limit + 1).arrayBuffer());
  if (data.byteLength > limit) throw new Error('File exceeds byte limit ' + limit);
  return data;
}

const text = async (path: string) =>
  new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await bytes(path, 16 * 1024 * 1024));
const table = async (path: string | URL) => readTable(await bytes(path, fileLimit));
const template = () => table(new URL('./beta-notes.research-table.json', import.meta.url));
const handout = async (path: string) => retainedCopy(await bytes(path, hostedImportLimits.sourceBytes));

function pageReport(layout: string, heading: string, omit: string[], page: number) {
  const normalize = (value: string) => value.trim().replace(/\s+/gu, ' ');
  const placement = inspectChapterStart(layout, heading);
  const warnings = inspectLiterals(omit.length ? normalize(layout) : '', omit.map(normalize), page);
  return { ...placement, warnings };
}

async function run() {
  const {
    positionals: [command, ...args],
    values,
  } = parseArgs({
    allowPositionals: true,
    options: {
      page: { type: 'string' },
      require: { type: 'string', multiple: true },
      omit: { type: 'string', multiple: true },
      reviewed: { type: 'string' },
      help: { type: 'boolean' },
    },
  });
  if (values.help) return usage;
  const page = Number(values.page ?? 1);
  const omit = values.omit ?? [];
  if (
    !command ||
    !Number.isSafeInteger(page) ||
    page < 1 ||
    (values.page && !['terms', 'beta', 'markers', 'excerpt', 'proof', 'pages'].includes(command)) ||
    (values.page && values.reviewed !== undefined) ||
    (omit.length && command !== 'proof' && command !== 'pages') ||
    ((values.require || values.reviewed !== undefined) && command !== 'proof')
  )
    throw new Error(usage);
  const [a, b, c] = args;
  if (!a) throw new Error(usage);
  switch (command) {
    case 'terms': {
      if (!b || !c || args.length > 18) throw new Error(usage);
      const { records, queries, rows } = terminology(await table(a), b);
      const volumes = [];
      for (const file of args.slice(2)) {
        const source = await text(file);
        const { results, nextPage } = inspectLiterals(source, queries, page);
        volumes.push({
          file,
          digest: Bun.SHA256.hash(source, 'hex'),
          nextPage,
          results: results.map((hit) => ({ ...hit, rows: rows.get(hit.query!) })),
        });
      }
      return { records, volumes };
    }
    case 'beta': {
      const { text: feedback, ...summary } = await betaNotes(
        await template(),
        await handout(a),
        args.slice(1),
        page,
        handout,
      );
      console.error(JSON.stringify(summary));
      return feedback;
    }
    case 'round':
      if (!b || !c || args.length !== 3) throw new Error(usage);
      return freshRound(await template(), await table(a), b, c);
    case 'markers': {
      if (!b || !c || args.length !== 3) throw new Error(usage);
      const before = await openProject(Bun.file(resolve(a)));
      const after = await openProject(Bun.file(resolve(b)));
      const { pairs, reassigned } = comparePassages(before.citations, after.citations, before.chapters, after.chapters);
      const changed = pairs.filter((pair) => pair.before?.marker && pair.differences.length);
      const queries = changed.map((pair) => pair.before!.marker!.text);
      return { reassigned, changed, ...inspectLiterals(await text(c), queries, page) };
    }
    case 'excerpt':
      return inspectLiterals(await text(a), args.slice(1), page, true);
    case 'proof': {
      if (!b || args.length > 513) throw new Error(usage);
      const required = new Map<number, string[]>();
      for (const clause of values.require ?? []) {
        const match = /^([1-9]\d*)=(.+)$/.exec(clause);
        if (!match || !match[2]!.trim()) throw new Error(usage);
        const line = Number(match[1]);
        const list = required.get(line) ?? [];
        list.push(match[2]!);
        required.set(line, list);
      }
      const source = await text(a);
      const report = {
        sourceDigest: Bun.SHA256.hash(source, 'hex'),
        ...inspectProof(source, args.slice(1).map(Number), required, omit, page),
      };
      const digest = Bun.SHA256.hash(JSON.stringify(report), 'hex');
      if (values.reviewed === undefined) return { ...report, digest };
      if (
        digest !== values.reviewed ||
        report.warnings.results.length ||
        report.chapters.some((part) => part.missing.length)
      )
        throw new Error('Recheck the selected proof, missing phrases and omissions');
      return report.chapters.map((part) => part.markdown).join('');
    }
    case 'count':
      if (!b || args.length > 513) throw new Error(usage);
      return estimateRanges(await text(a), args.slice(1));
    case 'pages':
      if (!b || args.length !== 2) throw new Error(usage);
      return pageReport(await text(a), b, omit, page);
    case 'routes': {
      if (args.length % 2 !== 1 || args.length > 33) throw new Error(usage);
      const versions = new Map<string, string>();
      for (let i = 1; i < args.length; i += 2) {
        const title = args[i]!;
        if (versions.has(title)) throw new Error('Repeated copy title');
        versions.set(title, Bun.SHA256.hash(await text(args[i + 1]!), 'base64'));
      }
      return copyRoutes(await table(a), versions);
    }
    case 'claims':
      if (!b || !c || args.length < 4 || args.length > 35) throw new Error(usage);
      return changedClaims(await table(a), await table(b), await table(c), args.slice(3));
    default:
      throw new Error(usage);
  }
}

try {
  const result = await run();
  if (typeof result === 'string') await Bun.write(Bun.stdout, result);
  else console.log(JSON.stringify(result, null, 2));
} catch (error) {
  console.error(error instanceof Error ? error.message : usage);
  process.exitCode = 1;
}
