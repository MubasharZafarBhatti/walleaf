import Svg, { Circle, Path } from 'react-native-svg';

export function SplitIcon({ size, color }: { size: number; color: string }) {
  return <Svg width={size} height={size} viewBox="0 0 24 24" testID="split-receipt">
    <Path d="M4 22V2H20V22L16 19.5L12 22L8 19.5Z M8 11H16"
      fill="none" stroke={color} strokeWidth={1.8} strokeLinejoin="round" strokeLinecap="round" />
    <Circle cx={12} cy={7.3} r={1.45} fill={color} />
    <Circle cx={12} cy={14.7} r={1.45} fill={color} />
  </Svg>;
}
