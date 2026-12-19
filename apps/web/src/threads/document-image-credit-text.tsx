import { ImageCreditText } from '@rezics/ui/cover';
import { m } from '../paraglide/messages.js';
import type { DocumentImagePresentation } from './document-media';

export type CreditProps = { credit: NonNullable<DocumentImagePresentation['credit']>; locale: string };

export function DocumentImageCredit({ credit, locale }: CreditProps) {
  return <ImageCreditText credit={credit} via={m.document_image_via({}, { locale: locale as never })} ugc />;
}
