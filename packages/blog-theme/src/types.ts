import type { PublishedArticle, PublishedSummary, PublisherPage } from '@rezics/blog';
import type { ComponentType, ReactNode } from 'react';

/** A host supplies a single admitted window and owns every route, cursor and interactive control. */
export type BlogListing = {
  kind: 'home' | 'archive';
  items: readonly PublishedSummary[];
  heading?: string;
  empty?: ReactNode;
  controls?: ReactNode;
  pagination?: ReactNode;
};

export type BlogReading = {
  kind: 'article';
  article: PublishedArticle;
  /** Supply a localized or hydrated reader here. If omitted, the shared document reader renders the snapshot. */
  body?: ReactNode;
  afterBody?: ReactNode;
  comments?: ReactNode;
};

export type BlogViewProps = {
  page: PublisherPage;
  homeHref: string;
  entryHref: (entry: PublishedSummary) => string;
  view: BlogListing | BlogReading;
  navigation?: ReactNode;
  actions?: ReactNode;
  footer?: ReactNode;
  locale?: string;
  /** Set to the REZICS Web origin on an independently deployed site. */
  imageOrigin?: string;
  optionHref?: (optionId: string) => string;
};

/** Executable code supplied explicitly by the operator of a self-hosted deployment. */
export type BlogTheme = {
  name: string;
  css?: string;
  View: ComponentType<BlogViewProps>;
};
