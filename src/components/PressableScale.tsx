import { useMotion, feedback } from '../features/device';
import { useEffect, useState, type ReactNode } from 'react';
import { Easing, Animated, Pressable, StyleSheet, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';

/**
 * Pressable with a short Material-style press-in shrink and an eased release:
 * a visual cue that the tap registered. Runs on the native driver, so it stays
 * smooth on low-end phones and costs no JS work per frame.
 *
 * Android draws `android_ripple` on the pressable's full rectangle, even with a
 * border radius; only a rounded parent with overflow hidden keeps it inside the
 * corners. So when a ripple is set, the animated container takes the
 * pressable's corner radius and clips (its own elevation shadow is unaffected).
 */
export function PressableScale({
  children,
  containerStyle,
  scaleTo = 0.97,
  onPressIn,
  onPressOut,
  ...props
}: PressableProps & { children?: ReactNode; containerStyle?: StyleProp<ViewStyle>; scaleTo?: number }) {
  const [scale] = useState(() => new Animated.Value(1));
  const enabled = useMotion();
  useEffect(() => { if (!enabled) scale.setValue(1); }, [enabled, scale]);
  const animate = (toValue: number) => {
    if (!enabled) { scale.setValue(1); return; }
    Animated.timing(scale, { toValue, useNativeDriver: true, duration: toValue === 1 ? 155 : 85, easing: Easing.out(Easing.cubic), isInteraction:false }).start();
  };
  return (
    <Animated.View style={[containerStyle, rippleClip(props), { transform: [{ scale }] }]}>
      <Pressable
        {...props}
        android_ripple={enabled ? props.android_ripple : undefined}
        onPressIn={(event) => { if (!props.disabled) { feedback(); animate(scaleTo); } onPressIn?.(event); }}
        onPressOut={(event) => { animate(1); onPressOut?.(event); }}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
}

export function rippleClip({ android_ripple, style }: Pick<PressableProps, 'android_ripple' | 'style'>): ViewStyle | null {
  if (!android_ripple || typeof style === 'function') return null;
  const flat = StyleSheet.flatten(style);
  if (typeof flat?.borderRadius !== 'number') return null;
  const clip: ViewStyle = { borderRadius: flat.borderRadius, overflow: 'hidden' };
  for (const side of ['borderTopLeftRadius','borderTopRightRadius','borderBottomLeftRadius','borderBottomRightRadius'] as const) {
    if (flat[side] !== undefined) clip[side] = flat[side];
  }
  return clip;
}
