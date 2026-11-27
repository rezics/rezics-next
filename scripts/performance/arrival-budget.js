// The issuer cycles through the ordered mix. A partial cycle retains its original slot order.
export function offeredByOperation(mix, arrivals) {
  const cycles = Math.floor(arrivals / mix.length);
  const remainder = arrivals % mix.length;
  const offered = {};
  for (const [index, name] of mix.entries()) {
    offered[name] = (offered[name] ?? 0) + cycles + Number(index < remainder);
  }
  return offered;
}

export function arrivalBudget(offered, withinBudget, budgetMs) {
  return {
    budgetMs,
    offered,
    withinBudget,
    missedBudget: offered - withinBudget,
    meetsP95: offered > 0 ? withinBudget >= Math.ceil((95 * offered) / 100) : null,
  };
}
