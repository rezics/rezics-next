import { randomUUID } from 'node:crypto';
import { Unusable } from './locations.ts';

const lifetime = 5 * 60 * 1000;

export class Handles<T> {
  private readonly entries = new Map<string, { value: T; expiresAt: number; timer: NodeJS.Timeout }>();

  constructor(
    private readonly limit: number,
    private readonly dispose?: (value: T) => void,
  ) {}

  put(value: T) {
    if (this.entries.size === this.limit) this.drop(this.entries.keys().next().value!);
    const id = randomUUID();
    const expiresAt = Date.now() + lifetime;
    const timer = setTimeout(() => this.drop(id), lifetime);
    timer.unref();
    this.entries.set(id, { value, expiresAt, timer });
    return { id, expiresAt };
  }

  get(id: string) {
    const entry = this.entries.get(id);
    if (!entry || entry.expiresAt <= Date.now()) {
      this.drop(id);
      throw new Unusable('changed');
    }
    return entry.value;
  }

  take(id: string) {
    const value = this.get(id);
    clearTimeout(this.entries.get(id)!.timer);
    this.entries.delete(id);
    return value;
  }

  private drop(id: string) {
    const entry = this.entries.get(id);
    if (!entry) return;
    clearTimeout(entry.timer);
    this.entries.delete(id);
    this.dispose?.(entry.value);
  }

  clear() {
    for (const id of this.entries.keys()) this.drop(id);
  }
}
