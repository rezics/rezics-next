/**
 * Full History composition extends the same command guards used by Account.
 * Foreign modules see only the application facades.
 */
import { WEBSITE_CLIENT_ID } from '@rezics/auth-contract';
import { registerAccessLifecycleSearchReader } from '../access/erasure-history-producers.ts';
import { registerCommerceHistoryConsumers } from '../commerce/erasure-history.ts';
import { registerCommunityHistoryConsumers } from '../community/erasure-history.ts';
import { registerContentHistoryConsumers } from '../content/erasure-history.ts';
import { bindNativeRecordSourceSetProducer, bindProgressRecordOwner } from '../history/adapters/index.ts';
import type { HistoryRegistry } from '../history/contract/index.ts';
import { lockRatingImportRelease } from '../library/erasure-import-receipts.ts';
import { registerCollectionPublicationConsumers } from '../library/erasure-publication-history.ts';
import { registerHostedReadingHistory } from '../library/hosted-reading-history.ts';
import { isWebsiteProgressRecordReceipt } from '../library/progress-record-receipt.ts';
import { registerOpeningHistoryConsumers } from '../openings/history.ts';
import { registerRatingHistoryConsumers } from '../rating/erasure-history.ts';
import { verifyRatingErasureDone } from '../rating/erasure-evidence.ts';
import { registerRecentHistoryConsumers } from '../search/recent-history.ts';
import { lockAccountLifecycleSearchConsumers } from '../search/account-lifecycle-history.ts';
import { registerSemanticHistoryConsumers, verifyRatingContinuation } from '../semantic/erasure-history.ts';
import {
  appendSemanticRecordSourceSet,
  beginSemanticRecordSourceSet,
  collectSemanticCandidateSource,
  collectSemanticRecordFacts,
  currentSemanticRecordSourceSet,
  pageSemanticRecordSourceSets,
  readSemanticRecordSourceSet,
  recordSemanticDocumentSource,
  requiresScopedSourceSetSeal,
  sealSemanticRecordSourceSet,
  semanticRecordSourceSetLocator,
  validateSemanticRecordSourceSetLocator,
  verifySemanticRecordSourceSet,
} from '../semantic/record-source-set.ts';
import { installIdentitySourceConsumerRuntime } from './identity-source-consumer.ts';
import { installSharedHistory } from './native-history.ts';

export { nativeHistoryComposition } from './native-history.ts';

function registerMainHistoryConsumers(history: HistoryRegistry) {
  registerCommerceHistoryConsumers(history);
  registerCommunityHistoryConsumers(history);
  registerContentHistoryConsumers(history);
  registerCollectionPublicationConsumers(history);
  registerHostedReadingHistory(history);
  registerOpeningHistoryConsumers(history);
  registerRatingHistoryConsumers(history, lockRatingImportRelease, verifyRatingContinuation);
  registerRecentHistoryConsumers(history);
  registerSemanticHistoryConsumers(history);
}

/** Process composition installs the native History before requests are served or Work runs. */
export function installNativeHistory(): void {
  registerAccessLifecycleSearchReader(lockAccountLifecycleSearchConsumers);
  bindProgressRecordOwner(WEBSITE_CLIENT_ID, isWebsiteProgressRecordReceipt);
  bindNativeRecordSourceSetProducer({
    appendSemanticRecordSourceSet,
    beginSemanticRecordSourceSet,
    collectSemanticCandidateSource,
    collectSemanticRecordFacts,
    currentSemanticRecordSourceSet,
    pageSemanticRecordSourceSets,
    readSemanticRecordSourceSet,
    recordSemanticDocumentSource,
    requiresScopedSourceSetSeal,
    sealSemanticRecordSourceSet,
    semanticRecordSourceSetLocator,
    validateSemanticRecordSourceSetLocator,
    verifySemanticRecordSourceSet,
  });
  installSharedHistory({ registerMainHistoryConsumers, verifyRatingErasureDone });
  installIdentitySourceConsumerRuntime();
}
