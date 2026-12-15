export declare const KERNEL_POOL_MAX = 10;
export declare function readPoolAcquireTimeoutMillis(env?: NodeJS.ProcessEnv): number;
export type HttpPoolPolicy = 'shared' | 'separate';
export declare function readHttpPoolPolicy(value: string | undefined, connections: number, listeners?: number): HttpPoolPolicy;
