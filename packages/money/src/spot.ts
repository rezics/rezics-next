const maximumUnits = (1n << 63n) - 1n;
const basisPoints = 10_000n;

export function spotFeePerLot(price: bigint, rateBps: bigint): bigint {
  return (price * rateBps + basisPoints - 1n) / basisPoints;
}

/** Calculate exact limit-order amounts under validated instrument policy, rounding fees per lot. */
export function spotOrderAmounts(
  policy: {
    baseUnitsPerLot: bigint;
    quoteUnitsPerPriceTick: bigint;
    makerFeeBps: bigint;
    takerFeeBps: bigint;
  },
  order: { side: 'buy' | 'sell'; price: bigint; lots: bigint },
) {
  const { side, price, lots } = order;
  if (price <= 0n || lots <= 0n || price > maximumUnits || lots > maximumUnits) return { kind: 'bounds' } as const;
  if (price % policy.quoteUnitsPerPriceTick !== 0n) return { kind: 'tick' } as const;

  const baseUnits = policy.baseUnitsPerLot * lots;
  const quoteUnits = price * lots;
  const makerFeePerLot = spotFeePerLot(price, policy.makerFeeBps);
  const takerFeePerLot = spotFeePerLot(price, policy.takerFeeBps);
  const highestFeePerLot = makerFeePerLot > takerFeePerLot ? makerFeePerLot : takerFeePerLot;
  const holdPerLot = side === 'buy' ? price + highestFeePerLot : policy.baseUnitsPerLot;
  const holdUnits = holdPerLot * lots;
  if (baseUnits > maximumUnits || quoteUnits > maximumUnits || holdUnits > maximumUnits)
    return { kind: 'bounds' } as const;

  return {
    kind: 'ok',
    baseUnits,
    quoteUnits,
    makerFeeUnits: makerFeePerLot * lots,
    takerFeeUnits: takerFeePerLot * lots,
    holdPerLot,
    holdUnits,
  } as const;
}
