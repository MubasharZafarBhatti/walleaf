import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, LayoutAnimation, type ViewProps } from 'react-native';
import { motionAllowed, useMotion } from '../features/device';

// Schedule only the next user-initiated layout change, never a data write.
export function easeLayout() {
  if (motionAllowed()) LayoutAnimation.configureNext({
    duration: 180,
    create: { type: 'easeOut', property: 'opacity' },
    update: { type: 'easeInEaseOut' },
    delete: { type: 'easeIn', property: 'opacity' },
  });
}

const easeOut = Easing.out(Easing.cubic);
export function useTravel(target: number, duration = 190) {
  const enabled = useMotion();
  const [value] = useState(() => new Animated.Value(target));
  const last = useRef(target);
  useLayoutEffect(() => {
    const changed = last.current !== target;
    last.current = target;
    if (!enabled || !changed) { value.setValue(target); return; }
    const run = Animated.timing(value, { toValue: target, duration, easing: easeOut,
      useNativeDriver: true, isInteraction: false });
    run.start();
    return () => run.stop();
  }, [enabled, value, target, duration]);
  return value;
}

// Animate the incoming content only. Never keep a previous balance, form or list mounted.
export function MotionView({ trigger, enter = false, effect = 'fade', children, style, ...props }:
  ViewProps & { trigger?: unknown; enter?: boolean; effect?: 'fade'|'pop'|'slide'|'rise'; children: ReactNode }) {
  const enabled = useMotion();
  const [value] = useState(() => new Animated.Value(1));
  const previous = useRef(trigger);
  const first = useRef(true);
  useLayoutEffect(() => {
    const changed = previous.current !== trigger || (first.current && enter);
    const backwards = typeof trigger === 'number' && typeof previous.current === 'number' && trigger < previous.current;
    previous.current = trigger;
    first.current = false;
    if (!enabled || !changed) { value.setValue(1); return; }
    value.setValue(backwards && effect === 'slide' ? 2 : 0);
    const run = Animated.timing(value, { toValue: 1, duration: 165, easing: easeOut,
      useNativeDriver: true, isInteraction: false });
    run.start();
    return () => run.stop();
  }, [enabled, value, trigger, effect, enter]);
  const transform = effect === 'slide' ? [{translateX: value.interpolate({inputRange:[0,1],outputRange:[14,0]})}]
    : effect === 'pop' ? [{scale: value.interpolate({inputRange:[0,1],outputRange:[0.96,1]})}]
    : effect === 'rise' ? [{translateY: value.interpolate({inputRange:[0,1],outputRange:[5,0]})}] : undefined;
  return <Animated.View {...props} style={[style, {
    opacity: value.interpolate({inputRange:[0,1,2],outputRange:[effect==='fade'?0.4:0,1,0]}),
    transform,
  }]}>{children}</Animated.View>;
}
