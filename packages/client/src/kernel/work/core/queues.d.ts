import { type WorkQueueName } from '../contract/vocabulary.ts';
/** ADR-0033: governance has its own capacity; import enqueues must name their source partition. */
export declare const WORK_QUEUES: Readonly<{
    governance: Readonly<{
        workerConcurrency: 2;
        minPollingIntervalMs: 250;
    }>;
    effects: Readonly<{
        workerConcurrency: 8;
        partitionConcurrency: 1;
        minPollingIntervalMs: 50;
    }>;
    "locator-effects": Readonly<{
        workerConcurrency: 8;
        partitionConcurrency: 1;
        minPollingIntervalMs: 250;
    }>;
    media: Readonly<{
        workerConcurrency: 2;
        partitionConcurrency: 1;
    }>;
    workflows: Readonly<{
        workerConcurrency: 8;
    }>;
    delivery: Readonly<{
        workerConcurrency: 4;
    }>;
    import: Readonly<{
        workerConcurrency: 2;
        partitionConcurrency: 1;
    }>;
    maintenance: Readonly<{
        workerConcurrency: 2;
    }>;
    'moderation-assessment': Readonly<{
        workerConcurrency: 1;
    }>;
}>;
export declare function isWorkQueueName(value: string): value is WorkQueueName;
