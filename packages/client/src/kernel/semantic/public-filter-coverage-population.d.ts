import type { Pool, PoolClient } from 'pg';
import type { PrivacyReductionObservation, PrivacyReductionObservationRequest, PublicFilterCost, PublicFilterDependencyKey, PrivacyReductionStart } from './public-filter-source-contract.ts';
import type { PublicFilterAccessBindingPort, PublicFilterConsumerContext, PublicFilterSearchBindingPort } from './source-binding-port.ts';
export declare const discoveryPopulationFinal: string;
export type NamedBookPagePlan = Readonly<{
    reference: string;
    ceiling: number;
    work: string;
}>;
type CleanDiscoveryResume = Readonly<{
    pool: Pool;
    queried: string;
    bootstrap: string;
    namedOpening?: true;
    plan?: NamedBookPagePlan;
}>;
/** The immutable Source cut selects a plan. START still reads current coverage on its own snapshot. */
export declare function retainCleanDiscoveryResume(context: PublicFilterConsumerContext, cut: CleanDiscoveryResume): void;
export declare const bookPopulationGenericPlans = "SET LOCAL plan_cache_mode = 'force_generic_plan'";
export declare function cleanBookPopulationStart(pool: Pool, queried: string, start: PrivacyReductionStart | null): Readonly<{
    pool: Pool;
    queried: string;
    named: boolean;
}> | undefined;
type HandedOffStart = Readonly<{
    client: PoolClient;
    pageId: string;
    proof: string;
}>;
type PopulationAccess = Pick<PublicFilterAccessBindingPort, 'requireDeadline' | 'classifyUnavailability'>;
export declare function nativePopulationStartId(locator: string): string;
type Cost = {
    -readonly [K in keyof PublicFilterCost]: PublicFilterCost[K];
} & {
    statements: number;
    rows: number;
    bytes: number;
};
type Head = {
    phase: 'pending' | 'changed';
    source_home: number;
    source_epoch: number;
    current_epoch: number | null;
    position: string | null;
    population_fenced: boolean | null;
};
export type PopulationRequest = Extract<PrivacyReductionObservationRequest, {
    kind: 'population';
}>;
export type PopulationBinding = {
    slot: number;
    observation: string;
    registration: string;
    queried: string;
    covered: string;
    consumer: string;
    definition: string;
    bootstrap: string;
    read_definition: string;
    bootstrap_consumer: string;
    snapshot_kind: string;
    book_withdrawals: unknown;
    covered_generation: string;
    source_id: string;
    configuration: string;
    owner_epoch: number;
    release_digest: string;
    capture: string;
    book_request_capture?: string | null;
    dependency_keys: PublicFilterDependencyKey[];
    coverage_keys: string[];
    start_generation: string | null;
    page_id: string | null;
    page_state: string | null;
    page_rounds: number | null;
    page_charged: number | null;
    page_ceiling: number | null;
    page_tail: string | null;
    tail_consumed: number | null;
    boundary: string | null;
    boundary_consumed: number | null;
    boundary_window: string | null;
    page_children: {
        id: string;
        execution: string;
        consumer_window: string | null;
        page_ordinal: number | null;
        page_parent: string | null;
        page_consumed: number | null;
        page_size: number | null;
        page_raw: number | null;
        page_status: string | null;
    }[];
};
type Row = PopulationBinding & {
    coverage_bootstrap?: string;
    coverage_generation: string;
    incarnation: string;
    coverage_root: string;
    route_digest: string;
    execution: string | null;
    consumer_window: string | null;
    start_id: string | null;
    start_deadline: string | null;
    pending: boolean;
    fenced: boolean;
    withdrawal_verified: boolean;
    pending_verified: boolean;
    pending_keys: string[];
    book_rank_checked?: boolean;
    book_rank_verified?: boolean;
    tag_change_keys: number | null;
    admitted: boolean;
    inserted_start: string | null;
    started_page: string | null;
    finished_page: string | null;
    stock_retained?: boolean;
    heads: Head[];
    own_homes: number;
    own_book_baseline_lookup: boolean;
    own_book_baseline_used: boolean;
    own_book_head_lookup: boolean;
    own_book_heads_reused: number;
    own_subjects: number;
    own_births: number;
};
export type PopulationProof = Pick<Row, 'pending' | 'fenced' | 'heads'>;
export type PopulationCost = Cost;
type PublicationPopulation = Readonly<{
    job: string;
    bootstrap: string;
    terminal: Readonly<{
        step: string;
        root: string;
    }>;
}>;
export declare function readPublicFilterPagePopulations(pool: Pool, routeKey: Uint8Array, requests: readonly PopulationRequest[], search: PublicFilterSearchBindingPort, access: PublicFilterAccessBindingPort): Promise<PrivacyReductionObservation[]>;
export declare function readPublicFilterPopulation(pool: Pool, routeKey: Uint8Array, request: PopulationRequest, search: PublicFilterSearchBindingPort, access: PopulationAccess, publication?: PublicationPopulation): Promise<PrivacyReductionObservation>;
/** Internal START for the first page, while the exact native handoff transaction is open. */
export declare function readHandedOffDiscoveryStart(pool: Pool, routeKey: Uint8Array, request: PopulationRequest & {
    start: null;
}, search: PublicFilterSearchBindingPort, access: PopulationAccess, handoff: HandedOffStart): Promise<PrivacyReductionObservation>;
export {};
