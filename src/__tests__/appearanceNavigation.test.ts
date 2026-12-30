import { act, createElement } from 'react';
import { create, type ReactTestRenderer } from 'react-test-renderer';
import { Animated, StyleSheet } from 'react-native';
import type { MaterialTopTabBarProps } from '@react-navigation/material-top-tabs';
import { GlassTabs } from '../navigation/GlassTabs';
import { MoreScreen, OptionsScreen } from '../navigation/SettingsScreens';
import { ListRow } from '../components/common';
import { chooseTheme, preferences, device, saveOption } from '../features/device';
import { palettes } from '../theme/palettes';
import { applyPalette, colors, tones } from '../theme';

jest.mock('../features/device', () => {
  const { NativeModules } = jest.requireActual('react-native');
  NativeModules.WalleafDevice = {
    options: '{}',
    save: jest.fn().mockResolvedValue(undefined),
  };
  return jest.requireActual('../features/device');
});
jest.mock('@expo/vector-icons', () => ({ Ionicons: 'Ionicons' }));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
  useSafeAreaInsets: () => ({ bottom: 12 }),
}));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ goBack: jest.fn() }),
}));
jest.mock('../hooks/useAppData', () => ({ useAppData: () => ({}) }));
jest.mock('../components/dialogs/AppDialogProvider', () => ({
  useAppDialog: () => ({}),
}));
jest.mock('expo-sqlite', () => ({ openDatabaseAsync: jest.fn() }));

test('Rapid changes repaint immediately, save in order and keep the last choice',async()=>{
  const save=jest.mocked(device!.save);
  save.mockClear();
  const pending=['Ocean','Sand','Sage'].map(name=>chooseTheme(name,0,0,applyPalette));
  expect(preferences().theme).toBe('Sage');
  await Promise.all(pending);
  expect(save.mock.calls.map(call=>call[1])).toEqual(['Ocean','Sand','Sage']);
});

