import type { Pool } from 'pg';
/** Structural type hints for captured exact originals. Label and reader authority remain query-time checks. */
export declare function readConceptSubjectIds(pool: Pool, ids: readonly string[], deadline: number): Promise<Set<string>>;
