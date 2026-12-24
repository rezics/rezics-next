import type { BrowserSession } from '../../reader/lifetime/index';
import type { ReadCredentialMode } from '../../reader/lifetime/contract';
import type { ComponentProps, ComponentType, ReactNode } from 'react';
import type { CoverCard } from '@rezics/ui/cover-card';
import type { PublicationPrepare } from '../realm-publication-preparation';
import type { PublicationSend } from '../publication-subject-picker';
import type { FollowControlProps } from '../../library/follow-control';
import type { PublishedSubject, ShelfPage } from '../realm-page-model';

/** Presentation never supplies native admission. These are the existing browser producer's states. */
export type CommunitySession = BrowserSession;

export type RealmPublicationCategory = 'characters' | 'works' | 'concepts';
export type RealmCategoryIdentity = { id: string; key: RealmPublicationCategory };

export type RealmShelfTransport = {
  publications(input: {
    cursor?: string;
    credentialMode: ReadCredentialMode;
    category?: RealmPublicationCategory;
  }): Promise<ShelfPage<PublishedSubject>>;
  change?: PublicationSend;
  prepare?: PublicationPrepare;
};

/** Each method makes one physical native page read, retaining sparse windows and native order. */
export type CommunityRealmReading = {
  transport: RealmShelfTransport & { change: PublicationSend; prepare: PublicationPrepare };
  requireReaderOrigin: boolean;
};

/**
 * The complete Space/Realm visit's bounded application dependencies. The route host supplies these values;
 * the consumer neither starts a session nor constructs another owner's browser/native implementation.
 */
export type CommunityVisitApplication = {
  readonly session: CommunitySession;
  readonly locale: string;
  readonly href: string;
  /** The original operations object, not a newly wrapped transport, is part of source retirement. */
  readonly operationsIdentity: object | undefined;
  readonly reading: (realmId: string, locale: string) => CommunityRealmReading;
  readonly publicationHref: (
    subject: { id: string; label: string },
    realmId: string,
    returnTo: string,
    locale: string,
    view?: 'discussion',
  ) => string;
  readonly coverSrc: ComponentProps<typeof CoverCard>['cover']['src'];
  readonly Heading: ComponentType<{ className?: string; children: ReactNode }>;
  readonly Follow: ComponentType<Pick<FollowControlProps, 'targetId' | 'renderAction' | 'panelTarget'>>;
  readonly ResourceAccess: ComponentType<{ resourceId: string }>;
  readonly Departure: ComponentType<{ children: ReactNode }>;
};
