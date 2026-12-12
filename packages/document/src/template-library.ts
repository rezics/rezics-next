// SPDX-License-Identifier: Apache-2.0
import type { DocumentSnapshot } from './index.ts';
import type { TemplateDefinition } from './templates.ts';

export type TemplateKind = 'board' | 'document';
export type TemplateVisibility = 'private' | 'realm' | 'public';
export type TemplateSource = { id: string; revision: number };
export type TemplateDraft = {
  title: string;
  description: string;
  tags: string[];
  subjectIds: string[];
  language: string;
  definition: TemplateDefinition;
};
export type TemplateCard = Omit<TemplateDraft, 'definition'> & {
  id: string;
  ownerId: string;
  realmId: string | null;
  visibility: TemplateVisibility;
  kind: TemplateKind;
  revision: number;
  published: number | null;
  version: number;
  retired: boolean;
  editable: boolean;
  saved: boolean;
  uses: number;
  saves: number;
  updatedAt: string;
  source: TemplateSource | null;
};
export type TemplateRevision = { revision: number; title: string; kind: TemplateKind; createdAt: string };
export type TemplateDetail = TemplateCard & {
  definition: TemplateDefinition;
  inputSchema: unknown;
  latest: number;
  history: TemplateRevision[];
  nextHistory: number | null;
};
export type TemplateQuery = {
  scope?: 'public' | 'mine' | 'saved' | 'realm';
  realmId?: string;
  q?: string;
  kind?: TemplateKind;
  subjectId?: string;
  language?: string;
  tag?: string;
  ownerId?: string;
  sort?: 'recent' | 'popular' | 'recommended';
  cursor?: string;
};
export type TemplateList = { items: TemplateCard[]; next: string | null; canManageRealm: boolean };
export type TemplateSelection = { id: string; revision?: number; before?: number };
export type TemplateCommand =
  | { action: 'create'; draft: TemplateDraft; realmId?: string; source?: TemplateSource }
  | { action: 'edit'; id: string; version: number; draft: TemplateDraft }
  | { action: 'publish'; id: string; version: number; revision: number; visibility: TemplateVisibility }
  | { action: 'retire' | 'restore'; id: string; version: number }
  | { action: 'save'; id: string; saved: boolean }
  | { action: 'use'; id: string; revision: number; inputs: Record<string, unknown> };
export type TemplateResult = { id: string; revision: number; version: number; body?: DocumentSnapshot };
export type TemplateCapabilities = {
  mode: 'active' | 'read-only' | 'off';
  kinds: TemplateKind[];
  schema: unknown;
};

/** A lossless owner export stays available even after the rendering code for a format is removed. */
export type TemplateArchive = {
  archiveVersion: 1;
  id: string;
  revision: number;
  latest: number;
  realmId: string | null;
  formatVersion: number;
  kind: string;
  createdAt: string;
  draft: Omit<TemplateDraft, 'definition'> & { definition: unknown };
};
