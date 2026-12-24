import { ShortIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../../paraglide/messages.js';

export function ClassificationId({ id, peers, locale }: { id: string; peers: string[]; locale: string }) {
  const o = { locale: locale as never };
  return (
    <ShortIdentifier
      value={id}
      peers={peers}
      labels={{
        copy: m.classification_id_copy({}, o),
        copied: m.classification_id_copied({}, o),
        failed: m.classification_id_failed({}, o),
        inspect: m.classification_id_inspect({}, o),
        collapse: m.classification_id_hide({}, o),
      }}
    />
  );
}
