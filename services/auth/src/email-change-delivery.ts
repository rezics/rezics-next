export type EmailChangeDeliveryKind = 'verify-current' | 'verify-new' | 'changed';

export type EmailChangeDeliveryKey = {
  deliveryId: string;
  accountId: string;
  kind: EmailChangeDeliveryKind;
};

type Recipient = Omit<EmailChangeDeliveryKey, 'kind'> & { email: string };

export type EmailChangeDeliveryMessage =
  | (Recipient & {
      kind: 'verify-current' | 'verify-new';
      token: string;
      url: string;
      expiresAt: Date;
    })
  // The address is the previous recipient. The notice carries no proof or new address.
  | (Recipient & { kind: 'changed'; token?: never; url?: never; expiresAt?: never });

export type EmailChangeDeliveryReceipt = EmailChangeDeliveryKey & {
  state: 'accepted' | 'erased';
};

/** Private receiver port. An accepted receipt establishes receiver custody only. */
export interface EmailChangeDelivery {
  /** Repeat the same message under its original ID after an ambiguous outcome. Conflicting reuse fails. */
  deliver(message: EmailChangeDeliveryMessage): Promise<EmailChangeDeliveryReceipt>;
  /** Recover the exact recorded result without disclosing the recipient or proof. */
  lookup(key: EmailChangeDeliveryKey): Promise<EmailChangeDeliveryReceipt | null>;
  /** Remove the payload and fence this exact ID against later delivery, including before first receipt. */
  erase(key: EmailChangeDeliveryKey): Promise<EmailChangeDeliveryReceipt>;
}
