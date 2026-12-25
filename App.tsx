import { MotionView } from "./src/components/Motion";
import { FontScaleProvider } from './src/components/AdaptiveText';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Appearance, AppState } from 'react-native';
import * as SystemUI from 'expo-system-ui';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppDataProvider } from './src/hooks/useAppData';
import { AppNavigator } from './src/navigation/AppNavigator';
import { AppDialogProvider } from './src/components/dialogs/AppDialogProvider';
import { configureNotificationPresentation } from './src/services/notifications/NotificationService';
import { darkTheme } from './src/theme/palettes';
import { preferences, usePreferences, watchPower } from './src/features/device';
import { colors } from './src/theme';
import { holdStartupSplash } from './src/components/StartupSplash';

holdStartupSplash();
configureNotificationPresentation();
// Match Android system bars to the selected local palette.
export function reassertSageSystemUI() {
  const dark = darkTheme(preferences().theme);
  Appearance.setColorScheme(dark ? 'dark' : 'light');
  StatusBar.setHidden(false);
  StatusBar.setStyle(dark ? 'light' : 'dark');
  void SystemUI.setBackgroundColorAsync(colors.background).catch(() => {});
}
reassertSageSystemUI();

export default function App() {
  const { theme } = usePreferences();
  useEffect(watchPower, []);
  useEffect(() => {
    reassertSageSystemUI();
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active') reassertSageSystemUI();
    });
    return () => listener.remove();
  }, [theme]);
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.background }}>
      <SafeAreaProvider>
        <FontScaleProvider><AppDataProvider>
          <MotionView trigger={theme} style={{flex:1}}>
          <AppDialogProvider key={theme}>
            <AppNavigator />
            <StatusBar hidden={false} style={darkTheme(theme) ? "light" : "dark"} />
          </AppDialogProvider>
          </MotionView>
        </AppDataProvider></FontScaleProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
