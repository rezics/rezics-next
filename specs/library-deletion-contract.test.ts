import { expectTypeOf, test } from 'bun:test';
import type { LibraryDeletionDriver } from './library-deletion-driver.ts';

test('terminal account deletion has only deletedAt and no account restore port', () => {
  type DeleteResult = Awaited<ReturnType<LibraryDeletionDriver['accountDelete']>>;
  type RestorePort = Extract<keyof LibraryDeletionDriver, 'restoreAccount' | 'accountRestore' | 'accountGeneration'>;
  expectTypeOf<DeleteResult>().toEqualTypeOf<{ deletedAt: string }>();
  expectTypeOf<RestorePort>().toEqualTypeOf<never>();
});