test('the six palettes keep text legible on cards, buttons and selected controls', () => {
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  expect(Object.keys(palettes)).toEqual(['Sage', 'Ocean', 'Sand', 'Pine', 'Midnight', 'Amethyst']);
  try {
    for (const name of Object.keys(palettes)) {
      applyPalette(name);
      for (const [ink, paper] of [
        [colors.text, colors.surface], [colors.muted, colors.background],
        [colors.primary, colors.surface], [colors.primary, colors.background],
        [tones.onPrimaryContainer, tones.primaryContainer],
      ]) {
        const a = luminance(ink), b = luminance(paper);
        expect((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toBeGreaterThanOrEqual(4.5);
      }
    }
  } finally {
    applyPalette('Sage');
  }
});

test('More and Appearance repaint in place while the theme picker stays open', async () => {
  let more!: ReactTestRenderer, options!: ReactTestRenderer;
  await act(async () => {
    more = create(createElement(MoreScreen, { navigation: {} }));
    options = create(
      createElement(OptionsScreen, {
        route: { params: { page: 'Appearance' } },
      }),
    );
  });
  const screen = (view: ReactTestRenderer) =>
    view.root.findByType('SafeAreaView' as never);
  const original = screen(more);
  const originalForm = screen(options);
  await act(async () =>
    options.root
      .findAllByType(ListRow)
      .find((r) => r.props.title === 'Theme')!
      .props.onPress(),
  );
  for (const name of [
    'Midnight',
    'Sand',
    'Pine',
    'Amethyst',
    'Ocean',
    'Sage',
  ] as const) {
    const button = options.root
      .findAllByProps({ accessibilityLabel: name })
      .find((n) => typeof n.props.onPress === 'function')!;
    await act(async () => button.props.onPress());
    expect(screen(more)).toBe(original);
    expect(screen(options)).toBe(originalForm);
    for (const item of [original, originalForm])
      expect(StyleSheet.flatten(item.props.style).backgroundColor).toBe(
        palettes[name][0],
      );
    expect(
      options.root
        .findAllByType(ListRow)
        .find((r) => r.props.title === 'Theme')!.props.subtitle,
    ).toBe(name);
  }
  await act(async () => {
    more.unmount();
    options.unmount();
  });
});

// Jest has no Android compositor. Drive timing to its final frame for
// release/cancel, then sample the real interpolation graph in the tap test.
function mockTabTiming() {
  jest.spyOn(Animated, 'loop').mockImplementation(() => ({
    start: jest.fn(),
    stop: jest.fn(),
    reset: jest.fn(),
  }));
  jest.spyOn(Animated, 'timing').mockImplementation((value, config) => ({
    start: () => {
      (value as Animated.Value).setValue(config.toValue as number);
    },
    stop: jest.fn(),
    reset: jest.fn(),
  }));
}
afterEach(() => {
  jest.restoreAllMocks();
});

const routes = ['Home', 'Transactions', 'Plan', 'People', 'More'].map(
  (name) => ({ name, key: name }),
);
async function renderBar() {
  mockTabTiming();
  const navigate = jest.fn(),
    emit = jest.fn(() => ({ defaultPrevented: false }));
  const position = new Animated.Value(0);
  const element = (index: number, swiping: boolean) =>
    createElement(GlassTabs, {
      state: { index, routes },
      position,
      navigation: { navigate, emit },
      swiping,
    } as unknown as MaterialTopTabBarProps & { swiping: boolean });
  let view!: ReactTestRenderer;
  await act(async () => {
    view = create(element(0, false));
  });
  const host = (testID: string) =>
    view.root.findAllByProps({ testID }).at(-1)!.props;
  const surface = () => host('tab-touch-surface');
  act(() => surface().onLayout({ nativeEvent: { layout: { width: 350 } } }));
  const scales = () =>
    routes.map(
      ({ name }) =>
        StyleSheet.flatten(host('tab-icon-' + name).style).transform[0].scale,
    );
  const x = () =>
    StyleSheet.flatten(host('tab-indicator').style).transform[0].translateX;
  const event = (locationX: number, locationY = 24) => {
    const touch = {
      locationX: locationY < 0 ? 9 : locationX,
      locationY: locationY < 0 ? 140 : locationY,
      pageX: locationX + 17,
      pageY: locationY + 730,
    };
    return {
      nativeEvent: { ...touch, changedTouches: [touch], touches: [touch] },
    };
  };
  const down = (locationX: number) =>
    act(() => {
      const e = event(locationX);
      expect(surface().pointerEvents).toBe('box-only');
      expect(surface().onStartShouldSetResponder(e)).toBe(true);
      surface().onResponderGrant(e);
      surface().onResponderStart(e);
      expect(surface().onResponderTerminationRequest()).toBe(false);
    });
  const move = (at: number) => act(() => surface().onResponderMove(event(at)));
  const up = (at: number, y?: number) =>
    act(() => surface().onResponderRelease(event(at, y)));
  return {
    view,
    element,
    position,
    emit,
    navigate,
    surface,
    host,
    down,
    move,
    up,
    scales,
    x,
  };
}

test('the tab indicator stays still at rest, with no background animation', async () => {
  const bar = await renderBar();
  try {
    expect(Animated.loop).not.toHaveBeenCalled();
    expect(bar.x()).toBe(0);
    bar.down(35);
    bar.move(175);
    expect(bar.x()).toBe(140);
    bar.up(175);
    expect(Animated.loop).not.toHaveBeenCalled();
  } finally {
    act(() => bar.view.unmount());
  }
});

test('a held tab owns the rail from touch-down and only the release opens a screen', async () => {
  const bar = await renderBar();
  try {
    bar.down(35);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 650));
    });
    expect(bar.scales()).toEqual([1.2, 1, 1, 1, 1]);
    bar.move(105);
    expect(bar.x()).toBe(70);
    expect(bar.scales()).toEqual([1, 1.2, 1, 1, 1]);
    bar.move(210);
    expect(bar.x()).toBe(175);
    expect(bar.navigate).not.toHaveBeenCalled();
    bar.up(254, -7);
    expect(bar.navigate).toHaveBeenCalledTimes(1);
    expect(bar.navigate).toHaveBeenCalledWith('People', undefined);
    expect(bar.scales()).toEqual([1, 1, 1, 1.2, 1]);
  } finally {
    act(() => bar.view.unmount());
  }
});

