import { Ionicons } from '@expo/vector-icons';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import {
  AdaptiveText as Text,
  useDisplayScale,
} from '../components/AdaptiveText';
import { palettes, type ThemeName } from '../theme/palettes';

// Generated from the theme swatches by scripts/render-theme-previews.ps1.
const previews: Record<ThemeName, number> = {
  Sage: require('../../assets/themes/sage.png'),
  Ocean: require('../../assets/themes/ocean.png'),
  Sand: require('../../assets/themes/sand.png'),
  Pine: require('../../assets/themes/pine.png'),
  Midnight: require('../../assets/themes/midnight.png'),
  Amethyst: require('../../assets/themes/amethyst.png'),
};

export function ThemePicker({
  current,
  choose,
}: {
  current: string;
  choose: (name: ThemeName, x: number, y: number) => void;
}) {
  const large = useDisplayScale() > 1.35;
  return (
    <View style={styles.grid} testID="walleaf-theme-grid" collapsable={false}>
      {(Object.keys(palettes) as ThemeName[]).map((name) => {
        const [background, surface, primary, ink, , border] = palettes[name];
        const selected = current === name;
        return (
          <Pressable
            key={name}
            accessibilityRole="radio"
            accessibilityLabel={name}
            accessibilityState={{ checked: selected }}
            onPress={(event) =>
              choose(
                name,
                event?.nativeEvent?.pageX ?? 0,
                event?.nativeEvent?.pageY ?? 0,
              )
            }
            style={({ pressed }) => [
              styles.card,
              {
                width: large ? '100%' : '48.5%',
                backgroundColor: surface,
                borderColor: selected ? primary : border,
                transform: [{ scale: pressed ? 0.985 : 1 }],
              },
            ]}
          >
            <Image
              testID="walleaf-theme-art"
              source={previews[name]}
              accessible={false}
              fadeDuration={0}
              resizeMode="cover"
              style={{
                width: '100%',
                height: undefined,
                aspectRatio: 2.15,
                backgroundColor: background,
              }}
            />
            <View
              style={[
                styles.caption,
                { backgroundColor: selected ? primary : surface },
              ]}
            >
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                style={{
                  flex: 1,
                  color: selected ? background : ink,
                  fontSize: 15,
                  fontWeight: '600',
                }}
              >
                {name}
              </Text>
              <View
                style={[
                  styles.radio,
                  {
                    backgroundColor: selected ? background : surface,
                    borderColor: selected ? background : border,
                  },
                ]}
              >
                {selected && (
                  <Ionicons
                    name="checkmark"
                    color={primary}
                    size={15}
                    allowFontScaling={false}
                  />
                )}
              </View>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 12,
    paddingBottom: 16,
  },
  card: { borderRadius: 16, borderWidth: 2, overflow: 'hidden' },
  caption: { flexDirection: 'row', alignItems: 'center', padding: 12, gap: 6 },
  radio: {
    height: 20,
    width: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
