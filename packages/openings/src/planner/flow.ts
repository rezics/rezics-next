import type { OpeningActivity } from '../index.ts';
import { book, type Party, type Room } from './party.ts';

// Residual paths have at most six room vertices. A moved bidder keeps the
// same offer. A moved non-bidder earns the difference in posted prices.
// Two stacks per directed edge suffice to find its best available transfer.
function top(stack: number[], held: Uint8Array) {
  while (stack.length && !held[stack.at(-1)!]) stack.pop();
  return stack.at(-1);
}

export function match(
  activities: OpeningActivity[],
  order: number[],
  parties: Party[],
  queues: Party[][],
  rooms: Room[],
  unit: number,
) {
  const available = Uint8Array.from(parties, (p) => p.size / unit);
  const held = activities.map(() => new Uint8Array(parties.length));
  const minimum = activities.map((a) => Math.ceil(a.min / unit));
  const capacity = activities.map((a) => Math.floor(a.capacity / unit));
  const occupied = activities.map(() => 0);
  const cursor = activities.map(() => 0);
  const links = activities.map(() =>
    activities.map(() => ({ first: [] as number[], second: [] as number[], move: -1 })),
  );
  const gain = new Float64Array(activities.length);
  const via = new Int8Array(activities.length);
  const chosen = new Int32Array(activities.length);

  function place(i: number, p: number, quantity: number) {
    const row = held[i]!;
    const party = parties[p]!;
    if (!row[p]) {
      for (const j of order) {
        if (j === i || !(party.mask & (1 << j))) continue;
        const link = links[i]![j]!;
        const preferBid = activities[i]!.price >= activities[j]!.price;
        (preferBid === party.explicit ? link.first : link.second).push(p);
      }
    }
    row[p] = row[p]! + quantity;
  }

  function augment() {
    for (const i of order) {
      const queue = queues[i]!;
      let next = cursor[i]!;
      while (next < queue.length && !available[queue[next]!.index]) next++;
      cursor[i] = next;
      gain[i] = queue[next]?.prices[i] ?? -Infinity;
      chosen[i] = queue[next]?.index ?? -1;
      via[i] = -1;
      for (const j of order) {
        if (i === j) continue;
        const edge = links[i]![j]!;
        edge.move = top(edge.first, held[i]!) ?? top(edge.second, held[i]!) ?? -1;
      }
    }

    // Bellman-Ford on gains. The current flow is optimal for its cardinality,
    // so no positive residual cycle can improve one of these paths.
    for (let step = 1; step < order.length; step++) {
      let changed = false;
      for (const i of order) {
        if (gain[i] === -Infinity) continue;
        for (const j of order) {
          const p = links[i]![j]!.move;
          if (p < 0) continue;
          const prices = parties[p]!.prices;
          const value = gain[i]! + prices[j]! - prices[i]!;
          if (value <= gain[j]!) continue;
          gain[j] = value;
          via[j] = i;
          chosen[j] = p;
          changed = true;
        }
      }
      if (!changed) break;
    }

    // The last room alone gains occupancy. Prioritize filling its minimum
    // over profit, then admit zero-gain paths for the attendance tie break.
    let end = -1;
    let mandatory = false;
    for (const i of order) {
      if (occupied[i]! >= capacity[i]! || chosen[i]! < 0) continue;
      const needed = occupied[i]! < minimum[i]!;
      if (!needed && gain[i]! < 0) continue;
      if (end < 0 || (needed && !mandatory) || (needed === mandatory && gain[i]! > gain[end]!)) {
        end = i;
        mandatory = needed;
      }
    }
    if (end < 0) return false;
    let amount = Math.min(capacity[end]!, mandatory ? minimum[end]! : Infinity) - occupied[end]!;
    for (let i = end; i >= 0; i = via[i]!) {
      const from = via[i]!;
      amount = Math.min(amount, (from < 0 ? available : held[from]!)[chosen[i]!]!);
    }
    for (let i = end; i >= 0; i = via[i]!) {
      const from = via[i]!;
      const source = from < 0 ? available : held[from]!;
      const p = chosen[i]!;
      source[p] = source[p]! - amount;
      place(i, p, amount);
    }
    occupied[end] = occupied[end]! + amount;
    return true;
  }

  while (augment()) {
    // Every successful path fills at least one new seat.
  }

  const booked = new Uint8Array(parties.length);
  let optimal = true;
  for (const i of order) {
    for (const party of queues[i]!) {
      const count = held[i]![party.index]!;
      if (!count) continue;
      if (count * unit !== party.size) {
        optimal = false;
        continue;
      }
      book(rooms[i]!, i, party);
      booked[party.index] = 1;
    }
  }

  // Discard all fractional placements. Refill gaps with remaining whole
  // parties, first covering minimums, then in descending offered-price order.
  if (!optimal) {
    for (const phase of ['min', 'capacity'] as const) {
      for (const i of order) {
        const room = rooms[i]!;
        const activity = activities[i]!;
        for (const party of queues[i]!) {
          if (room.seats >= activity[phase]) break;
          if (booked[party.index] || room.seats + party.size > activity.capacity) continue;
          book(room, i, party);
          booked[party.index] = 1;
        }
      }
    }
  }
  return optimal;
}
