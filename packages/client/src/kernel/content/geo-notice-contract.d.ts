export type GeoNoticeContext = Readonly<{
    subscriptionId: string;
    subscriptionRevision: number;
    transition: 'entered' | 'left' | 'published';
    targetId: string;
    targetKind: 'place' | 'activity';
    versionId: string;
}>;
/** Ignore malformed or unexpectedly expanded context on disclosure. */
export declare function isGeoNoticeContext(value: unknown): value is GeoNoticeContext;
