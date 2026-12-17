import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import {
  auditProject,
  readProject,
  type ProjectManifest,
  type ProjectUsage,
} from '../../packages/distribution/src/project.ts';
import { read } from './project-read.ts';

const extensions = new Set(['wav', 'mp3', 'ogg', 'png', 'jpg', 'jpeg', 'webp']);

/** Prepare facts and a byte pin for one reviewed import. Never send the buyer's receipt to the editor. */
export function reviewMedia(project: ProjectManifest, orderId: string, sha256: string, use: ProjectUsage) {
  const selected = project.orders.find((order) => order.orderId === orderId);
  const file = selected?.offer.files.find((pin) => pin.sha256 === sha256);
  if (!selected || !file) throw new Error('Choose a file digest and order from the same project.');
  const extension = file.name.split('.').at(-1)!.toLowerCase();
  if (!file.name.includes('.') || !extensions.has(extension) || file.size > 32 * 1024 ** 2)
    throw new Error('Choose a PNG, JPEG, WebP, WAV, MP3 or Ogg Vorbis file up to 32 MiB.');
  const report = auditProject(project, { use });
  const byOffer = new Map(
    project.orders.filter((order) => order.status !== 'refunded').map((order) => [order.offer.id, order]),
  );
  const orders = new Set([selected]);
  for (const order of orders) {
    for (const id of order.offer.requires) {
      const dependency = byOffer.get(id);
      if (!dependency) throw new Error('Required order missing. Review the project audit.');
      orders.add(dependency);
    }
  }
  const refs = new Set([...orders].map((order) => 'order:' + order.orderId));
  const blocked = report.issues.find((issue) => refs.has(issue.ref) && issue.code !== 'missing-credit');
  if (blocked)
    throw new Error('Review this order and its requirements before importing. Finding ' + blocked.code + '.');
  const lines = [
    'Approved file ' + JSON.stringify(file.name),
    'Requested use ' + JSON.stringify(report.use),
    'Review all required credits and permissions before publishing.',
  ];
  for (const { offer } of orders) {
    lines.push(
      '',
      JSON.stringify(offer.title) + ' · ' + JSON.stringify(offer.version),
      JSON.stringify(offer.license.name) + ' · ' + offer.license.seats + ' seats',
      offer.license.attribution ? 'Attribution required' : 'No attribution flag',
      JSON.stringify(offer.license.terms),
    );
  }
  const payload = JSON.stringify({
    format: 'rezics.media.v1',
    project: project.sha256,
    sha256,
    size: file.size,
    extension,
    review: lines.join('\n'),
  });
  if (Buffer.byteLength(payload) > 64 * 1024) throw new Error('Review exceeds 64 KiB.');
  return { payload, sha256: createHash('sha256').update(payload).digest('hex') };
}

export async function prepareMedia() {
  const string = { type: 'string' } as const,
    flag = { type: 'boolean' } as const;
  const { values, tokens } = parseArgs({
    tokens: true,
    options: {
      project: string,
      order: string,
      sha256: string,
      output: string,
      seats: string,
      commercial: flag,
      modify: flag,
      redistribute: flag,
      training: flag,
    },
  });
  if (
    !values.project ||
    !values.order ||
    !values.sha256 ||
    !values.output ||
    tokens.length !== Object.keys(values).length
  )
    throw new Error('Choose --project, --order, --sha256 and a new --output JSON file.');
  if (values.seats !== undefined && !/^[1-9][0-9]{0,4}$/.test(values.seats))
    throw new Error('Enter a seat count from 1 to 10000.');
  const snapshot = await readProject(await read(values.project));
  const descriptor = reviewMedia(snapshot, values.order, values.sha256, {
    seats: values.seats === undefined ? 1 : Number(values.seats),
    commercial: !!values.commercial,
    modify: !!values.modify,
    redistribute: !!values.redistribute,
    training: !!values.training,
  });
  await writeFile(values.output, JSON.stringify(descriptor) + '\n', { flag: 'wx', mode: 0o600 });
  console.log(JSON.stringify({ project: snapshot.sha256, review: descriptor.sha256, file: values.sha256 }));
}

if (import.meta.main) await prepareMedia();
