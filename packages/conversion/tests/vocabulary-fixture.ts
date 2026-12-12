import { bundledDigest } from '@rezics/definitions/bundled';
import type { NativeIdentity, ResolvedConcept, ResolvedScheme } from '../src/source-vocabulary.ts';

export const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const native = (n: number, type: string): NativeIdentity => ({ id: id(n), type, releaseDigest: bundledDigest });
export const scheme = (taxonomy: string, uri: string, n: number): ResolvedScheme => ({
  taxonomy,
  uri,
  id: id(n),
  type: 'skos:ConceptScheme',
  releaseDigest: bundledDigest,
});
export const concept = (taxonomy: string, code: string, schemeId: string, n: number): ResolvedConcept => ({
  taxonomy,
  code,
  id: id(n),
  type: 'skos:Concept',
  schemeId,
  releaseDigest: bundledDigest,
});
