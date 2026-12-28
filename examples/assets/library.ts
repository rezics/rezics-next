import { writeFile } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { readProfile } from '../../apps/web/src/features/asset-tools/particles/profile.ts';
import {
  findLibraryFiles,
  libraryName,
  projectEvidence,
  summarizeLibrary,
  trackLibraryProject,
  trackedFiles,
} from '../../packages/distribution/src/library.ts';
import {
  LibraryScanInterrupted,
  draftLibrarySelection,
  loadAssetLibrary,
  requireSeparatePath,
  saveAssetLibrary,
  stageLibraryFile,
  syncLibrarySource,
  verifyLibrarySelection,
} from '../../packages/distribution/src/local.ts';
import { captureProject, readProject } from '../../packages/distribution/src/project.ts';
import { checkedIntake } from './intake-review.ts';
import { read } from './project-read.ts';
import { selection } from './selection.ts';

const string = { type: 'string' } as const;
const flag = { type: 'boolean' } as const;
const usage =
  'Choose sync, summary, find, record, track, uses, evidence, pins, draft, stage, untrack or forget. See packages/distribution/LOCAL.md.';
function required(value: string | undefined, option: string) {
  if (!value?.trim()) throw new Error('Supply --' + option + '.');
  return value;
}
function count(value?: string) {
  if (value === undefined) return;
  if (!/^(0|[1-9][0-9]{0,14})$/.test(value)) throw new Error('Use a whole count.');
  return Number(value);
}
function bounds(lines: string[] = []) {
  const entries = lines.map((line) => {
    const parts = /^([a-zA-Z]+)=([0-9]+(?:[.][0-9]+)?)$/.exec(line);
    if (!parts) throw new Error('Use a numeric fact such as triangleCount=2000.');
    return [parts[1]!, Number(parts[2]!)] as const;
  });
  if (new Set(entries.map(([key]) => key)).size !== entries.length)
    throw new Error('Use one bound of each kind per fact.');
  return Object.fromEntries(entries);
}
async function main() {
  const [action, ...args] = process.argv.slice(2);
  const { values, tokens } = parseArgs({
    args,
    tokens: true,
    options: {
      library: string,
      source: string,
      root: string,
      revision: string,
      output: string,
      full: flag,
      watch: string,
      query: string,
      kind: string,
      extension: string,
      folder: string,
      sha256: string,
      duplicates: flag,
      unused: flag,
      'used-by': string,
      offset: string,
      limit: string,
      'min-size': string,
      inspection: string,
      'min-fact': { ...string, multiple: true },
      'max-fact': { ...string, multiple: true },
      'max-size': string,
      name: string,
      project: string,
      replace: string,
      file: { ...string, multiple: true },
      manifest: string,
      pack: string,
      version: string,
      images: string,
      'catalogue-only': flag,
    },
  });
  const seen = new Set<string>();
  for (const token of tokens) {
    if (token.kind !== 'option' || (!['file', 'min-fact', 'max-fact'].includes(token.name) && seen.has(token.name)))
      throw new Error(usage);
    seen.add(token.name);
  }
  function only(...names: (keyof typeof values)[]) {
    const options = new Set<string>(['library', 'revision', ...names]);
    if (Object.keys(values).some((key) => !options.has(key))) throw new Error(usage);
  }
  const file = required(values.library, 'library');
  async function publish(value: unknown) {
    const content = JSON.stringify(value) + '\n';
    if (values.output === undefined) process.stdout.write(content);
    else await writeFile(values.output, content, { flag: 'wx', mode: 0o600 });
  }

  if (action === 'sync') {
    only('source', 'root', 'full', 'watch');
    const name = libraryName(values.source);
    const root = required(values.root, 'root');
    requireSeparatePath(file, root);
    const seconds = count(values.watch);
    if (seconds !== undefined && (seconds < 5 || seconds > 86400))
      throw new Error('Use a polling interval from 5 to 86400 seconds.');
    const stop = new AbortController();
    function cancel() {
      stop.abort();
    }
    process.once('SIGINT', cancel);
    process.once('SIGTERM', cancel);
    try {
      let initial = true;
      let anchor: string | undefined;
      do {
        const current = await loadAssetLibrary(file, initial);
        const prior = current.library.sources.find((source) => source.name === name);
        if (!initial && prior?.anchor !== anchor)
          throw new Error('Source removed. Start a new sync to register it again.');
        if (initial && values.revision !== undefined && current.revision !== values.revision)
          throw new Error('Library changed.');
        let result: Awaited<ReturnType<typeof syncLibrarySource>>;
        try {
          result = await syncLibrarySource(current.library, {
            root,
            name,
            full: values.full,
            particles: readProfile,
            signal: stop.signal,
          });
        } catch (error) {
          const transient =
            error instanceof LibraryScanInterrupted ||
            ['ENOENT', 'EBUSY'].includes((error as NodeJS.ErrnoException).code ?? '');
          if (!transient || seconds === undefined || initial) throw error;
          console.error('Source changed during sync. Keeping the previous index until the next poll.');
          await wait(seconds * 1000, undefined, { signal: stop.signal });
          continue;
        }
        const { library, scan, changes } = result;
        stop.signal.throwIfAborted();
        const revision = await saveAssetLibrary(file, library, current.revision);
        anchor = library.sources.find((row) => row.name === name)!.anchor;
        if (initial || revision !== current.revision) {
          const report = Object.fromEntries(
            Object.entries(changes).map(([kind, rows]) => [kind, { count: rows.length, examples: rows.slice(0, 100) }]),
          );
          await publish({
            revision,
            scan,
            changes: report,
            affectedProjects: result.affectedProjects,
            ...summarizeLibrary(library),
          });
        }
        if (seconds === undefined) return;
        initial = false;
        await wait(seconds * 1000, undefined, { signal: stop.signal });
      } while (!stop.signal.aborted);
    } catch (error) {
      if (!stop.signal.aborted || !(error instanceof Error && error.name === 'AbortError')) throw error;
    } finally {
      process.off('SIGINT', cancel);
      process.off('SIGTERM', cancel);
    }
    return;
  }

  const { library, revision } = await loadAssetLibrary(file);
  if (values.revision !== undefined && values.revision !== revision)
    throw new Error('Library changed. Review the current revision.');
  function getSource() {
    const source = library.sources.find((row) => row.name === values.source);
    if (!source) throw new Error('Choose a known --source.');
    return source;
  }
  function describe() {
    return { revision, ...summarizeLibrary(library) };
  }
  switch (action) {
    case 'summary':
      only('output');
      return publish(describe());
    case 'find': {
      only(
        'source',
        'query',
        'kind',
        'extension',
        'folder',
        'sha256',
        'duplicates',
        'unused',
        'used-by',
        'offset',
        'limit',
        'min-size',
        'inspection',
        'min-fact',
        'max-fact',
        'max-size',
        'output',
      );
      const { source, query, kind, extension, folder, sha256, duplicates, unused } = values;
      if (values.offset !== undefined && values.revision === undefined)
        throw new Error('Pin --revision to continue a result window.');
      const result = findLibraryFiles(library, {
        source,
        query,
        kind,
        extension,
        folder,
        sha256,
        duplicates,
        unused,
        project: values['used-by'],
        offset: count(values.offset),
        limit: count(values.limit),
        minSize: count(values['min-size']),
        inspection: values.inspection,
        minFacts: bounds(values['min-fact']),
        maxFacts: bounds(values['max-fact']),
        maxSize: count(values['max-size']),
      });
      return publish({ revision, ...result });
    }
    case 'record': {
      only('source', 'root', 'file', 'manifest', 'name', 'output');
      const root = required(values.root, 'root');
      const output = required(values.output, 'output');
      requireSeparatePath(output, root);
      const name = libraryName(values.name);
      const paths = await selection(values.file, values.manifest);
      const project = await captureProject({ local: await verifyLibrarySelection(getSource(), root, paths) });
      const next = trackLibraryProject(library, name, project);
      // Publish the recoverable input before changing the index. A failed index commit
      // can be retried with track, without rereading different bytes from the source.
      await publish(project);
      const updated = await saveAssetLibrary(file, next, revision);
      process.stdout.write(JSON.stringify({ revision: updated, name, project: project.sha256 }) + '\n');
      return;
    }
    case 'track': {
      only('name', 'project', 'replace');
      const project = await readProject(await read(required(values.project, 'project')));
      const next = trackLibraryProject(library, libraryName(values.name), project, values.replace);
      const updated = await saveAssetLibrary(file, next, revision);
      return publish({ revision: updated, ...summarizeLibrary(next) });
    }
    case 'untrack':
    case 'forget': {
      only(action === 'untrack' ? 'name' : 'source');
      required(values.revision, 'revision');
      const next = { ...library };
      if (action === 'untrack') {
        const name = libraryName(values.name);
        next.projects = next.projects.filter((project) => project.name !== name);
        if (next.projects.length === library.projects.length) throw new Error('Unknown project.');
      } else {
        const source = getSource();
        next.sources = next.sources.filter((row) => row !== source);
      }
      const updated = await saveAssetLibrary(file, next, revision);
      return publish({ revision: updated, ...summarizeLibrary(next) });
    }
    case 'uses':
      only('name', 'output');
      return publish({ revision, project: trackedFiles(library, libraryName(values.name)) });
    case 'evidence': {
      only('project', 'output');
      const project = await readProject(await read(required(values.project, 'project')));
      return publish({ revision, project: project.sha256, ...projectEvidence(library, project) });
    }
    case 'pins': {
      only('source', 'root', 'file', 'manifest', 'output');
      const root = required(values.root, 'root');
      if (values.output !== undefined) requireSeparatePath(values.output, root);
      return publish(await verifyLibrarySelection(getSource(), root, await selection(values.file, values.manifest)));
    }
    case 'draft': {
      only('source', 'root', 'file', 'manifest', 'version', 'pack', 'images', 'catalogue-only', 'output');
      const root = required(values.root, 'root');
      if (values.output !== undefined) requireSeparatePath(values.output, root);
      const images = values.images;
      if (
        images !== undefined &&
        images !== 'icon' &&
        images !== 'ui' &&
        images !== 'art' &&
        images !== 'texture' &&
        images !== 'sprite'
      )
        throw new Error('Choose art, texture, sprite, icon or ui.');
      const report = checkedIntake(
        await draftLibrarySelection(getSource(), root, await selection(values.file, values.manifest), {
          version: required(values.version, 'version'),
          pack: values.pack,
          imageKind: images,
          particles: readProfile,
        }),
      );
      if (!values['catalogue-only']) return publish(report);
      const compact = { release: report.release, records: report.records.map(({ id, item }) => ({ id, item })) };
      if (compact.records.length > 512 || Buffer.byteLength(JSON.stringify(compact)) + 1 > 262144)
        throw new Error('Split this Catalogue into smaller selections for the private workspace.');
      return publish(compact);
    }
    case 'stage': {
      only('source', 'root', 'file', 'sha256', 'output');
      if (values.file?.length !== 1) throw new Error('Stage one selected pin at a time.');
      const file = await stageLibraryFile(
        getSource(),
        required(values.root, 'root'),
        values.file[0]!,
        required(values.sha256, 'sha256'),
        required(values.output, 'output'),
      );
      process.stdout.write(JSON.stringify({ revision, ...file }) + '\n');
      return;
    }
    default:
      throw new Error(usage);
  }
}

try {
  await main();
} catch (error) {
  // Native filesystem errors can include absolute paths. Keep diagnostics local to the logical operation.
  const code = (error as NodeJS.ErrnoException)?.code;
  console.error(
    code
      ? 'Local library operation failed (' + code + '). Verify folder access, locks and new output paths.'
      : error instanceof SyntaxError
        ? 'Invalid local JSON document.'
        : error instanceof Error
          ? error.message
          : usage,
  );
  process.exitCode = 1;
}
