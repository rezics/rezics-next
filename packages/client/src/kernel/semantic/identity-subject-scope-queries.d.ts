export type IdentityScopeSubject = {
    id: string;
    visibility: string;
    security_revision: string;
};
export type IdentityScopeGroup = {
    generation: string;
    version: string;
    closure_incarnation: string;
    observed_count: string;
};
export declare function identityScopeSubjects(ids: string, routes: string): string;
export declare function identityScopeGroup(home: string, terminal: string, epoch: string, originals: string): string;
