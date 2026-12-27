import { OPENING_REQUEST_LIMIT, type OpeningActivity } from '../index.ts';
import { book, emptyRoom, type Party, type Room } from './party.ts';

// Prices descend within a party size. Its prefix revenue is concave, so the
// best preceding total is monotone within each residue class modulo size.
function addSize(previous: Float64Array, size: number, queue: Party[], i: number) {
  const gain = [0];
  for (const party of queue) gain.push(gain.at(-1)! + party.prices[i]! * size);
  const next = new Float64Array(previous.length).fill(-1);
  const taken = new Uint16Array(previous.length);
  for (let residue = 0; residue < size; residue++) {
    const last = Math.floor((previous.length - 1 - residue) / size);
    function solve(first: number, end: number, low: number, high: number) {
      if (first > end) return;
      const total = (first + end) >> 1;
      const target = total * size + residue;
      let best = Math.max(low, total - queue.length);
      for (let from = best; from <= Math.min(total, high); from++) {
        const prior = previous[from * size + residue]!;
        if (prior < 0) continue;
        const value = prior + gain[total - from]!;
        if (value > next[target]!) {
          next[target] = value;
          best = from;
        }
      }
      taken[target] = total - best;
      solve(first, total - 1, low, best);
      solve(total + 1, end, best, high);
    }
    solve(0, last, 0, last);
  }
  return { next, taken };
}

export function single(activity: OpeningActivity, i: number, queue: Party[]): Room {
  const room = emptyRoom();
  if (!queue.length) return room;
  const { min, capacity } = activity;
  const sizes = new Map<number, Party[]>();
  let demand = 0;
  for (const party of queue) {
    const group = sizes.get(party.size) ?? [];
    group.push(party);
    sizes.set(party.size, group);
    demand += party.size;
  }
  if (sizes.size === 1 || demand <= capacity) {
    for (const party of queue) {
      if (room.seats + party.size > capacity) break;
      book(room, i, party);
    }
    return room;
  }
  let values = new Float64Array(capacity + 1).fill(-1);
  values[0] = 0;
  const trace = [];
  for (const [size, group] of sizes) {
    const { next, taken } = addSize(values, size, group, i);
    trace.push({ group, size, taken });
    values = next;
  }
  let best = 0;
  for (let n = 1; n <= capacity; n++) {
    if (values[n]! < 0) continue;
    if ((n >= min && best < min) || values[n]! >= values[best]!) best = n;
  }
  for (const { group, size, taken } of trace.reverse()) {
    const count = taken[best]!;
    for (let j = 0; j < count; j++) book(room, i, group[j]!);
    best -= count * size;
  }
  return room;
}

// Use exact mixed-radix occupancy states when the entire predecessor table
// fits the request-by-subset workspace. Otherwise every party goes to flow.
export function packSmall(activities: OpeningActivity[], order: number[], parties: Party[], rooms: Room[]) {
  const stride = activities.map(() => 0);
  const budget = OPENING_REQUEST_LIMIT * (1 << order.length);
  let states = 1;
  for (const i of order) {
    stride[i] = states;
    states *= activities[i]!.capacity + 1;
    if (states * parties.length > budget) return false;
  }
  const values = new Float64Array(states).fill(-1);
  const via = new Uint8Array(states * parties.length);
  values[0] = 0;
  function seats(state: number, i: number) {
    return Math.floor(state / stride[i]!) % (activities[i]!.capacity + 1);
  }
  for (const [p, party] of parties.entries()) {
    for (let state = states - 1; state >= 0; state--) {
      if (values[state]! < 0) continue;
      for (const i of order) {
        if (!(party.mask & (1 << i)) || seats(state, i) + party.size > activities[i]!.capacity) continue;
        const next = state + party.size * stride[i]!;
        const value = values[state]! + party.size * party.prices[i]!;
        if (value <= values[next]!) continue;
        values[next] = value;
        via[p * states + next] = i + 1;
      }
    }
  }
  let best = 0;
  let covered = 0;
  let attendance = 0;
  for (let state = 1; state < states; state++) {
    if (values[state]! < 0) continue;
    let minimum = 0;
    let count = 0;
    for (const i of order) {
      const n = seats(state, i);
      minimum += Math.min(n, activities[i]!.min);
      count += n;
    }
    const better = minimum - covered || values[state]! - values[best]! || count - attendance;
    if (better > 0) {
      best = state;
      covered = minimum;
      attendance = count;
    }
  }
  for (let p = parties.length - 1; p >= 0; p--) {
    const i = via[p * states + best]! - 1;
    if (i < 0) continue;
    const party = parties[p]!;
    book(rooms[i]!, i, party);
    best -= party.size * stride[i]!;
  }
  return true;
}
