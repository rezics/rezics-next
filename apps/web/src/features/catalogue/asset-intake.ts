import { draftAssetIntake, intakeLimits, type IntakeIssue } from '@rezics/distribution/intake';
import { assetCodeOptions } from './asset-codes';
import { sheetUnits } from './asset-grid';
import { assetMeasurementUnit } from './asset-specifications';
import {
  canAddGenericFact,
  genericCreateFact,
  type GenericCreateDescriptor,
  type GenericCreateFact,
} from './generic-create-facts';
import { factLimit } from './subject-facts';

export const fileLimitMiB = intakeLimits.perFile / 1024 ** 2;
export type AssetDetails = {
  mime: 'model/gltf-binary' | 'image/png';
  measurements: Record<string, string>;
  warnings: Set<IntakeIssue['reason']>;
};

/** Discard the private graph, including its synthetic path, version, bindings and digests. */
export async function readAssetDetails(file: File): Promise<AssetDetails | undefined> {
  const model = /\.glb$/i.test(file.name);
  if ((!model && !/\.png$/i.test(file.name)) || !file.size || file.size > intakeLimits.perFile) return;
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.byteLength !== file.size) return;
  const review = await draftAssetIntake([{ path: model ? 'asset.glb' : 'asset.png', bytes }], {
    version: 'inspection',
  });
  const pin = review.files[0];
  const mime = model ? 'model/gltf-binary' : 'image/png';
  if (pin?.format !== mime || !pin.versionId) return;
  const version = review.records.find((entry) => entry.id === pin.versionId);
  if (version?.item.type !== 'rezics:AssetVersion' || version.source?.pointer) return;
  const measurements: Record<string, string> = {};
  const units = model
    ? { 'rezics:triangleCount': '1' }
    : {
        'rezics:pixelWidth': sheetUnits['rezics:pixelWidth'],
        'rezics:pixelHeight': sheetUnits['rezics:pixelHeight'],
      };
  for (const [id, unit] of Object.entries(units)) {
    const content = version.item.statements[id]?.[0]?.value.content;
    if (!content || typeof content === 'string' || content.unit !== unit || !/^\+\d+$/.test(content.amount)) return;
    measurements[id] = content.amount.slice(1);
  }
  return { mime, measurements, warnings: new Set(review.issues.map((issue) => issue.reason)) };
}

export function intakeKinds(descriptor: GenericCreateDescriptor, model: boolean) {
  const schema = descriptor.propertyDefinitions['rezics:assetKind']?.value;
  const options = assetCodeOptions('rezics:assetKind', schema && 'pattern' in schema && schema.pattern);
  return (model ? ['model'] : ['art', 'sprite', 'texture', 'ui', 'icon']).filter((kind) => options.includes(kind));
}

type Addition = { id: string; value: string | { unit: string; amount: string } };

/** A conflicting field, even a multivalued format, requires a manual decision. Never replace a holder. */
export function planAssetDetails(
  descriptor: GenericCreateDescriptor,
  facts: GenericCreateFact[],
  strings: Record<string, string>,
  measurements: Record<string, string>,
) {
  const additions: Addition[] = [];
  for (const [id, text] of Object.entries({ ...strings, ...measurements })) {
    const definition = descriptor.propertyDefinitions[id];
    if (!definition || !descriptor.definition.properties.includes(id) || definition.relation || definition.disclosure)
      return;
    const unit = assetMeasurementUnit(id, definition);
    if (Object.hasOwn(measurements, id) ? !unit : definition.datatype !== 'string' || !text) return;
    const present = facts.filter((item) => item.definition.iri === definition.iri);
    if (present.length) {
      const current = present[0]?.statement.value;
      if (present.length !== 1 || current?.type !== 'value' || current.content !== text) return;
      continue;
    }
    if (!canAddGenericFact(facts, definition)) return;
    additions.push({ id, value: unit ? { unit, amount: '+' + text } : text });
  }
  if (additions.length && additions.length + facts.length <= factLimit) return additions;
}

export function applyAssetDetails(
  descriptor: GenericCreateDescriptor,
  facts: GenericCreateFact[],
  additions: Addition[],
) {
  const next = [...facts];
  for (const { id, value } of additions) {
    const fact = genericCreateFact(descriptor, id);
    if (!fact || !canAddGenericFact(next, fact.definition)) return facts;
    fact.statement.value = { type: 'value', content: value };
    next.push(fact);
  }
  return next;
}
