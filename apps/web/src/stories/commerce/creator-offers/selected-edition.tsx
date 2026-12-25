import type { ReactNode } from 'react';
import { useLocation } from '@tanstack/react-router';
import { creatorEditionSearch } from '../../../checkout/creator-offer-address';
import { CreatorOfferEditor } from '../../../checkout/creator-offer-editor';
import type { CreatorEditorPageData, CreatorOfferGuard } from '../../../checkout/creator-offers';
import { configuredPriceExample, creatorOfferFixture } from '../../../kernel/fake/creator-offers';
import { CreatorPreview } from './creator-preview';
import { getLocale } from '../../../paraglide/runtime.js';

const id = (n: number) => `019a2100-0000-7000-8000-${String(n).padStart(12, '0')}`;
export const ready = {
  selling: true,
  csrfToken: '',
  createKey: id(6),
  editor: {
    kind: 'ready',
    edition: {
      editionId: id(1),
      editionRevision: '2',
      identity: {
        subject: { id: id(3), kind: 'available', label: { value: 'Night Train', language: 'en' } },
        revisionCreatedAt: '2026-10-23T17:05:00.000Z',
      },
      state: 'published',
      targetSubjectId: id(3),
      creatorAccountId: creatorOfferFixture.contentEdition!.creatorAccountId,
      revisionId: id(5),
      sha256: 'abcdef0123456789'.repeat(4),
      licence: 'CC-BY-4.0',
    },
    schema: configuredPriceExample,
  },
} satisfies CreatorEditorPageData;
const localEditingGuard: CreatorOfferGuard = { isCurrent: () => true, csrfToken: () => null };
const retiredGuard: CreatorOfferGuard = { isCurrent: () => false, csrfToken: () => null };

function creatorEditorPath(editionId?: string) {
  return editionId ? `/creator/offers/new?editionId=${encodeURIComponent(editionId)}` : '/creator/offers/new';
}

function selectedEditionId(data: CreatorEditorPageData) {
  return data.editor.kind === 'ready' ? data.editor.edition.editionId : undefined;
}

function RouteBoundEditor({ data, retired = false }: { data: CreatorEditorPageData; retired?: boolean }) {
  const selected = creatorEditionSearch(
    useLocation({ select: (location) => location.search as Record<string, unknown> }),
  ).contentEditionId;
  const readyEdition = data.editor.kind === 'ready' ? data.editor.edition : undefined;
  const bound =
    readyEdition && selected !== readyEdition.editionId
      ? { ...data, editor: { kind: 'choose-edition' as const } }
      : data;
  return <CreatorOfferEditor data={bound} locale={getLocale()} guard={retired ? retiredGuard : localEditingGuard} />;
}

export function SuppliedEditor({
  data = ready,
  retired = false,
  editionId = selectedEditionId(data),
  children,
}: {
  data?: CreatorEditorPageData;
  retired?: boolean;
  editionId?: string;
  children?: ReactNode;
}) {
  return (
    <CreatorPreview path={creatorEditorPath(editionId)}>
      {children}
      <RouteBoundEditor data={data} retired={retired} />
    </CreatorPreview>
  );
}
