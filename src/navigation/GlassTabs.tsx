import {
  memo,
  useMemo,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  View,
  type GestureResponderEvent,
} from 'react-native';
import type { MaterialTopTabBarProps } from '@react-navigation/material-top-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AdaptiveText as Text } from '../components/AdaptiveText';
import {
  useMotion,
  useNavigationStyle,
  useThemeName,
} from '../features/device';
import { colors, tones } from '../theme';
import { darkTheme } from '../theme/palettes';
import { GlassLens } from './GlassLens';

const icons = {
  Home: 'home',
  Transactions: 'receipt',
  Plan: 'calendar',
  People: 'people',
  More: 'menu',
} as const;
type Touch = {
  left: number;
  top: number;
  start: number;
  page: number;
  dragging: boolean;
};
type Props = MaterialTopTabBarProps & { swiping: boolean };

function useTabGesture(
  { state, navigation, position, swiping }: Props,
  width: number,
  railHeight: number,
) {
  const motion = useMotion();
  const count = state.routes.length;
  const cell = width / count;
  const [cursor] = useState(() => new Animated.Value(state.index));
  const [lift] = useState(() => new Animated.Value(0));
  // Keep the pager, icon scales and glass lens attached to the same native nodes.
  const [follow] = useState(
    () => new Animated.Value(swiping && motion ? 1 : 0),
  );
  const page = useMemo(
    () =>
      Animated.add(
        cursor,
        Animated.multiply(follow, Animated.subtract(position, cursor)),
      ),
    [cursor, follow, position],
  );
  useLayoutEffect(() => {
    follow.setValue(swiping && motion ? 1 : 0);
  }, [follow, swiping, motion]);
  const finger = useRef<Touch | null>(null);
  const destination = useRef(state.index);

  // A long jump can skip pages in Android's pager. Drive the indicator and
  // icon from one continuous coordinate, using the pager only for page swipes.
  const settle = useCallback(
    (index: number, from = destination.current) => {
      destination.current = index;
      if (!motion || swiping) {
        cursor.setValue(index);
        return;
      }
      Animated.timing(cursor, {
        toValue: index,
        duration: Math.round(165 + 55 * Math.abs(index - from)),
        isInteraction: false,
        easing: Easing.inOut(Easing.sin),
        useNativeDriver: true,
      }).start();
    },
    [cursor, motion, swiping],
  );

  useLayoutEffect(() => {
    if (finger.current) return;
    if (!motion || swiping) {
      destination.current = state.index;
      cursor.setValue(state.index);
    } else if (destination.current !== state.index) {
      settle(state.index);
    }
  }, [cursor, motion, settle, state.index, swiping]);

  const select = (index: number, from?: number) => {
    const route = state.routes[index];
    const event = navigation.emit({
      type: 'tabPress',
      target: route.key,
      canPreventDefault: true,
    });
    settle(event.defaultPrevented ? state.index : index, from);
    if (index !== state.index && !event.defaultPrevented) {
      navigation.navigate(route.name, route.params);
    }
  };

  const light = (down: boolean) => {
    const toValue = down ? 1 : 0;
    if (!motion) lift.setValue(toValue);
    else
      Animated.timing(lift, {
        toValue,
        duration: down ? 95 : 150,
        isInteraction: false,
        useNativeDriver: true,
      }).start();
  };

  const cancel = () => {
    const touch = finger.current;
    if (!touch) return;
    finger.current = null;
    light(false);
    settle(state.index, touch.page);
  };

  const handlers = {
    onStartShouldSetResponder: () => width > 0,
    onResponderTerminationRequest: () => false,
    onResponderGrant: (e: GestureResponderEvent) => {
      // Anchor the surface once. Android can report locationX relative
      // to a different view if the finger drifts beyond the rail.
      const { locationX, locationY, pageX, pageY } = e.nativeEvent;
      finger.current = {
        left: pageX - locationX,
        top: pageY - locationY,
        start: locationX,
        page: state.index,
        dragging: false,
      };
      light(true);
      return true;
    },
    onResponderStart: (e: GestureResponderEvent) => {
      if (e.nativeEvent.touches.length > 1) cancel();
    },
    onResponderMove: (e: GestureResponderEvent) => {
      const touch = finger.current;
      if (!touch) return;
      const x = e.nativeEvent.pageX - touch.left;
      if (!touch.dragging && Math.abs(x - touch.start) < 3) return;
      touch.dragging = true;
      touch.page = Math.max(0, Math.min(count - 1, x / cell - 0.5));
      cursor.setValue(touch.page);
    },
    onResponderRelease: (e: GestureResponderEvent) => {
      const touch = finger.current;
      if (!touch) return;
      const { pageX, pageY } = e.nativeEvent.changedTouches[0] ?? e.nativeEvent;
      const x = pageX - touch.left;
      const y = pageY - touch.top;
      // Allow a little vertical drift on the narrow rail.
      if (!(x >= 0 && x < width && y >= -20 && y <= railHeight + 20))
        return cancel();
      finger.current = null;
      light(false);
      select(Math.min(count - 1, Math.floor(x / cell)), touch.page);
    },
    onResponderTerminate: cancel,
  };
  return {
    handlers,
    select,
    cell,
    lift,
    motion,
    page,
  };
}

