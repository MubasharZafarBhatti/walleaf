import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { Animated, View } from 'react-native';
import { colors } from '../theme';
import { AdaptiveText as Text } from './AdaptiveText';
import { MotionView, useTravel } from './Motion';

type Icon = ComponentProps<typeof Ionicons>['name'];
export function SwapIcon({
  active,
  progress,
  from,
  to,
  size = 22,
  color = colors.primary,
}: {
  active: boolean;
  progress?: Animated.Value;
  from: Icon;
  to: Icon;
  size?: number;
  color?: string;
}) {
  const local = useTravel(progress ? 0 : +active, 210);
  const t = progress ?? local;
  return (
    <View pointerEvents="none" style={{ width: size, height: size }}>
      {[from, to].map((name, i) => (
        <Animated.View
          key={i}
          style={{
            position: 'absolute',
            opacity: t.interpolate({
              inputRange: [0, 1],
              outputRange: i ? [0, 1] : [1, 0],
            }),
            transform: [
              {
                rotate: t.interpolate({
                  inputRange: [0, 1],
                  outputRange: i ? ['-60deg', '0deg'] : ['0deg', '60deg'],
                }),
              },
              {
                scale: t.interpolate({
                  inputRange: [0, 0.55, 0.86, 1],
                  outputRange: i ? [0.25, 0.7, 1.1, 1] : [1, 0.7, 0.35, 0.25],
                }),
              },
            ],
          }}
        >
          <Ionicons
            allowFontScaling={false}
            name={name}
            color={color}
            size={size}
          />
        </Animated.View>
      ))}
    </View>
  );
}

export function Disclosure({ open }: { open: boolean }) {
  const t = useTravel(+open);
  return (
    <Animated.View
      accessible={false}
      style={{
        transform: [
          {
            rotate: t.interpolate({
              inputRange: [0, 1],
              outputRange: ['0deg', '180deg'],
            }),
          },
        ],
      }}
    >
      <Ionicons
        name="chevron-down"
        allowFontScaling={false}
        size={14}
        color={colors.primary}
      />
    </Animated.View>
  );
}

// Keep the accessible text current, including when the amounts are hidden.
export function MorphText({
  children,
  ...props
}: ComponentProps<typeof Text> & { children: string }) {
  return (
    <MotionView trigger={children} effect="morph" style={{ flexShrink: 1 }}>
      <Text {...props}>{children}</Text>
    </MotionView>
  );
}
