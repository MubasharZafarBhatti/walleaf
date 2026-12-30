import { DeviceEventEmitter } from 'react-native';
import { motionAllowed, watchPower, feedback, preferences, saveOption } from '../features/device';
const mockSaveOption = jest.fn();
const mockFeedback = jest.fn();
jest.mock('react-native', () => ({
  // Expo's lazy fetch module also resolves its native logger during Jest cleanup.
  TurboModuleRegistry: jest.requireActual('react-native').TurboModuleRegistry,
  NativeModules: { WalleafDevice: {
    options: JSON.stringify({ theme: 'Midnight' }), batterySaver: true,
    save: (key:string,value:string) => mockSaveOption(key,value),
    powerState: async () => true, feedback: () => mockFeedback(),
  } },
  DeviceEventEmitter: { addListener: jest.fn() },
  AppState: { addEventListener: () => ({remove: jest.fn()}) },
}));

test('Battery Saver suppresses feedback and restores the saved preference', async () => {
  const remove = jest.fn();
  let change!: (saver: boolean) => void;
  (DeviceEventEmitter.addListener as jest.Mock).mockImplementation((_name, fn) => { change = fn; return { remove }; });
  const stop = watchPower();
  await Promise.resolve();
  expect(preferences().theme).toBe('Midnight');
  expect(motionAllowed()).toBe(false);
  feedback();
  expect(mockFeedback).not.toHaveBeenCalled();
  change(false);
  expect(motionAllowed()).toBe(true);
  await saveOption("motion","no");
  expect(motionAllowed()).toBe(false);
  await saveOption("motion","yes");
  feedback();
  change(true);
  feedback();
  expect(mockFeedback).toHaveBeenCalledTimes(1);
  expect(preferences().haptic).toBe('yes');
  await saveOption('collapsed','yes');
  expect(mockSaveOption).toHaveBeenCalledWith('collapsed','yes');
  expect(preferences().collapsed).toBe('yes');
  await saveOption('haptic','no');
  change(false);
  feedback();
  expect(mockFeedback).toHaveBeenCalledTimes(1);
  stop?.();
  expect(remove).toHaveBeenCalled();
});
