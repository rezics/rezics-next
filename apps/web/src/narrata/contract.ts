import * as v from 'valibot';
import {
  narrataArtifact,
  narrataChoiceRefs,
  narrataDigest,
  narrataExecution,
  narrataKey,
  narrataLanguage,
} from './book';

export const narrataApiPrefix = '/api/narrata/';
export const narrataCursor = v.pipe(v.string(), v.regex(/^commit:[0-9a-f]{64}$/));
export const narrataGraphGrant = 'x-rezics-narrata-full-graph';
export const narrataProvider = 'hosted-book';
export const narrataContent = v.strictObject({
  kind: v.picklist(['body', 'label']),
  provider: v.literal(narrataProvider),
  key: narrataKey,
});
export const narrataContentRequest = v.strictObject({
  artifactId: narrataArtifact,
  language: narrataLanguage,
  items: v.pipe(v.array(narrataContent), v.maxLength(256)),
});
export const narrataMapRequest = v.strictObject({
  artifactId: narrataArtifact,
  cursor: narrataCursor,
});
export const narrataOpen = v.object({
  artifactId: narrataArtifact,
  publicationId: narrataDigest,
  workId: narrataKey,
  execution: narrataExecution,
  library: v.pipe(v.array(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(255))), v.length(16)),
  namesId: v.nullable(narrataDigest),
});
export const graphDescription = v.object({
  artifact_id: narrataArtifact,
  format_version: v.literal(1),
  index_object_id: narrataDigest,
  choicesByNode: v.optional(narrataChoiceRefs),
  labels: v.pipe(
    v.array(
      v.object({
        cluster: v.pipe(v.string(), v.regex(/^cluster:[0-9a-f]{32}$/)),
        object_id: narrataDigest,
      }),
    ),
    v.maxLength(4096),
  ),
});
