import { PlanScreen, DeletedScreen } from './WorkspaceScreens';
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
import { colors, spacing, typography } from '../theme';
import { HomeBalanceScreen } from '../features/HomeBalance';
import { weekRange } from '../features/week';
import { todayLocal } from '../utils/date';
import {
  feedback,
  preferences,
  usePreferences,
  useMotion,
  useThemeName,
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
import {
  createMaterialTopTabNavigator,
  type MaterialTopTabBarProps,
} from '@react-navigation/material-top-tabs';
import {
  createStackNavigator,
  type StackCardStyleInterpolator,
} from '@react-navigation/stack';
import { AppState, Easing, useWindowDimensions, View } from 'react-native';
import {
  startTransition,
  useEffect,
  useState,
  useSyncExternalStore,
} from 'react';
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

// Metro inlines release imports. Returning the screen from getComponent
// keeps unopened editors and reports out of Home's first render.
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
  const { reminder } = usePreferences();
  const saver = !useMotion();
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
          const navigation = nav.current;
          if (!navigation?.isReady()) return;
          if (action === 'add') {
            navigation.navigate('Tabs', {
              screen: 'Home',
              params: { openAdd: true },
            });
          } else if (action === 'split') {
            navigation.navigate('Split');
          } else if (action === 'people') {
            navigation.navigate('Tabs', { screen: 'People' });
          } else if (action === 'week' || action === 'week_rolling') {
            navigation.dispatch({
              type: 'PUSH',
              payload: {
                name: 'RangeActivity',
                params: {
                  ...weekRange(
                    todayLocal(),
                    settings.week_start,
                    action === 'week_rolling' ? 'rolling' : 'calendar',
                  ),
                  currency: settings.currency,
                },
              },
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
  }, [
    ready,
    introductionReady,
    settings?.setup_complete,
    settings?.week_start,
    settings?.currency,
    nav,
  ]);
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
              <Stack.Screen
                name="Onboarding"
                getComponent={() => OnboardingScreen}
              />
            ) : (
              <>
                <Stack.Screen name="Tabs" component={MainTabs} />
                <Stack.Screen
                  name="TransactionForm"
                  getComponent={() => TransactionFormScreen}
                />
                <Stack.Screen
                  name="PersonDetail"
                  getComponent={() => PersonDetailScreen}
                />
                <Stack.Screen
                  name="PersonEdit"
                  getComponent={() => PersonEditScreen}
                />
                <Stack.Screen
                  name="ActivityDetail"
                  getComponent={() => ActivityDetailScreen}
                />
                <Stack.Screen
                  name="GroupDetail"
                  getComponent={() => GroupDetailScreen}
                />
                <Stack.Screen
                  name="GroupMember"
                  getComponent={() => GroupMemberScreen}
                  getId={({ params }) =>
                    params && 'groupId' in params && 'identity' in params
                      ? `${String(params.groupId)}:${String(params.identity)}`
                      : undefined
                  }
                />
                <Stack.Screen
                  name="GroupEdit"
                  getComponent={() => GroupEditScreen}
                />
                <Stack.Screen
                  name="GroupReconcile"
                  getComponent={() => GroupReconcileScreen}
                />
                <Stack.Screen
                  name="GroupSettle"
                  getComponent={() => GroupSettleScreen}
                />
                <Stack.Screen
                  name="PersonEntryForm"
                  getComponent={() => PersonEntryFormScreen}
                />
                <Stack.Screen name="Split" getComponent={() => SplitScreen} />
                <Stack.Screen name="Goals" getComponent={() => GoalsScreen} />
                <Stack.Screen
                  name="RecentDeletes"
                  getComponent={() => DeletedScreen}
                />
                <Stack.Screen
                  name="Options"
                  getComponent={() => OptionsScreen}
                />
                <Stack.Screen
                  name="GoalDetail"
                  getComponent={() => GoalDetailScreen}
                />
                <Stack.Screen
                  name="Upcoming"
                  getComponent={() => UpcomingScreen}
                />
                <Stack.Screen
                  name="PlanSettings"
                  getComponent={() => PlanSettings}
                />
                <Stack.Screen
                  name="RangeActivity"
                  getComponent={() => ActivityListScreen}
                />
                <Stack.Screen
                  name="HomeBalance"
                  getComponent={() => HomeBalanceScreen}
                />
                <Stack.Screen
                  name="Accounts"
                  getComponent={() => AccountsScreen}
                />
                <Stack.Screen
                  name="AccountDetail"
                  getComponent={() => AccountDetailScreen}
                />
                <Stack.Screen
                  name="AccountEdit"
                  getComponent={() => AccountEditScreen}
                />
                <Stack.Screen
                  name="AccountAdjust"
                  getComponent={() => AccountAdjustScreen}
                />
                <Stack.Screen name="Budget" getComponent={() => BudgetScreen} />
                <Stack.Screen
                  name="Categories"
                  getComponent={() => CategoriesScreen}
                />
                <Stack.Screen
                  name="Planned"
                  getComponent={() => PlannedScreen}
                />
                <Stack.Screen
                  name="AddPlannedPayment"
                  getComponent={() => AddPlannedPaymentScreen}
                />
                <Stack.Screen
                  name="PlannedPaymentDetail"
                  getComponent={() => PlannedPaymentDetailScreen}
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
                  getComponent={() => SubscriptionsScreen}
                />
                <Stack.Screen
                  name="SubscriptionDetail"
                  getComponent={() => SubscriptionDetailScreen}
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
                  getComponent={() => AddSubscriptionScreen}
                />
                <Stack.Screen name="Report" getComponent={() => ReportScreen} />
                <Stack.Screen
                  name="Insights"
                  getComponent={() => InsightsScreen}
                />
                <Stack.Screen
                  name="AdjustmentHistory"
                  getComponent={() => AdjustmentHistoryScreen}
                />
                <Stack.Screen
                  name="InsightsCategoryDetail"
                  getComponent={() => InsightsCategoryDetailScreen}
                />
                <Stack.Screen
                  name="Notifications"
                  getComponent={() => NotificationCentre}
                />
                <Stack.Screen
                  name="AlertHistory"
                  getComponent={() => AlertHistory}
                />
                <Stack.Screen
                  name="AlertOptions"
                  getComponent={() => AlertOptionsScreen}
                />
                <Stack.Screen
                  name="HomeToolSettings"
                  getComponent={() => HomeToolSettings}
                />
                <Stack.Screen
                  name="Settings"
                  getComponent={() => SettingsScreen}
                />
                <Stack.Screen name="About" getComponent={() => AboutScreen} />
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

// These placeholders exist before the first jump, even when a pager travels
// over several scenes without ever focusing the intermediate routes.
function TabPlaceholder({ title }: { title: string }) {
  useThemeName();
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={{
        flex: 1,
        padding: spacing.lg,
        gap: spacing.md,
        backgroundColor: colors.background,
      }}
    >
      <Text
        style={{
          fontSize: typography.title,
          fontWeight: '600',
          marginVertical: spacing.sm,
        }}
      >
        {title}
      </Text>
      {[0, 1, 2].map((i) => (
        <View
          key={i}
          style={{
            backgroundColor: colors.surface,
            borderRadius: 16,
            padding: 16,
            gap: 10,
          }}
        >
          <View
            style={{
              height: 14,
              borderRadius: 7,
              backgroundColor: colors.border,
              width: i === 1 ? '52%' : '40%',
            }}
          />
          <View
            style={{
              height: 10,
              borderRadius: 5,
              backgroundColor: colors.border,
              width: i === 1 ? '68%' : '78%',
            }}
          />
        </View>
      ))}
    </View>
  );
}

const tabPlaceholder = (title: string) => ({
  lazyPlaceholder: () => <TabPlaceholder title={title} />,
});
const tabOptions = {
  activity: tabPlaceholder('Activity'),
  plan: tabPlaceholder('Plan'),
  people: tabPlaceholder('People'),
  more: tabPlaceholder('More'),
};

// Only the indicator subscribes to swipe boundaries. Gestures do not need
// to render the navigator or interrupt a native pager animation.
function createSwipeSignal() {
  let dragging = false;
  let resumeAt = 0;
  const listeners = new Set<() => void>();
  function set(next: boolean) {
    if (dragging === next) return;
    dragging = next;
    if (!next) resumeAt = performance.now() + 100;
    listeners.forEach((fn) => fn());
  }
  return {
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    read: () => dragging,
    busy: () => dragging || performance.now() < resumeAt,
    events: {
      tabPress: () => {
        resumeAt = performance.now() + 450;
        feedback();
      },
      swipeStart: () => set(true),
      swipeEnd: () => set(false),
    },
  };
}

function PagerBar({
  signal,
  ...props
}: MaterialTopTabBarProps & { signal: ReturnType<typeof createSwipeSignal> }) {
  const swiping = useSyncExternalStore(signal.subscribe, signal.read);
  return <GlassTabs {...props} swiping={swiping} />;
}

function MainTabs() {
  useThemeName();
  const saver = !useMotion();
  const [signal] = useState(createSwipeSignal);
  const [warm, setWarm] = useState(0);
  useEffect(() => {
    if (warm >= 4) return;
    let idle: number | undefined;
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      idle = requestIdleCallback(
        (deadline) => {
          if (
            signal.busy() ||
            (!deadline.didTimeout && deadline.timeRemaining() < 5)
          ) {
            timer = setTimeout(schedule, 120);
            return;
          }
          startTransition(() => setWarm(warm + 1));
        },
        { timeout: 900 },
      );
    };
    timer = setTimeout(schedule, warm === 0 ? 400 : 180);
    return () => {
      clearTimeout(timer);
      if (idle !== undefined) cancelIdleCallback(idle);
    };
  }, [warm, signal]);
  return (
    <TabSceneContext.Provider value={true}>
      <Tabs.Navigator
        tabBarPosition="bottom"
        tabBar={(props) => <PagerBar {...props} signal={signal} />}
        screenListeners={signal.events}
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
        <Tabs.Screen
          name="Transactions"
          getComponent={() => ActivityListScreen}
          options={{ ...tabOptions.activity, lazy: warm < 1 }}
        />
        <Tabs.Screen
          name="Plan"
          getComponent={() => PlanScreen}
          options={{ ...tabOptions.plan, lazy: warm < 2 }}
        />
        <Tabs.Screen
          name="People"
          getComponent={() => PeopleScreen}
          options={{ ...tabOptions.people, lazy: warm < 3 }}
        />
        <Tabs.Screen
          name="More"
          getComponent={() => MoreScreen}
          options={{ ...tabOptions.more, lazy: warm < 4 }}
        />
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
