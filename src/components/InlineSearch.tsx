import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  Keyboard,
  Modal,
  Pressable,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, spacing } from '../theme';
import { useOverlayMotion, useTravel } from './Motion';
import { SwapIcon } from './Transitions';

interface SearchProps {
  label: string;
  value: string;
  onChange: (s: string) => void;
  placeholder?: string;
}

// A fixed right-hand hit target. Only the background stretches, never the glyphs.
export function SearchField({
  label,
  value,
  onChange,
  placeholder,
  children,
  active,
  progress,
  onToggle,
  closing,
}: SearchProps & {
  children?: ReactNode;
  active?: boolean;
  progress?: Animated.Value;
  onToggle?: (next: boolean) => void;
  closing?: { readonly current: boolean };
}) {
  const input = useRef<TextInput>(null);
  const [local, setLocal] = useState(false);
  const [width, measure] = useState(0);
  const open = active ?? local;
  const standalone = useTravel(progress ? 0 : +open, 250);
  const t = progress ?? standalone;
  const change = onToggle ?? setLocal;
  // Put the native transform on screen before starting the keyboard animation.
  // Cancel focus when a fast Back interrupts the first frame.
  const focusFrame = useRef<number | null>(null);
  function cancelFocus() {
    if (focusFrame.current !== null) cancelAnimationFrame(focusFrame.current);
    focusFrame.current = null;
  }
  useEffect(() => {
    if (open && progress) {
      focusFrame.current = requestAnimationFrame(() => {
        focusFrame.current = null;
        if (!closing?.current) input.current?.focus();
      });
    }
    return cancelFocus;
  }, [open, progress, closing]);
  return (
    <View
      style={styles.header}
      onLayout={(e) => measure(e.nativeEvent.layout.width)}
    >
      <Animated.View
        pointerEvents={open ? 'none' : 'auto'}
        importantForAccessibility={open ? 'no-hide-descendants' : 'auto'}
        style={{
          flex: 1,
          opacity: t.interpolate({
            inputRange: [0, 0.38, 1],
            outputRange: [1, 0, 0],
          }),
        }}
      >
        {children}
      </Animated.View>
      {/* Clip the capsule instead of flattening its corners. The last 48dp
          stay centered on the icon until the backdrop hands it back. */}
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            borderRadius: 24,
            overflow: 'hidden',
            opacity: t.interpolate({
              inputRange: [0, 0.28, 0.48, 1],
              outputRange: [0, 0, 1, 1],
            }),
            transform: [
              {
                scaleY: t.interpolate({
                  inputRange: [0, 0.48, 0.85, 1],
                  outputRange: [0.85, 1.04, 0.99, 1],
                }),
              },
            ],
          },
        ]}
      >
        <Animated.View
          testID="search-capsule"
          style={[
            StyleSheet.absoluteFill,
            {
              backgroundColor: colors.surface,
              borderRadius: 24,
              transform: [
                {
                  translateX: t.interpolate({
                    inputRange: [0, 0.16, 0.94, 1],
                    outputRange: [
                      Math.max(0, width - 48),
                      Math.max(0, width - 48),
                      0,
                      0,
                    ],
                  }),
                },
              ],
            },
          ]}
        />
      </Animated.View>
      {open && (
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            {
              right: 48,
              opacity: t.interpolate({
                inputRange: [0, 0.72, 1],
                outputRange: [0, 0, 1],
              }),
            },
          ]}
        >
          <TextInput
            underlineColorAndroid="transparent"
            ref={input}
            autoFocus={!progress}
            accessibilityLabel={label}
            placeholder={placeholder ?? label}
            placeholderTextColor={colors.muted}
            selectionColor={colors.primary}
            returnKeyType="search"
            autoCorrect={false}
            value={value}
            onChangeText={onChange}
            style={{
              flex: 1,
              fontSize: 16,
              color: colors.text,
              paddingHorizontal: 16,
              paddingVertical: 0,
            }}
          />
        </Animated.View>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={open ? 'Close search' : label}
        onPress={() => {
          cancelFocus();
          if (open && !progress) {
            Keyboard.dismiss();
            onChange('');
          }
          change(!open);
        }}
        style={styles.icon}
      >
        {progress ? (
          // Clear the X and capsule before the backdrop reveals the magnifier.
          // Keep the handoff separate even when a close interrupts entry.
          <Animated.View
            style={{
              opacity: t.interpolate({
                inputRange: [0, 0.34, 0.6, 1],
                outputRange: [0, 0, 1, 1],
              }),
              transform: [
                {
                  translateX: t.interpolate({
                    inputRange: [0, 1],
                    outputRange: [3, 0],
                  }),
                },
                {
                  rotate: t.interpolate({
                    inputRange: [0, 1],
                    outputRange: ['-45deg', '0deg'],
                  }),
                },
              ],
            }}
          >
            <Ionicons
              name="close"
              color={colors.primary}
              size={22}
              allowFontScaling={false}
            />
          </Animated.View>
        ) : (
          <SwapIcon
            progress={t}
            active={open}
            from="search-outline"
            to="close"
          />
        )}
      </Pressable>
    </View>
  );
}

