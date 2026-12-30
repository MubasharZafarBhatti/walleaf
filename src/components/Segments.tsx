import { useState } from 'react';
import { View, Pressable, Animated } from 'react-native';
import { AdaptiveText as Text } from './AdaptiveText';
import { colors, tones, spacing, radius } from '../theme';
import { useTravel } from './Motion';

export function Segments<T extends string>({
  options,
  selected,
  onChange,
}: {
  options: readonly T[];
  selected: T;
  onChange: (next: T) => void;
}) {
  const [width, measure] = useState(0);
  const segment = Math.max(0, width - 8) / Math.max(1, options.length);
  const position = useTravel(Math.max(0, options.indexOf(selected)), 240);
  return (
    <View
      onLayout={(e) => measure(e.nativeEvent.layout.width)}
      accessibilityRole="tablist"
      style={{
        flexDirection: 'row',
        padding: 4,
        borderRadius: radius.md,
        backgroundColor: tones.primaryContainer,
        marginBottom: spacing.md,
      }}
    >
      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: 4,
          bottom: 4,
          left: 4,
          width: segment,
          borderRadius: radius.sm,
          backgroundColor: colors.surface,
          transform: [{ translateX: Animated.multiply(position, segment) }],
        }}
      />
      {options.map((option) => (
        <Pressable
          key={option}
          accessibilityRole="tab"
          accessibilityLabel={option}
          android_ripple={{ color: tones.pressed, borderless: false }}
          accessibilityState={{ selected: selected === option }}
          onPress={() => {
            if (selected !== option) {
              onChange(option);
            }
          }}
          style={{
            flex: 1,
            borderRadius: radius.sm,
            minHeight: 44,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor:
              !width && selected === option ? colors.surface : undefined,
          }}
        >
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            style={{
              color: selected === option ? colors.primary : colors.text,
              fontWeight: selected === option ? '600' : '500',
            }}
          >
            {option}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
