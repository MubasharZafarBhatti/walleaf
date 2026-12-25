import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, I18nManager, StyleSheet, View } from 'react-native';
import { motionAllowed, usePreferences } from '../features/device';
import { colors } from '../theme';

const easeOut = Easing.out(Easing.cubic);
const styles = StyleSheet.create({
  track: { width: 50, height: 28, borderRadius: 14, padding: 4, justifyContent: 'center' },
  thumb: { width: 20, height: 20, borderRadius: 10 },
});

// The parent row handles taps and announces the new value immediately.
export function ToggleIndicator({ checked, disabled }: { checked: boolean; disabled: boolean }) {
  const saver = !motionAllowed(usePreferences());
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
      duration: 260,
      easing: easeOut,
      useNativeDriver: true,
      isInteraction: false,
    });
    animation.start();
    return () => animation.stop();
  }, [checked, progress, saver]);

  const translateX = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, I18nManager.isRTL ? -22 : 22],
  });
  return (
    <View pointerEvents="none" style={[styles.track, { backgroundColor: colors.border, opacity: disabled ? 0.55 : 1 }]}>
      <Animated.View style={[StyleSheet.absoluteFill, { borderRadius: 14, backgroundColor: colors.primary, opacity: progress }]} />
      <Animated.View style={[styles.thumb, { backgroundColor: colors.muted, transform: [{ translateX }] }]}>
        <Animated.View style={[styles.thumb, { backgroundColor: colors.surface, opacity: progress }]} />
      </Animated.View>
    </View>
  );
}
