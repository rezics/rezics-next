import type { AccountIdentity as AccountChoice } from './reference';

export type AccountChoiceLabelProps = { account: AccountChoice; peers?: readonly string[] };

export type AccountPickerProps = {
  viewer: string | null;
  name: string;
  label: string;
  required?: boolean;
  autoFocus?: boolean;
  disabled?: boolean;
  kind?: AccountChoice['kind'];
  exclude?: readonly string[];
  onChange?: (account: AccountChoice | null) => void;
  /** A private resource can require a narrower lookup bound to its reviewed version. */
  lookup?: (input: string, signal: AbortSignal) => Promise<AccountChoice | null>;
  missing?: string;
};
