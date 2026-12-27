import type { OpeningActivity } from '../index.ts';
import { match } from './flow.ts';
import { packSmall, single } from './packing.ts';
import { emptyRoom, type Party, type Room } from './party.ts';
import { fixed, flexible } from './uniform.ts';

type Allocation = { rooms: Room[]; optimal: boolean };

// Let every party choose its highest paying compatible room without any
// capacity constraint. Each bid or posted seat still contributes at most once.
export function unconstrained(activities: OpeningActivity[], parties: Party[]) {
  const groups = new Map<number, { regular: number; bids: number; seats: number }>();
  for (const party of parties) {
    if (!party.mask) continue;
    const group = groups.get(party.mask) ?? { regular: 0, bids: 0, seats: 0 };
    if (party.explicit) group.bids += Math.max(...party.prices) * party.size;
    else group.regular += party.size;
    group.seats += party.size;
    groups.set(party.mask, group);
  }
  const floor = Array.from({ length: 1 << activities.length }, (_, mask) =>
    activities.reduce((max, a, i) => (mask & (1 << i) ? Math.max(max, a.price) : max), 0),
  );
  return (active: number) => {
    let revenue = 0;
    let seats = 0;
    for (const [mask, group] of groups) {
      if (!(active & mask)) continue;
      revenue += group.bids + group.regular * floor[active & mask]!;
      seats += group.seats;
    }
    return { revenue, seats };
  };
}

function solve(
  activities: OpeningActivity[],
  parties: Party[],
  queues: Party[][],
  component: number,
  order: number[],
): Allocation {
  const rooms = activities.map(emptyRoom);
  const first = order[0]!;
  if (order.length === 1) {
    rooms[first] = single(activities[first]!, first, queues[first]!);
    return { rooms, optimal: true };
  }
  const relevant = parties.filter((p) => p.mask & component);
  const size = relevant[0]!.size;
  const uniform = relevant.every((p) => p.size === size);
  if (uniform && relevant.every((p) => (p.mask & component) === component)) {
    flexible(activities, order, queues[first]!, rooms, size);
  } else if (uniform && order.every((i) => queues[i]![0]!.prices[i] === queues[i]!.at(-1)!.prices[i])) {
    const price = (i: number) => queues[i]![0]!.prices[i]!;
    fixed(
      activities,
      component,
      [...order].sort((a, b) => price(b) - price(a)),
      relevant,
      rooms,
      size,
    );
  } else if (uniform || !packSmall(activities, order, relevant, rooms)) {
    const optimal = match(activities, order, parties, queues, rooms, uniform ? size : 1);
    return { rooms, optimal };
  }
  return { rooms, optimal: true };
}

// The activity and request arrays are immutable for one planning pass. Cache by
// exact membership per destination. Costs and availability are still checked
// separately for each window. No key or private roster survives this pass.
export function allocator(activities: OpeningActivity[]) {
  const priority = activities.map((_, i) => i).sort((a, b) => activities[b]!.price - activities[a]!.price || a - b);
  const signatures = new Map<string, number>();
  const solved = new Map<string, Allocation>();

  return (parties: Party[]) => {
    const queues = activities.map((_, i) =>
      parties.filter((p) => p.mask & (1 << i)).sort((a, b) => b.prices[i]! - a.prices[i]! || b.size - a.size),
    );
    const keys = queues.map((queue, i) => {
      // Each request has a stable ordinal below 2,000, so one code unit per ID is lossless.
      const signature = String.fromCharCode(...queue.map((p) => p.index));
      if (!signatures.has(signature)) signatures.set(signature, signatures.size);
      return i + '/' + signatures.get(signature);
    });
    const neighbors = queues.map((queue) => queue.reduce((mask, p) => mask | p.mask, 0));
    return (active: number): Allocation => {
      const rooms = activities.map(emptyRoom);
      let optimal = true;
      let remaining = active;
      // Only activities with common parties compete. A flexible request for two
      // screens must not weaken the exact packing of an unrelated workshop.
      for (const i of priority) {
        const bit = 1 << i;
        if (!(remaining & bit)) continue;
        let component = bit;
        for (let previous = 0; previous !== component;) {
          previous = component;
          for (const j of priority) {
            if (component & (1 << j)) component |= neighbors[j]! & active;
          }
        }
        remaining &= ~component;
        const order = priority.filter((j) => component & (1 << j));
        const key = order.map((j) => keys[j]).join(',');
        let allocation = solved.get(key);
        if (!allocation) {
          allocation = solve(activities, parties, queues, component, order);
          solved.set(key, allocation);
        }
        for (const j of order) rooms[j] = allocation.rooms[j]!;
        if (!allocation.optimal) optimal = false;
      }
      return { rooms, optimal };
    };
  };
}
