import {
  PlanScreen,
  GlobalSearchScreen,
  DeletedScreen,
} from './WorkspaceScreens';
import {
  OptionsScreen,
  MoreScreen,
  PlanSettings,
  SettingsScreen,
  AboutScreen,
} from './SettingsScreens';
import { AdaptiveText as Text } from '../components/AdaptiveText';
import { darkTheme } from '../theme/palettes';
import { ReportScreen } from '../features/ReportScreen';
import { UpcomingScreen, disableBackupReminder } from '../features/Preferences';
import { colors } from '../theme';
import { HomeBalanceScreen } from '../features/HomeBalance';
import { weekRange } from '../features/week';
import { todayLocal } from '../utils/date';
import {
  motionAllowed,
  feedback,
  preferences,
  usePreferences,
  device,
  markReady,
} from '../features/device';
import { useHideStartupSplash } from '../components/StartupSplash';
import { GlassTabs } from './GlassTabs';
import {
  AlertHistory,
  AlertOptionsScreen,
  NotificationCentre,
} from '../features/NotificationCentre';
import { HomeToolSettings } from '../features/HomeTools';
import { ReminderNavigationReady } from './ReminderNavigationContext';
import { useReminderNavigation } from '../hooks/useReminderNavigation';
import { DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { createMaterialTopTabNavigator } from '@react-navigation/material-top-tabs';
import {
  createStackNavigator,
  type StackCardStyleInterpolator,
} from '@react-navigation/stack';
import { AppState, Easing, useWindowDimensions, View } from 'react-native';
import { useEffect, useState } from 'react';
import {
  Card,
  LoadingScreen,
  PrimaryButton,
  Screen,
  TabSceneContext,
  SecondaryButton,
} from '../components/common';
import { useAppDialog } from '../components/dialogs/AppDialogProvider';
import { useAppData } from '../hooks/useAppData';
import { ActivityDetailScreen, ActivityListScreen } from './ActivityScreens';
import {
  AccountAdjustScreen,
  AccountDetailScreen,
  AccountEditScreen,
} from './AccountScreens';
import {
  GroupDetailScreen,
  GroupEditScreen,
  GroupMemberScreen,
  GroupReconcileScreen,
  GroupSettleScreen,
} from './GroupScreens';
import { SplitScreen } from './SplitScreen';
import { PlannedPaymentDetailScreen } from './PlannedPaymentScreens';
import { SubscriptionDetailScreen } from './SubscriptionScreens';
import { AdjustmentHistoryScreen } from './AdjustmentHistoryScreen';
import { InsightsScreen } from './InsightsScreen';
import { InsightsCategoryDetailScreen } from './InsightsCategoryDetailScreen';
import { GoalsScreen, GoalDetailScreen } from './GoalScreens';
import { OnboardingScreen } from './OnboardingScreen';
import { HomeScreen } from './HomeScreen';
import { TransactionFormScreen } from './TransactionFormScreen';
import { BudgetScreen } from './BudgetScreen';
import {
  PeopleScreen,
  PersonDetailScreen,
  PersonEditScreen,
  PersonEntryFormScreen,
} from './PeopleScreens';
import { AccountsScreen } from './AccountListScreen';
import { CategoriesScreen } from './CategoriesScreen';
import {
  SubscriptionsScreen,
  AddSubscriptionScreen,
  PlannedScreen,
  AddPlannedPaymentScreen,
} from './ScheduleScreens';
import { styles } from './screenShared';

const Stack = createStackNavigator();
const Tabs = createMaterialTopTabNavigator();
const navigationTheme = () => ({
  ...DefaultTheme,
  dark: darkTheme(preferences().theme),
  colors: {
    ...DefaultTheme.colors,
    background: colors.background,
    card: colors.background,
    primary: colors.primary,
    text: colors.text,
    border: colors.border,
  },
});
const pagerTransitionSpec = {
  animation: 'timing' as const,
  config: {
    duration: 220,
    easing: Easing.out(Easing.cubic),
  },
};
const pagerCardStyleInterpolator: StackCardStyleInterpolator = ({
  current,
  layouts,
}) => {
  // Only the incoming card travels. The previous screen stays in its original position.
  const translateX = current.progress.interpolate({
    inputRange: [0, 1],
    outputRange: [layouts.screen.width, 0],
    extrapolate: 'clamp',
  });
  return {
    cardStyle: {
      backgroundColor: colors.background,
      transform: [{ translateX }],
    },
  };
};
const staticCard: StackCardStyleInterpolator = () => ({});
const stackScreenOptions = {
  headerShown: false,
  gestureEnabled: true,
  gestureDirection: 'horizontal' as const,
  cardStyle: { backgroundColor: colors.background },
  cardStyleInterpolator: pagerCardStyleInterpolator,
  cardOverlayEnabled: false,
  cardShadowEnabled: false,
  transitionSpec: {
    open: pagerTransitionSpec,
    close: {
      ...pagerTransitionSpec,
      config: { duration: 175, easing: Easing.in(Easing.cubic) },
    },
  },
};
export function AppNavigator() {
  const prefs = usePreferences();
  const { reminder } = prefs;
  const saver = !motionAllowed(prefs);
  const {
    ready,
    settings,
    dataEpoch,
    restoreRefreshFailed,
    retryRestoreRefresh,
    resumeRefreshFailed,
    retryResumeRefresh,
  } = useAppData();
  const { showDialog } = useAppDialog();
  useEffect(() => {
    if (
      ready &&
      settings?.notifications_enabled === 'false' &&
      reminder === 'yes'
    ) {
      void disableBackupReminder().catch(() =>
        showDialog({
          title: 'Backup reminder',
          message:
            'Could not cancel the weekly reminder. Turn it off in Settings.',
        }),
      );
    }
  }, [ready, settings?.notifications_enabled, reminder, showDialog]);
  useEffect(() => {
    if (ready) markReady();
  }, [ready]);
  const {
    navigation: nav,
    navigationRef: reminderNavigationRef,
    introductionReady,
    onReady: onReminderNavigationReady,
  } = useReminderNavigation();
  const insets = useSafeAreaInsets();
  useEffect(() => {
    if (
      !device ||
      !introductionReady ||
      !ready ||
      settings?.setup_complete !== 'true'
    )
      return;
    const check = () => {
      if (!nav.current?.isReady()) return;
      void device
        ?.shortcut()
        .then((action) => {
          if (action === 'week' && nav.current?.isReady()) {
            nav.current.dispatch({
              type: 'PUSH',
              payload: {
                name: 'RangeActivity',
                params: {
                  ...weekRange(todayLocal(), settings.week_start),
                  currency: settings.currency,
                },
              },
            });
          }
          if (action === 'expense' && nav.current?.isReady()) {
            nav.current.dispatch({
              type: 'NAVIGATE',
              payload: { name: 'TransactionForm', params: { type: 'EXPENSE' } },
            });
          }
        })
        .catch(() => {});
    };
    const sub = AppState.addEventListener('change', (status) => {
      if (status === 'active') check();
    });
    check();
    return () => sub.remove();
  }, [ready, introductionReady, settings?.setup_complete, settings?.week_start, settings?.currency, nav]);
  useHideStartupSplash(restoreRefreshFailed || (ready && !!settings));
  if (restoreRefreshFailed)
    return (
      <Screen>
        <Card>
          <Text style={{ color: colors.text }}>
            Backup restored. Reload your data to continue.
          </Text>
          <PrimaryButton
            title="Retry Reload"
            onPress={() => {
              void retryRestoreRefresh().catch(() =>
                showDialog({
                  title: 'Unable to reload',
                  message:
                    'Your restored data is saved. Please try reloading again.',
                }),
              );
            }}
          />
        </Card>
      </Screen>
    );
  if (!ready || !settings) return <LoadingScreen />;
  return (
    <View style={styles.appRoot}>
      <ReminderNavigationReady.Provider value={introductionReady}>
        <NavigationContainer
          key={dataEpoch}
          ref={reminderNavigationRef}
          onReady={onReminderNavigationReady}
          theme={navigationTheme()}
        >
          <Stack.Navigator
            detachInactiveScreens={false}
            screenOptions={{
              ...stackScreenOptions,
              animation: saver ? 'none' : 'default',
              cardStyleInterpolator: saver
                ? staticCard
                : pagerCardStyleInterpolator,
              cardStyle: { backgroundColor: colors.background },
            }}
          >
            {settings.setup_complete !== 'true' ? (
              <Stack.Screen name="Onboarding" component={OnboardingScreen} />
            ) : (
              <>
                <Stack.Screen name="Tabs" component={MainTabs} />
                <Stack.Screen
                  name="TransactionForm"
                  component={TransactionFormScreen}
                />
                <Stack.Screen
                  name="PersonDetail"
                  component={PersonDetailScreen}
                />
                <Stack.Screen name="PersonEdit" component={PersonEditScreen} />
                <Stack.Screen
                  name="ActivityDetail"
                  component={ActivityDetailScreen}
                />
                <Stack.Screen
                  name="GroupDetail"
                  component={GroupDetailScreen}
                />
                <Stack.Screen
                  name="GroupMember"
                  component={GroupMemberScreen}
                  getId={({ params }) =>
                    params && 'groupId' in params && 'identity' in params
                      ? `${String(params.groupId)}:${String(params.identity)}`
                      : undefined
                  }
                />
                <Stack.Screen name="GroupEdit" component={GroupEditScreen} />
                <Stack.Screen
                  name="GroupReconcile"
                  component={GroupReconcileScreen}
                />
                <Stack.Screen
                  name="GroupSettle"
                  component={GroupSettleScreen}
                />
                <Stack.Screen
                  name="PersonEntryForm"
                  component={PersonEntryFormScreen}
                />
                <Stack.Screen name="Split" component={SplitScreen} />
                <Stack.Screen name="Goals" component={GoalsScreen} />
                <Stack.Screen
                  name="GlobalSearch"
                  component={GlobalSearchScreen}
                />
                <Stack.Screen name="RecentDeletes" component={DeletedScreen} />
                <Stack.Screen name="Options" component={OptionsScreen} />
                <Stack.Screen name="GoalDetail" component={GoalDetailScreen} />
                <Stack.Screen name="Upcoming" component={UpcomingScreen} />
                <Stack.Screen name="PlanSettings" component={PlanSettings} />
                <Stack.Screen
                  name="RangeActivity"
                  component={ActivityListScreen}
                />
                <Stack.Screen
                  name="HomeBalance"
                  component={HomeBalanceScreen}
                />
                <Stack.Screen name="Accounts" component={AccountsScreen} />
                <Stack.Screen
                  name="AccountDetail"
                  component={AccountDetailScreen}
                />
                <Stack.Screen
                  name="AccountEdit"
                  component={AccountEditScreen}
                />
                <Stack.Screen
                  name="AccountAdjust"
                  component={AccountAdjustScreen}
                />
                <Stack.Screen name="Budget" component={BudgetScreen} />
                <Stack.Screen name="Categories" component={CategoriesScreen} />
                <Stack.Screen name="Planned" component={PlannedScreen} />
                <Stack.Screen
                  name="AddPlannedPayment"
                  component={AddPlannedPaymentScreen}
                />
                <Stack.Screen
                  name="PlannedPaymentDetail"
                  component={PlannedPaymentDetailScreen}
                  getId={({ params }) =>
                    params &&
                    'plannedPaymentId' in params &&
                    typeof params.plannedPaymentId === 'string'
                      ? params.plannedPaymentId
                      : undefined
                  }
                />
                <Stack.Screen
                  name="Subscriptions"
                  component={SubscriptionsScreen}
                />
                <Stack.Screen
                  name="SubscriptionDetail"
                  component={SubscriptionDetailScreen}
                  getId={({ params }) =>
                    params &&
                    'subscriptionId' in params &&
                    typeof params.subscriptionId === 'string'
                      ? params.subscriptionId
                      : undefined
                  }
                />
                <Stack.Screen
                  name="AddSubscription"
                  component={AddSubscriptionScreen}
                />
                <Stack.Screen name="Report" component={ReportScreen} />
                <Stack.Screen name="Insights" component={InsightsScreen} />
                <Stack.Screen
                  name="AdjustmentHistory"
                  component={AdjustmentHistoryScreen}
                />
                <Stack.Screen
                  name="InsightsCategoryDetail"
                  component={InsightsCategoryDetailScreen}
                />
                <Stack.Screen
                  name="Notifications"
                  component={NotificationCentre}
                />
                <Stack.Screen name="AlertHistory" component={AlertHistory} />
                <Stack.Screen
                  name="AlertOptions"
                  component={AlertOptionsScreen}
                />
                <Stack.Screen
                  name="HomeToolSettings"
                  component={HomeToolSettings}
                />
                <Stack.Screen name="Settings" component={SettingsScreen} />
                <Stack.Screen name="About" component={AboutScreen} />
              </>
            )}
          </Stack.Navigator>
        </NavigationContainer>
      </ReminderNavigationReady.Provider>
      {resumeRefreshFailed ? (
        <View
          accessibilityRole="alert"
          style={[styles.resumeNotice, { bottom: 84 + insets.bottom }]}
        >
          <Text style={styles.resumeNoticeText}>
            Could not refresh current data.
          </Text>
          <SecondaryButton
            title="Retry refresh"
            onPress={() => {
              void retryResumeRefresh().catch(() =>
                showDialog({
                  title: 'Unable to refresh',
                  message: 'Your existing data is safe. Please try again.',
                }),
              );
            }}
          />
        </View>
      ) : null}
    </View>
  );
}

export const mainTabSceneStyle = {
  backgroundColor: colors.background,
  overflow: 'hidden' as const,
};

function MainTabs() {
  const [swiping, setSwiping] = useState(false);
  const saver = !motionAllowed(usePreferences());
  return (
    <TabSceneContext.Provider value={true}>
      <Tabs.Navigator
        tabBarPosition="bottom"
        tabBar={(props) => <GlassTabs {...props} swiping={swiping} />}
        screenListeners={{
          tabPress: feedback,
          swipeStart: () => setSwiping(true),
          swipeEnd: () => setSwiping(false),
        }}
        initialLayout={{ width: useWindowDimensions().width }}
        screenOptions={{
          swipeEnabled: true,
          animationEnabled: !saver,
          lazy: true,
          sceneStyle: {
            ...mainTabSceneStyle,
            backgroundColor: colors.background,
          },
        }}
      >
        <Tabs.Screen name="Home" component={HomeScreen} />
        <Tabs.Screen name="Transactions" component={ActivityListScreen} />
        <Tabs.Screen name="Plan" component={PlanScreen} />
        <Tabs.Screen name="People" component={PeopleScreen} />
        <Tabs.Screen name="More" component={MoreScreen} />
      </Tabs.Navigator>
    </TabSceneContext.Provider>
  );
}

export { GoalsScreen, GoalDetailScreen } from './GoalScreens';
export { getHomeGreeting, getHomeGreetingCopy, HomeScreen } from './HomeScreen';
export { TransactionFormScreen } from './TransactionFormScreen';
export { BudgetScreen } from './BudgetScreen';
export {
  PeopleScreen,
  PersonDetailScreen,
  PersonEditScreen,
  PersonEntryFormScreen,
} from './PeopleScreens';
export { AccountsScreen } from './AccountListScreen';
export { CategoriesScreen } from './CategoriesScreen';
export {
  SubscriptionsScreen,
  AddSubscriptionScreen,
  PlannedScreen,
  AddPlannedPaymentScreen,
} from './ScheduleScreens';
export { SettingsScreen, AboutScreen } from './SettingsScreens';
