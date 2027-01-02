import type { ReactNode } from 'react';
import type { RealmPolicy } from '../realm-policy';
import type { RealmPresentationImage } from '../../threads/board-community-source';

export type RealmDiscoverySort = 'all' | 'popular' | 'trending';

export type RealmDiscoveryEntry = Readonly<
  Pick<RealmPolicy, 'visibility' | 'joinPolicy'> & {
    realmId: string;
    address: string | null;
    name: string;
    description: string;
    avatar: RealmPresentationImage | null;
  }
>;

export type RealmDiscoveryState =
  | Readonly<{ kind: 'loading' }>
  | Readonly<{ kind: 'ready'; realms: readonly RealmDiscoveryEntry[]; next: string | null }>
  | Readonly<{ kind: 'unavailable' | 'closed' | 'restart' }>;

export type RealmDiscoverySectionProps = Readonly<{
  sort: RealmDiscoverySort;
  state: RealmDiscoveryState;
  locale: string;
  pending?: boolean;
  retry?: boolean;
  restart?: boolean;
  cursor?: string | undefined;
  onFirst?: () => void;
  onNext?: () => void;
  onRetry?: () => void;
  renderActions?: (realm: RealmDiscoveryEntry, href: string) => ReactNode;
}>;

export { RealmDiscoverySection } from './RealmDiscoverySection';
export { RealmListingStatus } from './listing-status';
