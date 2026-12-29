import type { SyncArea } from '@rezics/operations/account-sync';
import { getLocale } from '../paraglide/runtime.js';
import { signedIn } from './controller';
import type { SyncAdapter } from './types';

// Load only a selected product with work to do or an explicit request. Its regular adapter
// owns parsing, scope, limits and local writes, even if its normal editor is closed.
export async function loadSelection(owner: string, area: SyncArea): Promise<SyncAdapter | null> {
  const current = () => signedIn(owner);
  if (!current()) return null;
  switch (area) {
    case 'reading-orders':
      return (await import('../library/continue/reading-order-device')).readingOrderSync(owner, getLocale());
    case 'chapter-marks':
      return (await import('../library/continue/chapter-mark-sync')).chapterMarkSync(owner);
    case 'study':
      return (await import('../library/continue/study-sync')).studySync(owner);
    case 'passage-notes':
      return (await import('../library/continue/passage-notes')).passageNotesSync(owner);
    case 'comparison-notes':
      return (await import('../library/continue/comparison-notes')).comparisonNotesSync(owner);
    case 'research-projects':
      return (await import('../knowledge/research/project-store')).researchProjects(owner);
    case 'issue-marks':
      return (await import('../feeds/issue-marks')).issueMarkAdapter(owner);
    case 'shortcuts':
      return (await import('../products/shortcut-sync')).shortcutAdapter(owner, getLocale());
    case 'rank-boards':
      return (await import('../threads/subject-boards/rank-sync')).rankAdapter({ owner, current });
    case 'reading-plans':
      return (await import('../library/collections/reader/collection-public-reading/reading-shelf')).readingAdapter(
        owner,
      );
    case 'passage-bookmarks':
      return (await import('../books/reader/quotation-sync-store')).quotationLibrary(owner, current).adapter;
    case 'issue-stars':
      return (await import('../feeds/issue-stars')).issueStarAdapter(owner);
    case 'benchmarks':
      return (await import('../benchmarks/decision-sync')).decisionSync(owner);
    case 'ending-guides':
      return (await import('../features/catalogue/subject-comparison/endings/sync')).savedEndings(owner, current);
    case 'reader-display':
      return (await import('../books/reader/display-sync')).readerDisplaySync(owner);
    case 'video-positions':
      return (await import('../library/continue/video-position-sync')).videoPositionSync(owner);
    case 'opening-scenarios':
      return (await import('../openings-studio/scenario-sync')).scenarioSync(owner);
  }
}