// An index change only updates the old and new selection. The other
// icons keep following the same native interpolation without re-rendering.
const TabContent = memo(function TabContent({
  name,
  selected,
  scale,
  activeInk,
  muted,
}: {
  name: string;
  selected: boolean;
  scale: Animated.AnimatedInterpolation<number>;
  activeInk: string;
  muted: string;
}) {
  const title = name === 'Transactions' ? 'Activity' : name;
  const glyph = icons[name as keyof typeof icons];
  return (
    <>
      <Animated.View
        testID={'tab-icon-' + name}
        style={{
          transform: [{ scale: scale }],
        }}
      >
        <Ionicons
          name={
            selected
              ? glyph
              : ((glyph + '-outline') as keyof typeof Ionicons.glyphMap)
          }
          color={selected ? activeInk : muted}
          size={20}
          allowFontScaling={false}
        />
      </Animated.View>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.8}
        maxFontSizeMultiplier={1.15}
        style={{
          color: selected ? activeInk : muted,
          fontSize: 11,
          fontWeight: '500',
        }}
      >
        {title}
      </Text>
    </>
  );
});

export function GlassTabs(props: Props) {
  const { state, navigation } = props;
  const insets = useSafeAreaInsets();
  const [width, measure] = useState(0);
  const navigationStyle = useNavigationStyle();
  const theme = useThemeName();
  const glass = navigationStyle === 'glass';
  const dark = darkTheme(theme);
  const railHeight = glass ? 48 : 56;
  const activeInk = glass && !dark ? tones.onPrimaryContainer : colors.primary;
  const { handlers, select, cell, lift, motion, page } = useTabGesture(
    props,
    width,
    railHeight,
  );
  const travel = useMemo(() => Animated.multiply(page, cell), [page, cell]);
  const stretch = useMemo(
    () => lift.interpolate({ inputRange: [0, 1], outputRange: [1, 1.2] }),
    [lift],
  );
  // Preserve the animated nodes when React Navigation updates its active
  // route mid-flight. Keep labels stationary while icons follow the indicator.
  const iconFrames = useMemo(
    () =>
      Array.from({ length: state.routes.length }, (_, i) => {
        const influence = (outside: number, inside: number) =>
          page.interpolate({
            inputRange: [i - 0.91, i - 0.19, i + 0.19, i + 0.91],
            outputRange: [outside, inside, inside, outside],
            extrapolate: 'clamp',
          });
        return {
          scale: influence(1, 1.2),
        };
      }),
    [page, state.routes.length],
  );
  return (
    <View
      style={{
        backgroundColor: colors.background,
        paddingHorizontal: glass ? 12 : 8,
        paddingTop: glass ? 3 : 0,
        paddingBottom: insets.bottom + (glass ? 5 : 4),
      }}
    >
      <View
        style={
          glass
            ? {
                backgroundColor: colors.surface,
                borderRadius: 27,
                borderWidth: 1,
                borderColor: colors.border,
                borderTopColor: dark ? '#ffffff40' : '#ffffff',
                padding: 2,
                elevation: 5,
                shadowColor: dark ? '#000000' : colors.primary,
              }
            : {
                borderTopColor: colors.border,
                borderTopWidth: StyleSheet.hairlineWidth,
              }
        }
      >
        <View
          accessibilityRole="tablist"
          style={{ flexDirection: 'row', height: railHeight }}
        >
          {width > 0 && glass && (
            <GlassLens
              index={state.index}
              {...{ cell, page, lift, motion }}
              count={state.routes.length}
            />
          )}
          {width > 0 && !glass && (
            <Animated.View
              testID="tab-indicator"
              pointerEvents="none"
              style={{
                position: 'absolute',
                width: cell,
                alignItems: 'center',
                transform: [{ translateX: travel }],
              }}
            >
              <Animated.View
                style={{
                  width: 24,
                  height: 3,
                  borderRadius: 2,
                  backgroundColor: colors.primary,
                  transform: [
                    {
                      scaleX: motion ? stretch : 1,
                    },
                  ],
                }}
              />
            </Animated.View>
          )}
          {state.routes.map((r, i) => {
            const title = r.name === 'Transactions' ? 'Activity' : r.name;
            const frame = iconFrames[i];
            return (
              <Pressable
                key={r.key}
                accessibilityRole="tab"
                accessibilityLabel={title}
                accessibilityState={{ selected: i === state.index }}
                onPress={() => select(i)}
                onLongPress={() =>
                  navigation.emit({ type: 'tabLongPress', target: r.key })
                }
                style={{
                  flex: 1,
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 2,
                }}
              >
                <TabContent
                  name={r.name}
                  selected={i === state.index}
                  scale={frame.scale}
                  activeInk={activeInk}
                  muted={colors.muted}
                />
              </Pressable>
            );
          })}
          {/* One native hit target from touch-down through release. The tabs
              underneath remain directly actionable for assistive technology. */}
          <View
            testID="tab-touch-surface"
            accessible={false}
            importantForAccessibility="no"
            pointerEvents="box-only"
            collapsable={false}
            style={StyleSheet.absoluteFill}
            onLayout={(e) => measure(e.nativeEvent.layout.width)}
            {...handlers}
          />
        </View>
      </View>
    </View>
  );
}
