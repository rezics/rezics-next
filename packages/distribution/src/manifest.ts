import { groupArtifacts } from './artifacts.ts';
import type { PublishedArtifact } from './published-artifact.ts';
import {
  factValues,
  fileEvidence,
  selectedFacts,
  type CatalogueSource,
  type CatalogueRecord,
  type CataloguePlan,
} from './catalogue.ts';

const relations = {
  'rezics:includesPackage': ['rezics:Package', 'rezics:PackageRelease'],
  'rezics:includesAsset': ['rezics:CreativeAsset', 'rezics:AssetVersion'],
  'rezics:hasFile': ['schema:MediaObject'],
};
const limit = 64;
function rights(record: CatalogueRecord) {
  return {
    licenses: factValues(record, 'schema:license'),
    names: factValues(record, 'rezics:licenseName'),
    requests: factValues(record, 'schema:acquireLicensePage'),
    listings: selectedFacts(record, 'rezics:distributedOn').flatMap((row) => {
      const targets = (row.qualifiers ?? []).filter((q) => q.property.id === 'rezics:purchaseUrl');
      const address = targets[0]?.value;
      return targets.length === 1 &&
        address?.type === 'value' &&
        typeof address.content === 'string' &&
        row.value.type === 'value' &&
        typeof row.value.content === 'string'
        ? [{ platformId: row.value.content, statement: row.id, url: address.content }]
        : [];
    }),
  };
}

/** A review document only. Neither a package nor a licence can grant rights to a linked file.
 * Traverse named contents independently of requirements. Keep each file's terms and alternatives scoped. */
export async function distributionManifest(source: CatalogueSource, plan: CataloguePlan) {
  if (!plan.result.lock) throw new Error('Resolve the required packages first.');
  const pending = new Map<string, string[]>(
    plan.result.selected.map((row) => [row.releaseId, ['rezics:PackageRelease']]),
  );
  const nodes = [];
  const omissions = new Set<string>();
  const links: { from: string; property: string; to: string }[] = [];
  for (const [id, types] of pending) {
    const record = await source.get(id, 'manifest');
    const previous = plan.entries.find((row) => row.id === id);
    if (
      !record ||
      record.id !== id ||
      !types.includes(record.type) ||
      record.context !== plan.context ||
      record.release !== plan.release ||
      (previous && record.revision !== previous.revision)
    ) {
      if (plan.result.selected.some((row) => row.releaseId === id))
        throw new Error('A selected release changed. Resolve again.');
      omissions.add(id);
      continue;
    }
    const file = fileEvidence(record);
    const incomplete = record.incomplete ?? [];
    let artifacts: PublishedArtifact[] = [];
    let partial =
      file.partial ||
      file.locations.some((item) => item.status === 'ambiguous') ||
      ['schema:license', 'rezics:licenseName', 'schema:acquireLicensePage', 'rezics:distributedOn'].some((key) =>
        incomplete.includes(key),
      );
    if (!partial) {
      try {
        artifacts = groupArtifacts(file.locations.filter((item) => item.status === 'complete'));
      } catch {
        partial = true;
      }
    }
    nodes.push({ ...file, partial, rights: rights(record), artifacts });
    if (partial) omissions.add(id);
    for (const [property, targets] of Object.entries(relations)) {
      if (incomplete.includes(property)) omissions.add(id);
      const values = factValues(record, property);
      if (values.length > 64) omissions.add(id);
      for (const to of values.slice(0, 64)) {
        if (!pending.has(to)) {
          if (pending.size >= limit) {
            omissions.add(id);
            continue;
          }
          pending.set(to, targets);
        } else if (pending.get(to) !== targets && !pending.get(to)!.some((type) => targets.includes(type))) {
          omissions.add(id);
          continue;
        }
        links.push({ from: id, property, to });
      }
    }
  }
  return {
    version: 1,
    release: plan.release,
    context: plan.context,
    lock: plan.result.lock,
    partial: omissions.size > 0,
    omissions: [...omissions],
    nodes,
    links,
  };
}
