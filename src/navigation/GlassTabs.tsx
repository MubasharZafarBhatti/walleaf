import { useMemo, useCallback, useLayoutEffect, useRef, useState } from 'react';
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
import { useMotion, useThemeName } from '../features/device';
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
const railHeight = 48;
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
) {
  const motion = useMotion();
  const count = state.routes.length;
  const cell = width / count;
  const [cursor] = useState(() => new Animated.Value(state.index));
  const [lift] = useState(() => new Animated.Value(0));
  const finger = useRef<Touch | null>(null);
  const destination = useRef(state.index);

  // A long jump can skip pages in Android's pager. Drive every lens and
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
        duration: Math.round(145 + 78 * Math.abs(index - from)),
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
        duration: down ? 110 : 190,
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
    page: swiping && motion ? position : cursor,
  };
}

export function GlassTabs(props: Props) {
  const { state, navigation } = props;
  const insets = useSafeAreaInsets();
  const [width, measure] = useState(0);
  const dark = darkTheme(useThemeName());
  const { handlers, select, cell, lift, motion, page } = useTabGesture(
    props,
    width,
  );
  // Preserve the animated nodes when React Navigation updates its active
  // route mid-flight. Bend icons slightly at the moving edge of the lens.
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
          bend: page.interpolate({
            inputRange: [
              i - 0.92,
              i - 0.48,
              i - 0.19,
              i + 0.19,
              i + 0.48,
              i + 0.92,
            ],
            outputRange: [0, -1.6, 0, 0, 1.6, 0],
            extrapolate: 'clamp',
          }),
          outline: influence(1, 0),
          filled: influence(0, 1),
        };
      }),
    [page, state.routes.length],
  );
  return (
    <View
      style={{
        backgroundColor: colors.background,
        paddingHorizontal: 12,
        paddingTop: 3,
        paddingBottom: insets.bottom + 5,
      }}
    >
      <View
        style={{
          backgroundColor: colors.surface,
          borderRadius: 27,
          borderWidth: 1,
          borderColor: colors.border,
          borderTopColor: dark ? '#ffffff40' : '#ffffff',
          padding: 2,
          elevation: 5,
          shadowColor: dark ? '#000000' : colors.primary,
        }}
      >
        <View
          accessibilityRole="tablist"
          style={{ flexDirection: 'row', height: railHeight }}
        >
          {width > 0 && (
            <GlassLens
              {...{ cell, page, lift, motion }}
              count={state.routes.length}
            />
          )}
          {state.routes.map((r, i) => {
            const title = r.name === 'Transactions' ? 'Activity' : r.name;
            const glyph = icons[r.name as keyof typeof icons];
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
                <Animated.View
                  testID={'tab-icon-' + r.name}
                  style={{
                    transform: [
                      { scale: frame.scale },
                      { translateX: motion ? frame.bend : 0 },
                    ],
                  }}
                >
                  <Animated.View style={{ opacity: frame.outline }}>
                    <Ionicons
                      name={
                        (glyph + '-outline') as keyof typeof Ionicons.glyphMap
                      }
                      color={colors.muted}
                      size={18}
                      allowFontScaling={false}
                    />
                  </Animated.View>
                  <Animated.View
                    style={{
                      ...StyleSheet.absoluteFill,
                      opacity: frame.filled,
                    }}
                  >
                    <Ionicons
                      name={glyph}
                      color={dark ? colors.primary : tones.onPrimaryContainer}
                      size={18}
                      allowFontScaling={false}
                    />
                  </Animated.View>
                </Animated.View>
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                  maxFontSizeMultiplier={1.15}
                  style={{
                    color:
                      i === state.index
                        ? tones.onPrimaryContainer
                        : colors.muted,
                    fontSize: 10.5,
                    fontWeight: '600',
                  }}
                >
                  {title}
                </Text>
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
