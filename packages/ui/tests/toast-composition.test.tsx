import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { Toast } from '@base-ui/react/toast';
import { Toaster } from '../src/components/toaster';

const { createToastManager, useToastManager } = Toast;

test('one root supplies the default or explicit manager to descendant regions; distinct managers stay isolated', () => {
  const first = createToastManager();
  const second = createToastManager();
  for (const manager of [undefined, first]) {
    const observed: ReturnType<typeof useToastManager>[] = [];
    function Observe() {
      observed.push(useToastManager());
      return null;
    }
    renderToStaticMarkup(
      <Toaster toastManager={manager}>
        <Observe />
        <section>
          <Observe />
          <div>
            <Observe />
          </div>
        </section>
        <Toaster toastManager={second}>
          <Observe />
        </Toaster>
      </Toaster>,
    );
    expect(observed).toHaveLength(4);
    expect(observed[1]!.add).toBe(observed[0]!.add);
    expect(observed[1]!.toasts).toBe(observed[0]!.toasts);
    expect(observed[2]!.add).toBe(observed[0]!.add);
    expect(observed[2]!.toasts).toBe(observed[0]!.toasts);
    expect(observed[3]!.add).not.toBe(observed[0]!.add);
  }
});
