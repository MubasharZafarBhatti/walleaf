import { colors } from '../theme';
import { useAmountsHidden } from '../features/device';
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  DeviceEventEmitter,
  PixelRatio,
  StyleSheet,
  Text,
  useWindowDimensions,
  type TextProps,
} from 'react-native';

const Scale = createContext<number | null>(null);
export function FontScaleProvider({ children }: { children: ReactNode }) {
  const [scale, setScale] = useState<number | null>(null);
  useEffect(() => {
    const initial = PixelRatio.getFontScale();
    const listener = DeviceEventEmitter.addListener(
      'WalleafFontScale',
      (next: number) => setScale(next === initial ? null : next),
    );
    return () => listener.remove();
  }, []);
  return <Scale.Provider value={scale}>{children}</Scale.Provider>;
}

export function useDisplayMetrics() {
  const { width, fontScale } = useWindowDimensions();
  return { width, fontScale: useContext(Scale) ?? fontScale };
}

export function useDisplayScale() {
  return useDisplayMetrics().fontScale;
}

// Fabric can reuse a label's old measurements when Android changes scale in place.
// Recompute the text only, without remounting controlled inputs or the form.
// Limit masking to displayed currency values, including amounts embedded in
// messages. The original numbers remain available to calculations and exports.
export function maskAmounts(text: string) {
  return text.replace(
    /(?:-\s*)?(?:\b(?:Rs\.|PKR|AED|SAR|USD|EUR|GBP)\s*|[$\u20ac\u00a3]\s*)[0-9\u0660-\u0669\u06f0-\u06f9]+(?:[,.\u066b\u066c\u00a0\u202f][0-9\u0660-\u0669\u06f0-\u06f9]+)*/gu,
    '\u2022\u2022\u2022\u2022',
  );
}
function maskedChildren(children: ReactNode): ReactNode {
  if (typeof children === 'string') return maskAmounts(children);
  if (Array.isArray(children)) return children.map(maskedChildren);
  return children;
}
const figures = StyleSheet.create({ text: { fontVariant: ['tabular-nums'] } });

export function AdaptiveText(original: TextProps) {
  const props = useAmountsHidden()
    ? {
        ...original,
        children: maskedChildren(original.children),
        accessibilityLabel:
          original.accessibilityLabel &&
          maskAmounts(original.accessibilityLabel),
        accessibilityHint:
          original.accessibilityHint && maskAmounts(original.accessibilityHint),
      }
    : original;
  const scale = useContext(Scale);
  const style = StyleSheet.flatten(props.style);
  if (scale == null || props.allowFontScaling === false)
    return (
      <Text
        {...props}
        style={[
          figures.text,
          !style?.color && { color: colors.text },
          props.style,
        ]}
      />
    );
  const factor = Math.min(scale, props.maxFontSizeMultiplier || scale);
  const size = style?.fontSize ?? 14;
  return (
    <Text
      {...props}
      key={scale}
      allowFontScaling={false}
      style={[
        figures.text,
        { color: colors.text },
        props.style,
        {
          fontSize: PixelRatio.roundToNearestPixel(size * factor),
          ...(style?.lineHeight
            ? { lineHeight: Math.ceil(style.lineHeight * factor) }
            : {}),
        },
      ]}
    />
  );
}
