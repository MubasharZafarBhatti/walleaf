import { preferences } from '../features/device';
import { palettes, themeName, darkTheme } from './palettes';
const [
  background,
  surface,
  primary,
  text,
  muted,
  border,
  container,
  secondary,
  accent,
] = palettes.Sage;
export const colors = {
  background,
  surface,
  primary,
  text,
  muted,
  border,
  secondary,
  accent,
  positive: '#34734F',
  negative: '#A54A44',
  warning: '#926211',
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
};

export const radius = {
  sm: 12,
  md: 16,
  lg: 16,
  pill: 999,
};

export const typography = {
  title: 24,
  section: 18,
  body: 16,
  secondary: 14,
  amount: 26,
  balance: 30,
  caption: 13,
};

/** Material 3 style tonal surfaces built from the Sage palette (still monochrome). */
export const tones = {
  surfaceContainer: '#F2F4EF',
  primaryContainer: container,
  onPrimaryContainer: text,
  pressed: '#E2EAE4',
  // Very light tints used only behind small icons, so the app stays monochrome.
  negativeContainer: '#F4E9E7',
  positiveContainer: '#E4EFE7',
  scrim: '#00000066',
};

/** Material 3 elevation levels (Android `elevation` + iOS shadow), tinted with the app's text colour. */
export const elevation = {
  level1: {
    elevation: 1,
    shadowColor: '#171B18',
    shadowOpacity: 0.08,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
  },
  level2: {
    elevation: 3,
    shadowColor: '#171B18',
    shadowOpacity: 0.12,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  level3: {
    elevation: 3,
    shadowColor: '#171B18',
    shadowOpacity: 0.1,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 4 },
  },
} as const;

const restyle = new Set<() => void>();
export function themedStyles<T extends object>(factory: () => T): T {
  const sheet = { ...factory() };
  restyle.add(() => Object.assign(sheet, factory()));
  return sheet;
}
export function applyPalette(value: string) {
  const name = themeName(value);
  const [
    background,
    surface,
    primary,
    text,
    muted,
    border,
    container,
    secondary,
    accent,
  ] = palettes[name];
  const dark = darkTheme(name);
  Object.assign(colors, {
    background,
    surface,
    primary,
    text,
    muted,
    border,
    secondary,
    accent,
    positive: dark ? '#86E8AB' : '#34734F',
    negative: dark ? '#FF9997' : '#A54A44',
    warning: dark ? '#FFCE83' : '#926211',
  });
  Object.assign(tones, {
    scrim: dark ? '#00000085' : text + '59',
    surfaceContainer: name === 'Sage' ? '#F2F4EF' : surface,
    primaryContainer: container,
    onPrimaryContainer: text,
    pressed: name === 'Sage' ? '#E2EAE4' : container,
    negativeContainer: dark ? '#45272F' : '#F5E9E7',
    positiveContainer: name === 'Sage' ? '#E7F0E9' : container,
  });
  restyle.forEach((refresh) => refresh());
}
applyPalette(preferences().theme);
