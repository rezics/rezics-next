import type { OpeningActivity } from '../index.ts';
import { book, type Party, type Room } from './party.ts';

// All parties can attend every room. An explicit bid covers every floor,
// so take the highest bids first and reserve expensive seats for people
// paying posted prices. Filling minima fixes the mandatory seat counts.
export function flexible(activities: OpeningActivity[], order: number[], queue: Party[], rooms: Room[], size: number) {
  const targets = activities.map(() => 0);
  let remaining = queue.length;
  for (const phase of ['min', 'capacity'] as const) {
    for (const i of order) {
      const activity = activities[i]!;
      const limit = Math.min(Math.floor(activity.capacity / size), Math.ceil(activity[phase] / size));
      const extra = Math.min(remaining, limit - targets[i]!);
      targets[i] = targets[i]! + extra;
      remaining -= extra;
    }
  }
  const attendance = queue.length - remaining;
  const bids = queue.filter((p) => p.explicit);
  const posted = queue.filter((p) => !p.explicit);
  const regular = Math.max(0, attendance - bids.length);
  let position = 0;
  for (const i of order) {
    for (let j = 0; j < targets[i]!; j++) {
      const party = position < regular ? posted[position]! : bids[position - regular]!;
      book(rooms[i]!, i, party);
      position++;
    }
  }
}

// Fixed revenue per destination. For each activity subset, Hall's bound
// counts every party able to attend at least one of its activities once.
export function fixed(
  activities: OpeningActivity[],
  component: number,
  order: number[],
  parties: Party[],
  rooms: Room[],
  size: number,
) {
  const groups = new Map<number, Party[]>();
  for (const party of parties) {
    const key = party.mask & component;
    const group = groups.get(key) ?? [];
    group.push(party);
    groups.set(key, group);
  }
  const slack = new Int32Array(1 << activities.length);
  for (let set = component; set; set = (set - 1) & component) {
    for (const [mask, group] of groups) {
      if (set & mask) slack[set] = slack[set]! + group.length;
    }
  }
  const wanted = activities.map(() => 0);
  for (const phase of ['min', 'capacity'] as const) {
    for (const i of order) {
      const activity = activities[i]!;
      const limit = Math.min(Math.floor(activity.capacity / size), Math.ceil(activity[phase] / size));
      let extra = limit - wanted[i]!;
      const bit = 1 << i;
      for (let set = component; set; set = (set - 1) & component) {
        if (set & bit) extra = Math.min(extra, slack[set]!);
      }
      wanted[i] = wanted[i]! + extra;
      for (let set = component; set; set = (set - 1) & component) {
        if (set & bit) slack[set] = slack[set]! - extra;
      }
    }
  }
  // Only sets excluding the destination lose slack after a transfer.
  for (const [mask, group] of groups) {
    let used = 0;
    for (const i of order) {
      if (!(mask & (1 << i)) || !wanted[i]) continue;
      let amount = Math.min(group.length - used, wanted[i]!);
      const others = component ^ (1 << i);
      for (let set = others; set && amount; set = (set - 1) & others) {
        if (set & mask) amount = Math.min(amount, slack[set]!);
      }
      if (!amount) continue;
      for (let set = others; set; set = (set - 1) & others) {
        if (set & mask) slack[set] = slack[set]! - amount;
      }
      wanted[i] = wanted[i]! - amount;
      for (let n = 0; n < amount; n++) book(rooms[i]!, i, group[used++]!);
      if (used === group.length) break;
    }
  }
}
