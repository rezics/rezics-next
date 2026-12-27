/** Native reads supplied to the Subject reading application by ordinary Kernel composition. */
export type SubjectReadingFenceTuple = Readonly<{
  route: number;
  source: string;
  external_id: string;
  field_group: string;
}>;
export type SubjectReadingFence = SubjectReadingFenceTuple &
  Readonly<{ takenDown: boolean; securityRevision: string | null }>;

export type SubjectGlobalReleaseHeads = Readonly<{
  digest: string;
  head: number;
  extensionDigest: string | null;
  extensionHead: number | null;
}>;

export type SubjectReadingNativePort<
  Runtime,
  Connection,
  Release,
  Context,
  Document,
  CharacterDocuments,
  Cover,
  FenceTuple extends SubjectReadingFenceTuple,
  Fence extends SubjectReadingFence,
> = Readonly<{
  readContextSnapshot(connection: Connection, context: string): Promise<Context | null>;
  /** Supply the activation head only when observed with this body on the supplied connection. */
  readActiveRelease(connection: Connection): Promise<{ digest: string; head?: number; release: Release } | null>;
  readRelease(connection: Connection, digest: string): Promise<Release | null>;
  readSubjectRevisionReleases(
    connection: Connection,
    digest: string,
    context: string,
    includeActive: boolean,
    observedGlobalHeads?: SubjectGlobalReleaseHeads | null,
  ): Promise<{
    active: { digest: string; release: Release } | null;
    layer: { digest: string; release: Release };
  }>;
  layerRelease(
    connection: Connection,
    release: { digest: string; release: Release },
    context: string,
  ): Promise<{ digest: string; release: Release }>;
  readCurrentDocument(runtime: Runtime, document: string): Promise<Document | null>;
  readCharacterDocuments(
    runtime: Runtime,
    subject: unknown,
    release: Release,
    locale: string,
  ): Promise<CharacterDocuments | undefined>;
  checkCover(connection: Connection, media: string): Promise<Cover | null>;
  checkCovers(connection: Connection, media: readonly string[]): Promise<ReadonlyMap<string, Cover | null>>;
  readCoverFences(connection: Connection, tuples: readonly FenceTuple[]): Promise<readonly Fence[]>;
  readAnchoredCoverFences(
    pool: Connection,
    partition: number,
    tuples: readonly FenceTuple[],
  ): Promise<readonly Fence[]>;
  importedTupleRoute(routeKey: Uint8Array, source: string, externalId: string): number;
}>;

/** Request-local Access preparation is explicit at the application boundary. */
export type SubjectReadingAuthorizationPort<Check, Permit = never> = Readonly<{
  prepareDetail(subject: string, permit?: Permit): Promise<Check>;
  prepareSummary(subject: string, related: readonly string[], permit?: Permit): Promise<Check>;
}>;
