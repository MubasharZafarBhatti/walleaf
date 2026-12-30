import { memo, useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useForeground, useThemeName } from '../features/device';
import { darkTheme } from '../theme/palettes';
import { colors, tones } from '../theme';

type Props = {
  index: number;
  cell: number;
  count: number;
  page: Animated.AnimatedInterpolation<number> | Animated.Value;
  lift: Animated.Value;
  motion: boolean;
};

// One native sweep on selection. Stop submitting frames while the user reads.
const cycle = Array.from({ length: 33 }, (_, i) => i / 32);
function useLightPhase(enabled: boolean, index: number) {
  const [phase] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!enabled) return;
    const light = Animated.timing(phase, {
      toValue: 1,
      duration: 1550,
      easing: Easing.inOut(Easing.quad),
      useNativeDriver: true,
      isInteraction: false,
    });
    light.start();
    return () => {
      light.stop();
      phase.setValue(0);
    };
  }, [enabled, phase, index]);
  return phase;
}

export const GlassLens = memo(function GlassLens({
  index,
  cell,
  count,
  page,
  lift,
  motion,
}: Props) {
  const dark = darkTheme(useThemeName());
  const focused = useIsFocused();
  const foreground = useForeground();
  const phase = useLightPhase(motion && focused && foreground, index);
  const wave = (amplitude: number, angle = 0) =>
    phase.interpolate({
      inputRange: cycle,
      outputRange: cycle.map(
        (t) => amplitude * Math.sin(2 * Math.PI * t + angle),
      ),
    });
  const press = (from: number, to: number) =>
    lift.interpolate({
      inputRange: [0, 1],
      outputRange: [from, to],
    });
  const stops = Array.from({ length: count * 2 - 1 }, (_, i) => i / 2);
  const stretch = page.interpolate({
    inputRange: stops,
    outputRange: stops.map((stop) => (Number.isInteger(stop) ? 1 : 1.035)),
    extrapolate: 'clamp',
  });
  const tilt = page.interpolate({
    inputRange: [0, count - 1],
    outputRange: [cell * 0.15, -cell * 0.15],
    extrapolate: 'clamp',
  });
  const reflection = Animated.add(tilt, wave(cell * 0.275));
  const refraction = Animated.subtract(wave(-cell * 0.24, 0.55), tilt);

  return (
    <Animated.View
      testID="tab-lens"
      pointerEvents="none"
      style={{
        position: 'absolute',
        top: 2,
        left: 0,
        bottom: 2,
        width: cell,
        transform: [
          { translateX: Animated.multiply(page, cell) },
          { scaleX: motion ? Animated.multiply(stretch, press(1, 1.045)) : 1 },
          { scaleY: motion ? press(1, 1.065) : 1 },
        ],
      }}
    >
      <View
        style={{
          ...StyleSheet.absoluteFill,
          borderRadius: 22,
          backgroundColor: tones.primaryContainer,
          overflow: 'hidden',
        }}
      >
        <Animated.View
          testID="glass-reflection"
          style={{
            ...StyleSheet.absoluteFill,
            // Keep the edge of the gradient outside the clip even while pressed.
            top: -7,
            opacity: Animated.add(
              press(dark ? 0.36 : 0.63, dark ? 0.52 : 0.85),
              wave(0.085, 1.2),
            ),
            transform: [
              { translateX: reflection },
              {
                translateY: Animated.add(press(-1, 2), wave(1.7, Math.PI / 2)),
              },
            ],
          }}
        >
          <Svg width="100%" height="100%">
            <Defs>
              <RadialGradient id="light" cx="50%" cy="16%" rx="48%" ry="36%">
                <Stop offset="0" stopColor="#fff" />
                <Stop offset="0.36" stopColor="#fff" stopOpacity={0.42} />
                <Stop offset="1" stopColor="#fff" stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Rect width="100%" height="100%" fill="url(#light)" />
          </Svg>
        </Animated.View>
        <Animated.View
          testID="glass-refraction"
          style={{
            ...StyleSheet.absoluteFill,
            opacity: press(dark ? 0.48 : 0.32, dark ? 0.68 : 0.48),
            transform: [{ translateX: refraction }],
          }}
        >
          <Svg width="100%" height="100%">
            <Defs>
              <RadialGradient id="bounce" cx="50%" cy="100%" rx="40%" ry="18%">
                <Stop offset="0" stopColor={colors.primary} />
                <Stop offset="1" stopColor={colors.primary} stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Rect width="100%" height="100%" fill="url(#bounce)" />
          </Svg>
        </Animated.View>
        <View
          style={{
            ...StyleSheet.absoluteFill,
            borderRadius: 22,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: colors.primary + '40',
          }}
        />
      </View>
    </Animated.View>
  );
});