type RenderResults = (query: string, close: () => void) => ReactNode;
export function InlineSearch({
  label,
  placeholder,
  children,
  onClose,
}: {
  label: string;
  placeholder?: string;
  children: RenderResults;
  onClose?: () => void;
}) {
  const anchor = useRef<View>(null);
  const [origin, setOrigin] = useState<{ x?: number; y?: number } | null>(null);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        ref={anchor}
        disabled={!!origin}
        style={styles.icon}
        android_ripple={{
          color: colors.secondary,
          borderless: true,
          radius: 22,
        }}
        onPress={() => {
          // A tap on the glyph can report coordinates relative to its Text child.
          // Always return to the center of the actual 48dp header button.
          if (!anchor.current?.measure) {
            setOrigin({});
            return;
          }
          anchor.current.measure((_x, _y, width, height, px, py) => {
            setOrigin({ x: px + width / 2, y: py + height / 2 - 24 });
          });
        }}
      >
        <Ionicons
          name="search-outline"
          color={colors.primary}
          size={22}
          allowFontScaling={false}
        />
      </Pressable>
      {origin && (
        <SearchOverlay
          startX={origin.x}
          startY={origin.y}
          label={label}
          placeholder={placeholder}
          dismiss={() => {
            setOrigin(null);
            onClose?.();
          }}
        >
          {children}
        </SearchOverlay>
      )}
    </>
  );
}

// The route underneath stays mounted with its scroll position and any drafts.
function SearchOverlay({
  startX,
  startY,
  label,
  placeholder,
  dismiss,
  children,
}: {
  label: string;
  placeholder?: string;
  startX?: number;
  startY?: number;
  dismiss: () => void;
  children: RenderResults;
}) {
  const [query, set] = useState('');
  const [active, activate] = useState(false);
  const { progress: t, leave } = useOverlayMotion(active, 260, 270);
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const targetX = (width + Math.min(width, 760)) / 2 - spacing.lg - 24;
  const closing = useRef(false);
  const close = () => {
    closing.current = true;
    Keyboard.dismiss();
    // Leave the query and matches intact until fully transparent.
    leave(dismiss);
  };
  return (
    <Modal
      transparent
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onShow={() => activate(true)}
      onRequestClose={close}
    >
      <View
        accessibilityViewIsModal
        style={{
          flex: 1,
          paddingTop: insets.top + 8,
          paddingBottom: insets.bottom,
        }}
      >
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            {
              backgroundColor: colors.background,
              opacity: t.interpolate({
                inputRange: [0, 0.28, 1],
                outputRange: [0, 1, 1],
              }),
            },
          ]}
        />
        <View
          style={{
            flex: 1,
            width: '100%',
            maxWidth: 760,
            alignSelf: 'center',
            paddingHorizontal: spacing.lg,
          }}
        >
          <Animated.View
            style={{
              transform: [
                {
                  translateX: t.interpolate({
                    inputRange: [0, 0.15, 1],
                    outputRange: [
                      (startX ?? targetX) - targetX,
                      (startX ?? targetX) - targetX,
                      0,
                    ],
                  }),
                },
                {
                  translateY: t.interpolate({
                    inputRange: [0, 0.15, 1],
                    outputRange: [
                      Number.isFinite(startY) ? startY! - insets.top - 8 : 0,
                      Number.isFinite(startY) ? startY! - insets.top - 8 : 0,
                      0,
                    ],
                  }),
                },
              ],
            }}
          >
            <SearchField
              label={label}
              value={query}
              onChange={set}
              placeholder={placeholder}
              active={active}
              progress={t}
              closing={closing}
              onToggle={close}
            />
          </Animated.View>
          <Animated.View
            style={{
              flex: 1,
              opacity: t.interpolate({
                inputRange: [0, 0.42, 1],
                outputRange: [0, 0, 1],
              }),
              transform: [
                {
                  translateY: t.interpolate({
                    inputRange: [0, 1],
                    outputRange: [36, 0],
                  }),
                },
              ],
            }}
          >
            {children(query, () => {
              Keyboard.dismiss();
              dismiss();
            })}
          </Animated.View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 48,
    marginBottom: 12,
  },
  icon: {
    height: 48,
    width: 48,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
