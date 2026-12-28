import type { BookFeedRead } from '@rezics/composition';
import { m } from '../../paraglide/messages.js';
import { presentationMessageOptions } from './curate-view-editor-messages';

export function bookOrderLabels(locale: string): Record<BookFeedRead['order'], string> {
  const options = presentationMessageOptions(locale);
  return {
    new: m.bd_order_new({}, options),
    newSerials: m.bd_order_serials({}, options),
    recentlyCompleted: m.bd_order_completed({}, options),
    topRatedCompleted: m.bd_order_rated({}, options),
    updated: m.bd_order_updated({}, options),
    latestChapters: m.bd_order_chapters({}, options),
    recentReviews: m.bd_order_reviews({}, options),
  };
}
