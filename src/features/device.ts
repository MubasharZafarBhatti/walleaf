import { darkTheme } from '../theme/palettes';
import { useSyncExternalStore } from 'react';
import {
  AccessibilityInfo,
  AppState,
  DeviceEventEmitter,
  NativeModules,
} from 'react-native';

type Device = {
  options: string;
  batterySaver: boolean;
  save(key: string, value: string): Promise<void>;
  themeWave?(
    x: number,
    y: number,
    accent: string,
    dark: boolean,
  ): Promise<void>;
  feedback(): void;
  memoryKb(): Promise<number>;
  powerState(): Promise<boolean>;
  shortcut(): Promise<string | null>;
  updateWeek?(snapshot: string): Promise<void>;
  pinWeek?(): Promise<boolean>;
  pinShortcut?(id: string): Promise<boolean>;
  protect(text: string, password: string, decrypt: boolean): Promise<string>;
  statement(lines: string[]): Promise<string>;
};
export const device: Device | undefined = NativeModules?.WalleafDevice;
type Preferences = {
  peopleMetric: string;
  navigationStyle: string;
  copies: string;
  motion: string;
  masked: string;
  accountOrder: string;
  alerts: string;
  homeTools: string;
  lastBackup: string;
  theme: string;
  lock: string;
  haptic: string;
  collapsed: string;
  homeSection: string;
  homeBalance: string;
  quick: string;
  reminder: string;
  saver: boolean;
};
let state: Preferences = {
  peopleMetric: 'net',
  navigationStyle: 'standard',
  copies: '0',
  motion: 'yes',
  masked: 'no',
  accountOrder: '',
  alerts: '{}',
  homeTools: '{}',
  lastBackup: '',
  theme: 'Sage',
  lock: 'no',
  haptic: 'yes',
  collapsed: 'auto',
  homeSection: 'today,week,insights',
  homeBalance: 'all',
  quick: 'v2:',
  reminder: 'no',
  ...JSON.parse(device?.options || '{}'),
  saver: device?.batterySaver ?? false,
};
const started = performance.now();
let readyMs: number | undefined;
export function markReady() {
  readyMs ??= Math.round(performance.now() - started);
}
export async function readDiagnostics() {
  const kb = await device?.memoryKb();
  return (
    'Data ready after JS initialization: ' +
    (readyMs ?? '-') +
    ' ms. Current Android process memory (PSS): ' +
    (kb ? Math.round(kb / 1024) + ' MB' : 'unavailable') +
    '.'
  );
}
const observers = new Set<() => void>();
function subscribe(listener: () => void) {
  observers.add(listener);
  return () => {
    observers.delete(listener);
  };
}
export const preferences = () => state;
export const usePreferences = () =>
  useSyncExternalStore(subscribe, preferences);
// Screens with no ledger data still need to repaint when the palette changes.
export const useThemeName = () =>
  useSyncExternalStore(subscribe, () => state.theme);
export const useNavigationStyle = () =>
  useSyncExternalStore(subscribe, () => state.navigationStyle);
export const useAmountsHidden = () =>
  useSyncExternalStore(subscribe, () => state.masked === 'yes');
function update(change: Partial<Preferences>) {
  state = { ...state, ...change };
  observers.forEach((callback) => callback());
}
export async function saveOption(
  key: Exclude<keyof Preferences, 'saver'>,
  value: string,
  afterSave?: () => void,
) {
  if (!device)
    throw new Error('Use the Walleaf Android build for device settings.');
  await device.save(key, value);
  afterSave?.();
  update({ [key]: value });
}
// Publish immediately. Serialize disk writes so a slower, older selection can never win.
let writes = Promise.resolve();
let confirmedTheme = state.theme;
let choice = 0;
export async function chooseTheme(
  name: string,
  x: number,
  y: number,
  apply: (name: string) => void,
) {
  const id = ++choice;
  if (name === state.theme) return;
  if (!device) throw Error('Theme storage unavailable.');
  if (motionAllowed() && device.themeWave) {
    // Reveal the incoming palette directly, without a separate accent ring.
    await device.themeWave(x, y, '', darkTheme(name)).catch(() => {});
  }
  if (choice !== id) return;
  apply(name);
  update({ theme: name });
  const save = writes.then(() => device.save('theme', name));
  writes = save.then(
    () => {
      confirmedTheme = name;
    },
    () => {},
  );
  const latest = writes;
  try {
    await save;
  } catch (error) {
    if (state.theme === name && writes === latest) {
      apply(confirmedTheme);
      update({ theme: confirmedTheme });
      throw error;
    }
  }
}
export function feedback() {
  if (state.haptic === 'yes' && !state.saver) device?.feedback();
}
let reduced = false;
let inactive = false;
export function motionAllowed(prefs = state) {
  return !inactive && !reduced && !prefs.saver && prefs.motion !== 'no';
}
// Only continuous effects need to subscribe to the foreground state.
// Avoid rebuilding every button, navigator and card when the app resumes.
export const useMotion = () =>
  useSyncExternalStore(
    subscribe,
    () => !reduced && !state.saver && state.motion !== 'no',
  );
const foregroundListeners = new Set<() => void>();
function subscribeForeground(listener: () => void) {
  foregroundListeners.add(listener);
  return () => {
    foregroundListeners.delete(listener);
  };
}
export const useForeground = () =>
  useSyncExternalStore(subscribeForeground, () => !inactive);
export function watchPower() {
  if (!device) return;
  const changed = (saver: boolean) => {
    if (state.saver !== saver) update({ saver });
  };
  const refresh = () => {
    void device
      .powerState()
      .then(changed)
      .catch(() => changed(true));
  };
  const listener = DeviceEventEmitter.addListener('WalleafPower', changed);
  let live = true;
  let revision = 0;
  const onMotion = (value: boolean) => {
    revision++;
    if (live && reduced !== value) {
      reduced = value;
      update({});
    }
  };
  const motion = AccessibilityInfo?.addEventListener(
    'reduceMotionChanged',
    onMotion,
  );
  void AccessibilityInfo?.isReduceMotionEnabled()
    ?.then((value) => {
      if (!revision) onMotion(value);
    })
    .catch(() => onMotion(true));
  const resume = AppState.addEventListener('change', (status) => {
    const next = status !== 'active';
    if (inactive === next) return;
    inactive = next;
    foregroundListeners.forEach((listener) => listener());
    if (!inactive) refresh();
  });
  refresh();
  return () => {
    live = false;
    motion?.remove();
    listener.remove();
    resume.remove();
  };
}
