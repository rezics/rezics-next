import { BATCH_LIMIT, FIELD_GROUPS } from '@rezics/definitions/bulk';

// A dense Work can hold up to 256 direct VNDB memberships, their separately
// cited aggregate weights, and the ordinary facts from the same source record.
export const SOURCE_FACT_CANDIDATE_LIMIT = 640;
export const SOURCE_RECORD_CANDIDATE_LIMIT = SOURCE_FACT_CANDIDATE_LIMIT + (FIELD_GROUPS.length - 1) * BATCH_LIMIT;
// A complete refresh can retract every old candidate and propose every new one.
export const SOURCE_RECORD_COMMAND_LIMIT = 2 * SOURCE_RECORD_CANDIDATE_LIMIT;
