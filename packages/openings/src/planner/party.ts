export type Party = {
  id: string;
  index: number;
  size: number;
  mask: number;
  explicit: boolean;
  /** Per-seat amounts, with -1 for ineligible destinations. */
  prices: number[];
};

export type Room = { seats: number; revenue: number; ids: string[] };

export function emptyRoom(): Room {
  return { seats: 0, revenue: 0, ids: [] };
}

export function book(room: Room, i: number, party: Party) {
  room.ids.push(party.id);
  room.seats += party.size;
  room.revenue += party.prices[i]! * party.size;
}
