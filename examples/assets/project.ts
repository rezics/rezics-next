import { writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import {
  auditProject,
  captureProject,
  compareProjects,
  projectCredits,
  readProject,
} from '../../packages/distribution/src/project.ts';
import { projectEvidence } from '../../packages/distribution/src/library.ts';
import { loadAssetLibrary } from '../../packages/distribution/src/local.ts';
import { read } from './project-read.ts';

const string = { type: 'string' } as const;
const many = { ...string, multiple: true } as const;
const flag = { type: 'boolean' } as const;
const usage = 'Choose capture, audit, diff, lock or credits. See packages/distribution/PROJECT.md.';

async function main() {
  const [action, ...args] = process.argv.slice(2);
  const { values, tokens } = parseArgs({
    args,
    tokens: true,
    options: {
      catalogue: string,
      local: string,
      shop: many,
      order: many,
      project: string,
      next: string,
      notices: string,
      intake: string,
      library: string,
      output: string,
      commercial: flag,
      modify: flag,
      redistribute: flag,
      training: flag,
      seats: string,
    },
  });
  const seen = new Set<string>();
  for (const token of tokens) {
    if (token.kind !== 'option' || (seen.has(token.name) && token.name !== 'shop' && token.name !== 'order'))
      throw new Error(usage);
    seen.add(token.name);
  }
  function only(...names: (keyof typeof values)[]) {
    for (const name of Object.keys(values))
      if (name !== 'output' && !names.some((option) => option === name)) throw new Error(usage);
  }
  async function publish(data: unknown) {
    const content = typeof data === 'string' ? data : JSON.stringify(data) + '\n';
    if (values.output !== undefined) {
      await writeFile(values.output, content, { mode: 0o600, flag: 'wx' });
    } else process.stdout.write(content);
  }
  if (action === 'capture') {
    only('catalogue', 'shop', 'order', 'local');
    if ((values.shop?.length ?? 0) > 16 || (values.order?.length ?? 0) > 192)
      throw new Error('Too many pages or orders.');
    const buyerPages = [];
    for (const path of values.shop ?? []) buyerPages.push(await read(path));
    return publish(
      await captureProject({
        ...(values.local === undefined ? {} : { local: await read(values.local) }),
        ...(values.catalogue === undefined ? {} : { catalogue: await read(values.catalogue) }),
        buyerPages,
        ...(values.order ? { orderIds: values.order } : {}),
      }),
    );
  }
  if (!values.project) throw new Error(usage);
  const project = await readProject(await read(values.project));
  if (action === 'lock') {
    only('project');
    if (!project.catalogue) throw new Error('This selection has no Catalogue package lock.');
    return publish(project.catalogue.lock);
  }
  if (action === 'diff') {
    only('project', 'next');
    if (!values.next) throw new Error('Choose the candidate project with --next.');
    return publish(compareProjects(project, await readProject(await read(values.next))));
  }
  if (action === 'credits') {
    only('project', 'notices');
    return publish(projectCredits(project, values.notices === undefined ? undefined : await read(values.notices)));
  }
  if (action === 'audit') {
    only('project', 'notices', 'intake', 'library', 'commercial', 'seats', 'modify', 'redistribute', 'training');
    if (values.seats !== undefined && !/^[1-9][0-9]{0,4}$/.test(values.seats))
      throw new Error('Enter a seat count from 1 to 10000.');
    if (values.intake !== undefined && values.library !== undefined)
      throw new Error('Choose one intake report or one local index for file evidence.');
    const local = values.library === undefined ? undefined : await loadAssetLibrary(values.library);
    const evidence = local && projectEvidence(local.library, project);
    const report = auditProject(project, {
      use: {
        seats: values.seats === undefined ? 1 : Number(values.seats),
        commercial: !!values.commercial,
        modify: !!values.modify,
        redistribute: !!values.redistribute,
        training: !!values.training,
      },
      notices: values.notices === undefined ? undefined : await read(values.notices),
      intake: values.intake === undefined ? evidence : await read(values.intake),
    });
    await publish(
      local && evidence
        ? { ...report, libraryRevision: local.revision, omittedMirrors: evidence.omittedMirrors }
        : report,
    );
    if (report.issues.length) process.exitCode = 2;
    return;
  }
  throw new Error(usage);
}

await main();
