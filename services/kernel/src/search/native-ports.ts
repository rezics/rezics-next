import type { AccessClient } from '../request/access.ts';
import type { BookCardPublication } from '../semantic/index.ts';
import type { SearchAccessSourcePort } from './access-source-port.ts';
import type { SearchContentSourcePort } from './content-source-port.ts';
import type { SearchLibraryNativePort } from './library-native-port.ts';
import type { SearchSemanticSourcePort } from './semantic-source-port.ts';

/** Installed natives for Search Source, publication, scope, discovery and identity receiving. */
export type SearchNativePorts = Readonly<
  SearchSemanticSourcePort & SearchAccessSourcePort & SearchLibraryNativePort & SearchContentSourcePort
>;

export type BookCardPublicationReader = ((
  client: AccessClient,
  originals: readonly string[],
  languages: readonly string[],
) => Promise<ReadonlyMap<string, BookCardPublication>>) & {
  discard?(client: AccessClient, publications: ReadonlyMap<string, BookCardPublication>): Promise<void>;
  supportsLanguages?(languages: readonly string[]): boolean;
};
