import { act, createElement, useState } from 'react';
import { Animated, Modal } from 'react-native';
import { create, type ReactTestRenderer } from 'react-test-renderer';
import { Popup, usePopup } from '../components/Popup';
import * as device from '../features/device';

function Example({ finish }: { finish: () => void }) {
  const [open, toggle] = useState(true);
  const { ref, dismiss } = usePopup();
  return open ? createElement(Popup, {
    ref,
    onRequestClose: () => dismiss(() => { toggle(false); finish(); }),
  }) : null;
}

test.each([true, false])('dismiss is one-shot with motion enabled = %s', async (enabled) => {
  const finish = jest.fn();
  const motion = jest.spyOn(device, 'useMotion').mockReturnValue(enabled);
  let complete: (() => void) | undefined;
  const run = jest.spyOn(Animated, 'timing').mockImplementation((_value, config) => ({
    start(done) {
      if (config.toValue === 0) complete = () => done?.({ finished: true });
    },
    stop: jest.fn(),
    reset: jest.fn(),
  }));
  let view!: ReactTestRenderer;
  try {
    await act(async () => { view = create(createElement(Example, { finish })); });
    await act(async () => view.root.findByType(Modal).props.onShow());
    const close = view.root.findByType(Modal).props.onRequestClose;
    await act(async () => { close(); close(); });
    if (enabled) {
      expect(view.root.findAllByType(Modal)).toHaveLength(1);
      expect(finish).not.toHaveBeenCalled();
      expect(complete).toBeDefined();
      await act(async () => complete?.());
    } else {
      expect(run).not.toHaveBeenCalled();
    }
    expect(view.root.findAllByType(Modal)).toHaveLength(0);
    expect(finish).toHaveBeenCalledTimes(1);
  } finally {
    await act(async () => view?.unmount());
    motion.mockRestore();
    run.mockRestore();
  }
});
