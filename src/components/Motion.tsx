import { memo, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  Easing,
  LayoutAnimation,
  type ViewProps,
} from 'react-native';
import { motionAllowed, useMotion } from '../features/device';

// Schedule only the next user-initiated layout change, never a data write.
export function easeLayout() {
  if (motionAllowed())
    LayoutAnimation.configureNext({
      duration: 180,
      create: { type: 'easeOut', property: 'opacity' },
      update: { type: 'easeInEaseOut' },
      delete: { type: 'easeIn', property: 'opacity' },
    });
}

const easeOut = Easing.out(Easing.cubic);
export function useTravel(target: number, duration = 190, native = true) {
  const enabled = useMotion();
  const [value] = useState(() => new Animated.Value(target));
  const last = useRef(target);
  useLayoutEffect(() => {
    const changed = last.current !== target;
    last.current = target;
    if (!enabled || !changed) {
      value.setValue(target);
      return;
    }
    const run = Animated.timing(value, {
      toValue: target,
      duration,
      easing: easeOut,
      useNativeDriver: native,
      isInteraction: false,
    });
    run.start();
    return () => run.stop();
  }, [enabled, value, target, duration, native]);
  return value;
}

// Animate the incoming content only. Never keep a previous balance, form or list mounted.
export function MotionView({
  trigger,
  enter = false,
  effect = 'fade',
  children,
  style,
  ...props
}: ViewProps & {
  trigger?: unknown;
  enter?: boolean;
  effect?: 'fade' | 'pop' | 'slide' | 'rise';
  children: ReactNode;
}) {
  const enabled = useMotion();
  const [value] = useState(() => new Animated.Value(1));
  const previous = useRef(trigger);
  const first = useRef(true);
  useLayoutEffect(() => {
    const changed = previous.current !== trigger || (first.current && enter);
    const backwards =
      typeof trigger === 'number' &&
      typeof previous.current === 'number' &&
      trigger < previous.current;
    previous.current = trigger;
    first.current = false;
    if (!enabled || !changed) {
      value.setValue(1);
      return;
    }
    value.setValue(backwards && effect === 'slide' ? 2 : 0);
    const run = Animated.timing(value, {
      toValue: 1,
      duration: 215,
      easing: easeOut,
      useNativeDriver: true,
      isInteraction: false,
    });
    run.start();
    return () => run.stop();
  }, [enabled, value, trigger, effect, enter]);
  const transform =
    effect === 'slide'
      ? [
          {
            translateX: value.interpolate({
              inputRange: [0, 1],
              outputRange: [14, 0],
            }),
          },
        ]
      : effect === 'pop'
        ? [
            {
              scale: value.interpolate({
                inputRange: [0, 1],
                outputRange: [0.96, 1],
              }),
            },
          ]
        : effect === 'rise'
          ? [
              {
                translateY: value.interpolate({
                  inputRange: [0, 1],
                  outputRange: [10, 0],
                }),
              },
            ]
          : undefined;
  return (
    <Animated.View
      {...props}
      style={[
        style,
        {
          opacity: value.interpolate({
            inputRange: [0, 1, 2],
            outputRange: [effect === 'fade' ? 0.4 : 0, 1, 0],
          }),
          transform,
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

// Freeze the last visible fields during exit, including when the editor data
// has already been cleared. Unmount them completely when the panel is closed.
const PanelContent = memo(
  function PanelContent({ children }: { open: boolean; children: ReactNode }) {
    return <>{children}</>;
  },
  (_, next) => !next.open,
);

// Only the animation path uses a measured height. Always return to natural
// layout at rest, even if Android never reports a size during the transition.
export function Reveal({
  open,
  children,
  origin = 'center',
}: {
  open: boolean;
  children: ReactNode;
  origin?: 'left' | 'center' | 'right';
}) {
  const enabled = useMotion();
  const [progress] = useState(() => new Animated.Value(open ? 1 : 0));
  const [height, measure] = useState(0);
  const [phase, setPhase] = useState<'open' | 'moving' | 'closed'>(
    open ? 'open' : 'closed',
  );
  const previous = useRef(open);

  useLayoutEffect(() => {
    const changed = previous.current !== open;
    previous.current = open;
    const target = open ? 1 : 0;
    const settle = () => {
      progress.setValue(target);
      setPhase(open ? 'open' : 'closed');
    };
    if (!enabled || !changed) {
      settle();
      return;
    }

    // Start on the toggle, never on a layout event. Keep the last nonzero
    // measurement for the next opening, but not the collapsed form fields.
    setPhase('moving');
    let active = true;
    const animation = Animated.timing(progress, {
      toValue: target,
      duration: open ? 280 : 210,
      easing: open
        ? Easing.bezier(0.2, 0, 0, 1)
        : Easing.bezier(0.4, 0, 0.6, 1),
      useNativeDriver: false,
    });
    animation.start(() => {
      if (active) settle();
    });
    return () => {
      active = false;
      animation.stop();
    };
  }, [enabled, open, progress]);

  if (!open && (!enabled || !height || phase === 'closed')) return null;
  const moving = enabled && (phase === 'moving' || !open || phase === 'closed');
  return (
    <Animated.View
      pointerEvents={open ? 'auto' : 'none'}
      importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
      accessibilityElementsHidden={!open}
      style={
        moving
          ? {
              overflow: 'hidden',
              height: height ? Animated.multiply(progress, height) : 0,
            }
          : { height: 'auto', overflow: 'visible' }
      }
    >
      <Animated.View
        onLayout={({ nativeEvent: { layout } }) => {
          if (layout.height > 0) measure(layout.height);
        }}
        style={[
          { flexShrink: 0, transformOrigin: origin + ' top' },
          moving && {
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            opacity: progress.interpolate({
              inputRange: [0, 0.55, 1],
              outputRange: [0.35, 1, 1],
            }),
            transform: [
              {
                translateY: progress.interpolate({
                  inputRange: [0, 1],
                  outputRange: [-12, 0],
                }),
              },
              {
                scale: progress.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0.94, 1],
                }),
              },
            ],
          },
        ]}
      >
        <PanelContent open={open}>{children}</PanelContent>
      </Animated.View>
    </Animated.View>
  );
}
