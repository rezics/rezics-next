export { acquireSource, type AcquiredSource, type AcquisitionOptions, type SourceInput } from './acquire.ts';
export { OnDemandInputError } from './input.ts';
export { lookupEditionsByIsbn, type IsbnLookupOptions, type IsbnLookupResult } from './lookup.ts';
export {
  prepareCitedProposal,
  submitCitedProposal,
  type CitedProposalResult,
  type CitedStatementInput,
  type PreparedCitedProposal,
  type SubmitOptions,
} from './proposal.ts';
