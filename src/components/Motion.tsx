import {
  memo,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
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

// Mount a fresh overlay per presentation. Keep its native views alive until
// the reverse animation finishes, even when dismissal interrupts the entrance.
export function useOverlayMotion(
  ready: boolean,
  enterMs: number,
  exitMs: number,
) {
  const [progress] = useState(() => new Animated.Value(0));
  const enabled = useMotion();
  const closing = useRef(false);
  useLayoutEffect(() => {
    if (!ready || closing.current) return;
    if (!enabled) {
      progress.setValue(1);
      return;
    }
    const run = Animated.timing(progress, {
      toValue: 1,
      duration: enterMs,
      easing: Easing.bezier(0.2, 0.72, 0.22, 1),
      useNativeDriver: true,
      isInteraction: false,
    });
    run.start();
    return () => {
      if (!closing.current) run.stop();
    };
  }, [progress, ready, enabled, enterMs]);
  useLayoutEffect(() => () => progress.stopAnimation(), [progress]);
  function leave(done: () => void) {
    if (closing.current) return;
    closing.current = true;
    if (!enabled || !ready) {
      done();
      return;
    }
    Animated.timing(progress, {
      toValue: 0,
      duration: exitMs,
      easing: Easing.bezier(0.4, 0, 0.4, 1),
      useNativeDriver: true,
      isInteraction: false,
    }).start(({ finished }) => {
      if (finished) done();
    });
  }
  return { progress, leave };
}

// Animate the incoming content only. Never keep a previous balance, form or list mounted.
export function MotionView({
  trigger,
  enter = false,
  delay = 0,
  effect = 'fade',
  children,
  style,
  ...props
}: ViewProps & {
  trigger?: unknown;
  enter?: boolean;
  delay?: number;
  effect?: 'fade' | 'pop' | 'slide' | 'rise' | 'morph';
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
      delay,
      easing: easeOut,
      useNativeDriver: true,
      isInteraction: false,
    });
    run.start();
    return () => run.stop();
  }, [enabled, value, trigger, effect, enter, delay]);
  // Reuse the native interpolation graph when the parent rerenders (typing,
  // scrolling and palette updates do not change the animation geometry).
  const animatedStyle = useMemo(() => {
    const transform =
      effect === 'morph'
        ? [
            {
              translateY: value.interpolate({
                inputRange: [0, 1],
                outputRange: [4, 0],
              }),
            },
            {
              scaleY: value.interpolate({
                inputRange: [0, 0.8, 1],
                outputRange: [0.74, 1.04, 1],
              }),
            },
            {
              scaleX: value.interpolate({
                inputRange: [0, 1],
                outputRange: [1.05, 1],
              }),
            },
          ]
        : effect === 'slide'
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
    return {
      opacity: value.interpolate({
        inputRange: [0, 1, 2],
        outputRange: [effect === 'fade' ? 0.4 : 0, 1, 0],
      }),
      transform,
    };
  }, [value, effect]);
  return (
    <Animated.View {...props} style={[style, animatedStyle]}>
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
  lateral = false,
  keepMounted = false,
}: {
  open: boolean;
  children: ReactNode;
  lateral?: boolean;
  keepMounted?: boolean;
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

  if (!open && !keepMounted && (!enabled || !height || phase === 'closed'))
    return null;
  const moving = !open || (enabled && phase !== 'open');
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
                translateX: progress.interpolate({
                  inputRange: [0, 1],
                  outputRange: [lateral ? (open ? 36 : -20) : 0, 0],
                }),
              },
              {
                translateY: progress.interpolate({
                  inputRange: [0, 1],
                  outputRange: [-12, 0],
                }),
              },
              {
                scale: progress.interpolate({
                  inputRange: [0, 1],
                  outputRange: [lateral ? 0.76 : 0.94, 1],
                }),
              },
            ],
          },
        ]}
      >
        <PanelContent open={open || keepMounted}>{children}</PanelContent>
      </Animated.View>
    </Animated.View>
  );
}
