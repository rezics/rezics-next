import { type PublicStamp } from './book-presentation-inputs.ts';
import type { Pool } from 'pg';
import type { Release } from '@rezics/definitions';
import { type AnonymousSubjectRead } from '../access/anonymous-subject-read.ts';
type Role = 'summary' | 'reference';
type Display = {
    id: string;
    labels: Record<string, string>;
    type: string;
    types: string[];
    allowed: boolean;
    stamp: PublicStamp | null;
};
type Point = {
    id: string;
    route: number;
    deadline: number;
    access: AnonymousSubjectRead;
    active: {
        digest: string;
        release: Release;
    };
    resolve(value?: Display): void;
    reject(reason: unknown): void;
};
/** Summary and reference enroll independently. The reference cannot join
 * any observation dispatched before its own Summary has closed. */
export declare function readBookDisplayPoint(pool: Pool, role: Role, id: string, active: Point['active'], access: AnonymousSubjectRead, deadline: number): Promise<Display | undefined> | undefined;
export {};
