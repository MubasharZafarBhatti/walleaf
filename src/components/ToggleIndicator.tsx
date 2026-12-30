import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, I18nManager, StyleSheet, View } from 'react-native';
import { useMotion, useThemeName } from '../features/device';
import { colors } from '../theme';

const easeOut = Easing.out(Easing.cubic);
const styles = StyleSheet.create({
  track: {
    width: 50,
    height: 28,
    borderRadius: 14,
    padding: 4,
    justifyContent: 'center',
  },
  thumb: { width: 20, height: 20, borderRadius: 10 },
});

// The parent row handles taps and announces the new value immediately.
export function ToggleIndicator({
  checked,
  disabled,
}: {
  checked: boolean;
  disabled: boolean;
}) {
  useThemeName();
  const saver = !useMotion();
  const [progress] = useState(() => new Animated.Value(checked ? 1 : 0));
  const previous = useRef(checked);
  useEffect(() => {
    const changed = previous.current !== checked;
    previous.current = checked;
    const toValue = checked ? 1 : 0;
    if (saver || !changed) {
      progress.setValue(toValue);
      return;
    }
    const animation = Animated.timing(progress, {
      toValue,
      duration: 235,
      easing: easeOut,
      useNativeDriver: true,
      isInteraction: false,
    });
    animation.start();
    return () => animation.stop();
  }, [checked, progress, saver]);

  const translateX = progress.interpolate({
    inputRange: [0, 0.08, 0.5, 0.92, 1],
    outputRange: [0, -1.3, 11, 23.3, 22].map((x) =>
      I18nManager.isRTL ? -x : x,
    ),
  });
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={[
        styles.track,
        { backgroundColor: colors.border, opacity: disabled ? 0.55 : 1 },
      ]}
    >
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          {
            borderRadius: 14,
            backgroundColor: colors.primary,
            opacity: progress,
          },
        ]}
      />
      <Animated.View
        style={[
          styles.thumb,
          {
            backgroundColor: colors.muted,
            transform: [
              { translateX },
              {
                scaleX: progress.interpolate({
                  inputRange: [0, 0.09, 0.5, 0.91, 1],
                  outputRange: [1, 0.91, 1.26, 0.91, 1],
                }),
              },
              {
                scaleY: progress.interpolate({
                  inputRange: [0, 0.09, 0.5, 0.91, 1],
                  outputRange: [1, 1.06, 0.86, 1.06, 1],
                }),
              },
            ],
          },
        ]}
      >
        <Animated.View
          style={[
            styles.thumb,
            { backgroundColor: colors.surface, opacity: progress },
          ]}
        />
      </Animated.View>
    </View>
  );
}
