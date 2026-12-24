import { ShortIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../paraglide/messages.js';

export function CommunityIdentifier({ value, peers = [] }: { value: string; peers?: readonly string[] }) {
  return (
    <ShortIdentifier
      value={value}
      peers={peers}
      labels={{
        copy: m.classification_id_copy(),
        copied: m.classification_id_copied(),
        failed: m.classification_id_failed(),
        inspect: m.classification_id_inspect(),
        collapse: m.classification_id_hide(),
      }}
    />
  );
}
