export { acquireSource, type AcquiredSource, type AcquisitionOptions, type SourceInput } from './acquire.ts';
export { submitImageProposal, type ImageProposal, type ImageProposalResult } from './image.ts';
export { OnDemandInputError } from './input.ts';
export {
  inspectSubject,
  readProposalStatus,
  lookupEditionsByIsbn,
  type IsbnLookupOptions,
  type IsbnLookupResult,
} from './lookup.ts';
export {
  prepareCitedProposal,
  submitCitedProposal,
  type CitedProposalResult,
  type CitedStatementInput,
  type PreparedCitedProposal,
  type SubmitOptions,
} from './proposal.ts';
export {
  acquireWikidataPlace,
  readWikidataPlace,
  WIKIDATA_PLACE_LICENSE,
  type WikidataPlaceRecord,
  type WikidataPlaceAcquisitionOptions,
} from './wikidata-place.ts';
export { submitPlaceBoundary, submitPlaceProposal } from './place-proposal.ts';
