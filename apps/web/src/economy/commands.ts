import { isMarketId, isPositiveUnits, isPredictionMarketId, isSpotId } from './address';

type OrderSide = 'buy' | 'sell';

export type PlaceOrder = {
  kind: 'place';
  instrument: string;
  key: string;
  side: OrderSide;
  price: string;
  lots: string;
};
export type CancelOrder = { kind: 'cancel'; instrument: string; order: string };
export type BuyItem = { kind: 'buy-item'; listing: string; revision: string; key: string };
type PlacePrediction = {
  kind: 'place-prediction';
  market: string;
  side: 'yes' | 'no';
  stake: string;
  expectedOpposingStake: string;
};
export type EconomyCommand = PlaceOrder | CancelOrder | BuyItem | PlacePrediction;
export type CommandOutcome =
  | { kind: 'accepted'; id: string }
  | { kind: 'denied' | 'rejected' | 'conflict' | 'uncertain' };

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

export function readCommand(value: unknown): EconomyCommand | null {
  if (!value || typeof value !== 'object' || !('kind' in value)) return null;
  if (
    value.kind === 'buy-item' &&
    'listing' in value &&
    isMarketId(value.listing) &&
    'revision' in value &&
    (value.revision === '0' || isPositiveUnits(value.revision)) &&
    'key' in value &&
    typeof value.key === 'string' &&
    uuid.test(value.key)
  )
    return { kind: 'buy-item', listing: value.listing, revision: value.revision, key: value.key };
  if (
    value.kind === 'place-prediction' &&
    'market' in value &&
    isPredictionMarketId(value.market) &&
    'side' in value &&
    (value.side === 'yes' || value.side === 'no') &&
    'stake' in value &&
    isPositiveUnits(value.stake) &&
    'expectedOpposingStake' in value &&
    isPositiveUnits(value.expectedOpposingStake)
  )
    return {
      kind: 'place-prediction',
      market: value.market,
      side: value.side,
      stake: value.stake,
      expectedOpposingStake: value.expectedOpposingStake,
    };
  if (!('instrument' in value)) return null;
  if (!isSpotId(value.instrument)) return null;
  if (value.kind === 'cancel' && 'order' in value && isSpotId(value.order))
    return { kind: 'cancel', instrument: value.instrument, order: value.order };
  if (
    value.kind === 'place' &&
    'key' in value &&
    typeof value.key === 'string' &&
    uuid.test(value.key) &&
    'side' in value &&
    (value.side === 'buy' || value.side === 'sell') &&
    'price' in value &&
    isPositiveUnits(value.price) &&
    'lots' in value &&
    isPositiveUnits(value.lots)
  )
    return {
      kind: 'place',
      instrument: value.instrument,
      key: value.key,
      side: value.side,
      price: value.price,
      lots: value.lots,
    };
  return null;
}

/** Keep one exact unacknowledged command of each kind per viewer across tab reloads. */
export function pendingCommand<Kind extends 'place' | 'buy-item'>(subject: string, kind: Kind, storage?: Storage) {
  type Command = Extract<PlaceOrder | BuyItem, { kind: Kind }>;
  const key = `rezics:economy:${kind}:${subject}`;
  return {
    read(): Command | null {
      try {
        const text = (storage ?? window.sessionStorage).getItem(key);
        if (!text) return null;
        const command = readCommand(JSON.parse(text));
        return command?.kind === kind ? (command as Command) : null;
      } catch {
        return null;
      }
    },
    retain(command: Command): boolean {
      try {
        (storage ?? window.sessionStorage).setItem(key, JSON.stringify(command));
        return true;
      } catch {
        return false;
      }
    },
    accept(command: Command) {
      try {
        if (this.read()?.key === command.key) (storage ?? window.sessionStorage).removeItem(key);
      } catch {
        // A retained retry continues to carry the original native identity.
      }
    },
  };
}
