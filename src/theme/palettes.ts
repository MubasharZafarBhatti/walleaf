export const palettes = {
  Sage: ['#EEF1EA','#F7F8F4','#446A5A','#26332D','#69766F','#D9DED4','#DCE7DF','#779786','#D3A95B'],
  Ocean: ['#EAF2FC','#FBFDFF','#205AB1','#10233E','#52657D','#CBD9EA','#D4E5FC','#6687B2','#B78129'],
  Sand: ['#FAF1E5','#FFFCF7','#A34727','#39261F','#745D52','#E8D4BF','#F6DCC7','#BF7958','#BC8229'],
  Pine: ['#081511','#12241E','#88E4AB','#ECF8F2','#A3BEB1','#31493D','#203D31','#69AF8F','#F6C778'],
  Midnight: ['#08111F','#122136','#75CCFF','#F2F7FF','#ACBDD3','#2A435D','#1D3651','#5D9FC6','#E3C186'],
  Amethyst: ['#170E20','#25182F','#DBAEFF','#FBF2FF','#CEB9D8','#493253','#3E264E','#B388CF','#FFCC84'],
} as const;
export type ThemeName = keyof typeof palettes;
export function themeName(value: string): ThemeName {
  return Object.prototype.hasOwnProperty.call(palettes, value) ? value as ThemeName : 'Sage';
}
export const darkTheme = (theme: string) => ['Pine', 'Midnight', 'Amethyst'].includes(theme);
