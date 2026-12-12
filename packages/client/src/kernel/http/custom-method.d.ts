/** Registers an AIP-136 custom method using a path Elysia can route. */
export declare function customMethod<const Path extends string, const Verb extends string>(path: Path, verb: Verb): `${Path}/$${Verb}`;
export declare function customMethodVerb(path: string): string | undefined;
/** Converts an internal route or OpenAPI path to its public AIP-136 form. */
export declare function customMethodPath(path: string): string;
