import { act, createElement } from 'react';
import { create, type ReactTestRenderer } from 'react-test-renderer';
import { Animated, Modal, StyleSheet, TextInput } from 'react-native';
import { InlineSearch } from '../components/InlineSearch';

jest.mock('@expo/vector-icons', () => ({ Ionicons: 'Ionicons' }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 26, bottom: 10 }),
}));

test('search expands from the right and reverses during entry without losing the underlying screen', async () => {
  const close = jest.fn();
  const runs = jest
    .spyOn(Animated, 'timing')
    .mockImplementation((value, config) => ({
      start(done) {
        (value as Animated.Value).setValue(config.toValue === 1 ? 0.5 : 0);
        if (config.toValue === 0) done?.({ finished: true });
      },
      reset: jest.fn(),
      stop: jest.fn(),
    }));
  let view!: ReactTestRenderer;
  try {
    await act(async () => {
      const searchProps = { label: 'Search Walleaf', onClose: close, children: () => null };
      view = create(createElement(InlineSearch, searchProps));
    });
    const host = view.root.findAll(
      (node) =>
        node.props.accessibilityLabel === 'Search Walleaf' &&
        !!node.instance?.measure,
    )[0];
    // Native measure is a no-op in the React Native Jest preset.
    jest
      .mocked(host.instance.measure)
      .mockImplementationOnce((callback: (...v: number[]) => void) =>
        callback(0, 0, 48, 48, 296, 58),
      );
    const press = (label: string) =>
      view.root
        .findAllByProps({ accessibilityLabel: label })
        .find((node) => node.props.onPress)!
        .props.onPress({ nativeEvent: { pageY: 92, locationY: 20 } });
    await act(async () => press('Search Walleaf'));
    await act(async () => view.root.findByType(Modal).props.onShow());
    expect(StyleSheet.flatten(host.props.style).opacity).toBeUndefined();
    expect(
      view.root.findByType(Modal).findAllByProps({ name: 'search-outline' }),
    ).toHaveLength(0);
    // Native focus is deferred until the overlay's first animation frame.
    expect(view.root.findByType(TextInput).props.autoFocus).toBe(false);
    const header = view.root.findAll(
      (n) => n.props.onLayout && n.props.style?.height === 48,
    )[0];
    await act(async () =>
      header.props.onLayout({ nativeEvent: { layout: { width: 328 } } }),
    );
    const pill = view.root
      .findAllByType(Animated.View)
      .find((n) => n.props.testID === 'search-capsule')!;
    const halfway = StyleSheet.flatten(
      pill.props.style,
    ).transform[0].translateX.__getValue();
    expect(halfway).toBeGreaterThan(0);
    expect(halfway).toBeLessThan(280);
    await act(async () => press('Close search'));
    expect(close).toHaveBeenCalledTimes(1);
    expect(view.root.findAllByType(Modal)).toHaveLength(0);
    expect(
      runs.mock.calls.some(([, c]) => c.toValue === 0 && c.useNativeDriver),
    ).toBe(true);
  } finally {
    await act(async () => view.unmount());
    runs.mockRestore();
  }
}, 30000);
