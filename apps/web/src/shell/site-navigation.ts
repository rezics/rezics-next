import { createNavigation } from './navigation';
import { m } from '../paraglide/messages.js';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { Tags, ChartNoAxesCombined, FileText, MessageSquarePlus, FilePenLine } from 'lucide-react';
import { contextsNavigation } from '../features/contexts/navigation';
import { myLogsNavigation } from '../library/my-logs';
import { zonesNavigation } from '../features/zones/manage/navigation';
import { catalogueNavigation } from '../features/catalogue/navigation';
import { importReviewNavigation } from '../features/import-review/navigation';
import { communityNavigation } from '../community/navigation';
import { libraryNavigation } from '../library/navigation';

export const siteNavigation = createNavigation([
  ...contextsNavigation,
  ...myLogsNavigation,
  ...zonesNavigation,
  ...catalogueNavigation,
  ...importReviewNavigation,
  ...communityNavigation,
  ...libraryNavigation,
  {
    id: 'shell.global-discussion',
    kind: 'creation',
    group: 'create',
    order: 0,
    href: `/discussions/new/${PAGE_GLOBAL_CONTEXT}`,
    signedIn: true,
    icon: MessageSquarePlus,
    label: ({ locale }) => m.shell_global_discussion({}, { locale }),
  },
  {
    id: 'shell.studio-draft',
    kind: 'creation',
    group: 'create',
    order: 1,
    href: '/studio?section=create',
    match: 'query',
    signedIn: true,
    icon: FilePenLine,
    label: ({ locale }) => m.studio_workspace_create({}, { locale }),
  },
  {
    id: 'commerce.creator-offers',
    kind: 'navigation',
    group: 'personal',
    order: 15,
    label: ({ locale }) => m.creator_offers_heading({}, { locale }),
    href: '/creator/offers',
    match: 'prefix',
    signedIn: true,
    operation: 'offer.list',
    icon: Tags,
  },
  {
    id: 'commerce.creator-sales',
    kind: 'navigation',
    group: 'personal',
    order: 16,
    label: ({ locale }) => m.creator_sales_heading({}, { locale }),
    href: '/creator/sales',
    match: 'prefix',
    signedIn: true,
    operation: 'commerce_sale.list',
    icon: ChartNoAxesCombined,
  },
  {
    id: 'commerce.creator-statements',
    kind: 'navigation',
    group: 'personal',
    order: 17,
    label: ({ locale }) => m.statements_heading({}, { locale }),
    href: '/creator/statements',
    match: 'prefix',
    signedIn: true,
    operation: 'payout_statement.list',
    icon: FileText,
  },
]);
