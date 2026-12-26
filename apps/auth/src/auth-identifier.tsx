import { ShortIdentifier, type ShortIdentifierProps } from '@rezics/ui/short-identifier';
import { m } from './paraglide/messages.js';

export function AuthIdentifier(props: Omit<ShortIdentifierProps, 'labels'>) {
  return (
    <ShortIdentifier
      {...props}
      labels={{
        copy: m.auth_owned_copy(),
        copied: m.auth_owned_copied(),
        failed: m.auth_owned_copy_failed(),
      }}
    />
  );
}