test('a Home to More tap animates over all five icons, including the intermediate pages', async () => {
  const bar = await renderBar();
  const timing = jest.mocked(Animated.timing);
  try {
    bar.down(318);
    expect(bar.x()).toBe(0);
    bar.up(318);
    const [cursor, config] = timing.mock.calls.find(
      ([, c]) => c.toValue === 4,
    )!;
    expect(config.useNativeDriver).toBe(true);
    expect(config.duration).toBeGreaterThan(350);
    expect(bar.x()).toBe(280);
    const frames = Math.round((config.duration! * 60) / 1000);
    const visited = new Set<number>();
    act(() => bar.view.update(bar.element(4, false)));
    for (let f = 0; f <= frames; f++) {
      const page = 4 * config.easing!(f / frames);
      act(() => {
        (cursor as Animated.Value).setValue(page);
      });
      expect(bar.x()).toBeCloseTo(page * 70);
      bar.scales().forEach((scale, i) => {
        if (scale === 1.2) visited.add(i);
        if (Math.abs(page - i) >= 1) expect(scale).toBe(1);
      });
    }
    expect([...visited]).toEqual([0, 1, 2, 3, 4]);
    expect(bar.scales()).toEqual([1, 1, 1, 1, 1.2]);
    expect(bar.navigate).toHaveBeenCalledTimes(1);
    expect(bar.navigate).toHaveBeenCalledWith('More', undefined);
  } finally {
    act(() => bar.view.unmount());
  }
});

test('cancelled, multi-touch, outside and prevented drags restore the active tab', async () => {
  const bar = await renderBar();
  for (const cancel of [
    () => bar.up(360),
    () => bar.up(180, -45),
    () => act(() => bar.surface().onResponderTerminate()),
    () =>
      act(() =>
        bar.surface().onResponderStart({ nativeEvent: { touches: [{}, {}] } }),
      ),
    () => {
      bar.emit.mockReturnValueOnce({ defaultPrevented: true });
      bar.up(175);
    },
  ]) {
    bar.down(30);
    bar.move(175);
    cancel();
    bar.up(175);
    expect(bar.x()).toBe(0);
    expect(bar.navigate).not.toHaveBeenCalled();
  }
  act(() =>
    bar.view.root
      .findAllByProps({ accessibilityLabel: 'Activity' })
      .find((n) => typeof n.props.onPress === 'function')!
      .props.onPress(),
  );
  expect(bar.navigate).toHaveBeenCalledWith('Transactions', undefined);
  act(() => bar.view.unmount());
});

test('page swipes drive the indicator and reduced motion still allows scrubbing', async () => {
  const bar = await renderBar();
  try {
    act(() => bar.view.update(bar.element(0, true)));
    act(() => bar.position.setValue(0.5));
    expect(bar.x()).toBe(35);
    act(() => bar.view.update(bar.element(1, true)));
    act(() => bar.view.update(bar.element(1, false)));
    expect(bar.x()).toBe(70);
    await act(async () => saveOption('motion', 'no'));
    bar.down(110);
    bar.move(175);
    expect(bar.x()).toBe(140);
    bar.up(315);
    expect(bar.scales()).toEqual([1, 1, 1, 1, 1.2]);
    expect(bar.navigate).toHaveBeenCalledWith('More', undefined);
  } finally {
    act(() => bar.view.unmount());
    await saveOption('motion', 'yes');
  }
});
