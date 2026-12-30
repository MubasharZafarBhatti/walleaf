import { Reveal } from '../components/Motion';
import { act, createElement } from 'react';
import { Animated } from 'react-native';
import { create, type ReactTestRenderer } from 'react-test-renderer';
import { ToggleIndicator } from '../components/ToggleIndicator';
import * as device from '../features/device';

test('switches ease out in both directions, reverse immediately and skip motion in Battery Saver', async () => {
  const start = jest.fn(),
    stop = jest.fn();
  const timing = jest
    .spyOn(Animated, 'timing')
    .mockReturnValue({ start, stop, reset: jest.fn() });
  const prefs = jest
    .spyOn(device, 'usePreferences')
    .mockReturnValue({ ...device.preferences(), saver: false });
  const toggle = (checked: boolean) =>
    createElement(ToggleIndicator, { checked, disabled: false });
  let view: ReactTestRenderer | undefined;
  try {
    await act(async () => {
      view = create(toggle(false));
    });
    expect(timing).not.toHaveBeenCalled();
    await act(async () => view!.update(toggle(true)));
    await act(async () => view!.update(toggle(false)));
    expect(timing.mock.calls.map(([, opts]) => opts.toValue)).toEqual([1, 0]);
    for (const [, opts] of timing.mock.calls) {
      expect(opts.useNativeDriver).toBe(true);
      expect(opts.easing!(0.5)).toBeGreaterThan(0.5);
      expect(opts.easing!(1)).toBe(1);
    }
    expect(stop).toHaveBeenCalledTimes(1);
    prefs.mockReturnValue({ ...device.preferences(), saver: true });
    await act(async () => view!.update(toggle(true)));
    expect(stop).toHaveBeenCalledTimes(2);
    expect(start).toHaveBeenCalledTimes(2);
  } finally {
    await act(async () => view?.unmount());
    jest.restoreAllMocks();
  }
});

test('inline panels measure their content, reverse while opening and respect reduced motion', async () => {
  const start = jest.fn(),
    stop = jest.fn();
  const timing = jest
    .spyOn(Animated, 'timing')
    .mockReturnValue({ start, stop, reset: jest.fn() });
  const motion = jest.spyOn(device, 'useMotion').mockReturnValue(true);
  const panel = (open: boolean) => {
    const props = {
      open,
      origin: 'left' as const,
      children: createElement(Animated.Text, {}, 'Panel details'),
    };
    return createElement(Reveal, props);
  };
  let tree: ReactTestRenderer | undefined;
  try {
    await act(async () => {
      tree = create(panel(false));
    });
    expect(tree!.toJSON()).toBeNull();
    await act(async () => tree!.update(panel(true)));
    const content = tree!.root
      .findAllByType(Animated.View)
      .find((v) => v.props.onLayout)!;
    await act(async () =>
      content.props.onLayout({ nativeEvent: { layout: { height: 176 } } }),
    );
    expect(timing).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ toValue: 1, useNativeDriver: false }),
    );
    await act(async () => tree!.update(panel(false)));
    expect(stop).toHaveBeenCalled();
    expect(timing.mock.calls.at(-1)![1].toValue).toBe(0);
    expect(tree!.root.findAllByType(Animated.View)[0].props.pointerEvents).toBe(
      'none',
    );
    await act(async () => tree!.update(panel(true)));
    expect(timing.mock.calls.at(-1)![1].toValue).toBe(1);
    timing.mockClear();
    motion.mockReturnValue(false);
    await act(async () => tree!.update(panel(false)));
    expect(tree!.toJSON()).toBeNull();
    expect(timing).not.toHaveBeenCalled();
  } finally {
    await act(async () => tree?.unmount());
    motion.mockRestore();
    timing.mockRestore();
  }
});

test.each([true, false])(
  'a completed close can reopen repeatedly without a fresh layout event (initially open %s)',
  async (initiallyOpen) => {
    const completions: (() => void)[] = [];
    const timing = jest.spyOn(Animated, 'timing').mockImplementation(() => ({
      start: (callback) =>
        completions.push(() => callback?.({ finished: true })),
      stop: jest.fn(),
      reset: jest.fn(),
    }));
    const motion = jest.spyOn(device, 'useMotion').mockReturnValue(true);
    const panel = (open: boolean) => {
      const props = {
        open,
        children: createElement(Animated.Text, {}, 'Spending Plan'),
      };
      return createElement(Reveal, props);
    };
    let tree: ReactTestRenderer | undefined;
    try {
      await act(async () => {
        tree = create(panel(initiallyOpen));
      });
      const layout = () =>
        tree!.root.findAllByType(Animated.View).find((v) => v.props.onLayout)!;
      if (initiallyOpen)
        await act(async () =>
          layout().props.onLayout({ nativeEvent: { layout: { height: 170 } } }),
        );
      for (const open of [
        !initiallyOpen,
        initiallyOpen,
        !initiallyOpen,
        initiallyOpen,
      ]) {
        await act(async () => tree!.update(panel(open)));
        expect(completions).toHaveLength(1);
        await act(async () => {
          completions.shift()!();
        });
        if (open) {
          expect(
            tree!.root.findAllByType(Animated.View)[0].props.style.height,
          ).toBe('auto');
          expect(JSON.stringify(tree!.toJSON())).toContain('Spending Plan');
        } else expect(tree!.toJSON()).toBeNull();
      }
    } finally {
      await act(async () => tree?.unmount());
      motion.mockRestore();
      timing.mockRestore();
    }
  },
);
