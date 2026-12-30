// Shared with the Android launcher. Order: background, surface, primary, text,
// muted, border, selection, secondary and accent.
import swatches from './swatches.json';
export const palettes = swatches;
export type ThemeName = keyof typeof palettes;
export function themeName(value: string): ThemeName {
  return Object.prototype.hasOwnProperty.call(palettes, value) ? value as ThemeName : 'Sage';
}
export const darkTheme = (theme: string) => ['Pine', 'Midnight', 'Amethyst'].includes(theme);
