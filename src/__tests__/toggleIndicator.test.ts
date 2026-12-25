import { act, createElement } from 'react';
import { Animated } from 'react-native';
import { create, type ReactTestRenderer } from 'react-test-renderer';
import { ToggleIndicator } from '../components/ToggleIndicator';
import * as device from '../features/device';

test('switches ease out in both directions, reverse immediately and skip motion in Battery Saver', async () => {
  const start = jest.fn(), stop = jest.fn();
  const timing = jest.spyOn(Animated, 'timing').mockReturnValue({ start, stop, reset: jest.fn() });
  const prefs = jest.spyOn(device, 'usePreferences').mockReturnValue({ ...device.preferences(), saver: false });
  const toggle = (checked: boolean) => createElement(ToggleIndicator, {checked, disabled:false});
  let view: ReactTestRenderer | undefined;
  try {
    await act(async () => { view = create(toggle(false)); });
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
    prefs.mockReturnValue({ ...device.preferences(), saver:true });
    await act(async () => view!.update(toggle(true)));
    expect(stop).toHaveBeenCalledTimes(2);
    expect(start).toHaveBeenCalledTimes(2);
  } finally {
    await act(async () => view?.unmount());
    jest.restoreAllMocks();
  }
});
