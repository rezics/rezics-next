import type { AccessClient } from '../request/access.ts';
import type { HostedLanguageSnapshotRow } from './hosted-chapter-languages.ts';
import type { HostedDependencies, OrderedHostedPlacement } from './hosted-chapters-model.ts';
import type { ReleaseKey } from './hosted-chapter-release-store.ts';
export type ReleaseEvidence = (client: AccessClient) => Promise<readonly ReleaseKey[]>;
/** A direct selection may include private references. Record only anonymous or
 * Book-consented selections, without changing direct publication admission. */
export declare function prepareHostedChapterReleases(deps: HostedDependencies, catalogueId: string, threadId: string, publicationId: string, placements: readonly OrderedHostedPlacement[], languages: readonly HostedLanguageSnapshotRow[] | null, deadline: number): Promise<ReleaseEvidence>;
