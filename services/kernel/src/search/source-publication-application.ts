import { installSearchSourcePublicationApplication } from './source-publication-binding.ts';
export { searchSourcePublicationApplication } from './source-publication-binding.ts';
import { createSearchGenerationPublication, type SearchGenerationPublication } from './generation-publication.ts';
import { createSearchWriterGuard } from './writer-guard.ts';
import { retainNativePublicFilterMeaning } from './public-filter-meaning.ts';
import type {
  SearchNativePublicationCompletionReader,
  SearchPublicFilterSourceBinding,
  SearchSemanticSourcePort,
} from './semantic-source-port.ts';
import type { SearchGenerationPublicationConfig } from './generation-publication.ts';

type WriterOptions = Omit<Parameters<typeof createSearchWriterGuard>[0], 'pool' | 'search'>;
export type SearchSourcePublicationInput = Omit<
  SearchGenerationPublicationConfig,
  'binding' | 'creditSearch' | 'readPublicationCompletion' | 'writerGuard'
> &
  Readonly<{
    binding: SearchPublicFilterSourceBinding;
    writer: WriterOptions;
  }>;

export type SearchSourcePublicationApplication = Readonly<{
  activeRelease: SearchSemanticSourcePort['activeRelease'];
  boundedActiveRelease: SearchSemanticSourcePort['boundedActiveRelease'];
  hasVerifiedReleaseDigest: SearchSemanticSourcePort['hasVerifiedReleaseDigest'];
  createPublicFilterSourceBinding: SearchSemanticSourcePort['createPublicFilterSourceBinding'];
  createSubjectSourceKeyPages: SearchSemanticSourcePort['createSubjectSourceKeyPages'];
  publicFilterSource: SearchSemanticSourcePort['publicFilterSource'];
  readIdentityMappings: SearchSemanticSourcePort['readIdentityMappings'];
  readNativePublicFilterPublicationCompletion: SearchSemanticSourcePort['readNativePublicFilterPublicationCompletion'];
  readRelease: SearchSemanticSourcePort['readRelease'];
  subjectSource: SearchSemanticSourcePort['subjectSource'];
  createGenerationPublication(input: SearchSourcePublicationInput): SearchGenerationPublication;
}>;

/** Consumer-owned orchestration keeps the same binding for publication and writer admission. */
export function createSearchSourcePublicationApplication(
  port: SearchSemanticSourcePort,
): SearchSourcePublicationApplication {
  return Object.freeze({
    activeRelease: port.activeRelease,
    boundedActiveRelease: port.boundedActiveRelease,
    hasVerifiedReleaseDigest: port.hasVerifiedReleaseDigest,
    createPublicFilterSourceBinding: port.createPublicFilterSourceBinding,
    createSubjectSourceKeyPages: port.createSubjectSourceKeyPages,
    publicFilterSource: port.publicFilterSource,
    readIdentityMappings: port.readIdentityMappings,
    readNativePublicFilterPublicationCompletion: port.readNativePublicFilterPublicationCompletion,
    readRelease: port.readRelease,
    subjectSource: port.subjectSource,
    createGenerationPublication(input) {
      const { pool, search, binding, writer, ...generation } = input;
      const readPublicationCompletion: SearchNativePublicationCompletionReader = (request, context) =>
        port.readNativePublicFilterPublicationCompletion(binding, request, context);
      const writerGuard = createSearchWriterGuard({ pool, search, ...writer });
      const { creditSearch } = writer.source;
      return createSearchGenerationPublication({
        ...generation,
        meaning: retainNativePublicFilterMeaning(generation.meaning, port.hasVerifiedReleaseDigest),
        pool,
        search,
        binding,
        readPublicationCompletion,
        writerGuard,
        // Source repair must derive the same credit cut as the writer used for reconciliation.
        ...(creditSearch === undefined ? {} : { creditSearch }),
      });
    },
  });
}

/** Composition installs the current Semantic producer explicitly; module evaluation installs nothing. */
export function bindSearchSemanticSourcePort(port: SearchSemanticSourcePort): void {
  installSearchSourcePublicationApplication(createSearchSourcePublicationApplication(port));
}
