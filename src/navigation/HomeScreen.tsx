import { SafeToSpend } from '../features/SafeToSpend';
import { barPercent, percentLabel } from '../utils/progress';
import { NextPayment, SearchButton } from './WorkspaceScreens';
import {
  AdaptiveText as Text,
  useDisplayScale,
} from '../components/AdaptiveText';
import { colors, spacing, tones, typography } from '../theme';
import { SplitIcon } from '../components/SplitIcon';
import { HomeSection } from '../features/HomeSection';
import {
  namedAccount,
  selectedSections,
  selectedShortcuts,
  homeAccounts,
  individual,
  iconsOnly,
} from '../features/homeOptions';
import {
  easeLayout,
  MotionView,
  useTravel,
  useOverlayMotion,
} from '../components/Motion';
import { saveOption, usePreferences } from '../features/device';
import { Ionicons } from '@expo/vector-icons';
import { AlertBell } from '../features/NotificationCentre';
import { PanelSelector } from '../features/HomeTools';
import { ReminderIntroduction } from '../components/ReminderControls';
import { activityIcon } from '../utils/icons';
import {
  Animated,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AppHeader,
  Card,
  EmptyState,
  ListRow,
  MoneyText,
  ProgressBar,
  Screen,
  SecondaryButton,
} from '../components/common';
import { useAppDialog } from '../components/dialogs/AppDialogProvider';
import { useAppData } from '../hooks/useAppData';
import { useCurrencyData } from '../hooks/useCurrencyInfo';
import { CurrencyProvider, CurrencySwitch } from '../components/CurrencyView';
import {
  activityOrderSetting,
  activitySubtitle,
  listActivity,
  type ActivityRow,
} from '../services/activity/ActivityService';
import { PressableScale } from '../components/PressableScale';
import {
  displayDate,
  displayFullDate,
  monthKey,
  todayLocal,
} from '../utils/date';
import { calculateAccountBalance } from '../services/finance/FinanceService';
import {
  getBudgetRemaining,
  getDailyAllowanceState,
  getMonthlyExpenseTotal,
} from '../services/budget/BudgetService';
import { useMoneyFormat, styles } from './screenShared';

export function getHomeGreeting(date = new Date()) {
  const hour = date.getHours();
  return hour >= 5 && hour < 12
    ? 'Good morning'
    : hour >= 12 && hour < 17
      ? 'Good afternoon'
      : 'Good evening';
}

export function getHomeGreetingCopy(date = new Date(), name?: string | null) {
  const greeting = getHomeGreeting(date);
  const cleanName = name?.trim();
  return {
    primary: cleanName ? `${greeting}, ${cleanName}` : greeting,
    secondary:
      greeting === 'Good morning'
        ? 'A fresh look at your finances.'
        : greeting === 'Good afternoon'
          ? 'Here’s how your day is looking.'
          : 'A quick look at today.',
  };
}

export function HomeScreen({ navigation, route }: any) {
  const {
    db,
    settings,
    transactions,
    entries,
    groups,
    currentDateKey = todayLocal(),
  } = useAppData();
  // The spending card shows one currency at a time; the switch appears only with several.
  const scoped = useCurrencyData();
  const fmtMoney = useMoneyFormat();
  const fmt = (amountMinor: number) => fmtMoney(amountMinor, scoped.currency);
  const [modal, setModal] = useState(false);
  const openAdd = route?.params?.openAdd;
  useEffect(() => {
    if (!openAdd) return;
    setModal(true);
    navigation.setParams({ openAdd: undefined });
  }, [navigation, openAdd]);
  useEffect(
    () => navigation.addListener?.('blur', () => setModal(false)),
    [navigation],
  );
  const {
    masked,
    quick,
    homeBalance,
    homeSection,
    collapsed: savedCollapse,
  } = usePreferences();
  const panels = selectedSections(homeSection);
  const [activePanel, choosePanel] = useState('');
  const section = panels.includes(activePanel) ? activePanel : panels[0];
  const { showDialog } = useAppDialog();
  const { height } = useWindowDimensions();
  // The disclosure responds immediately. Persist taps in order, so an older
  // Android preference write cannot overwrite a more recent choice.
  const [layout, setLayout] = useState(savedCollapse);
  const pendingLayout = useRef(Promise.resolve());
  const collapsed = layout === 'yes' || (layout !== 'no' && height < 680);
  const turn = useTravel(collapsed ? 1 : 0, 285, false);
  const [summaryHeight, measureSummary] = useState(0);
  const toggleSummary = () => {
    const next = collapsed ? 'no' : 'yes';
    setLayout(next);
    const write = pendingLayout.current
      .then(() => saveOption('collapsed', next))
      .catch(() => {
        if (pendingLayout.current === write) {
          showDialog({
            title: 'Could not save card layout',
            message: 'This change may reset when you reopen Walleaf.',
          });
        }
      });
    pendingLayout.current = write;
  };
  const buttons = [
    { route: 'Add', label: 'Add', icon: 'add' },
    { route: 'Split', label: 'Split', icon: null },
    ...selectedShortcuts(quick),
  ] as const;
  const { width } = useWindowDimensions();
  const fontScale = useDisplayScale();
  const compactActions = iconsOnly(buttons.length, width, fontScale);
  const { accounts = [] } = useAppData();
  const included = useMemo(
    () => homeAccounts(accounts, homeBalance, scoped.currency),
    [accounts, homeBalance, scoped.currency],
  );
  const balances = useMemo(
    () =>
      included.map((a) => ({
        id: a.id,
        name: a.name,
        amount: calculateAccountBalance(a, scoped.transactions, scoped.entries),
      })),
    [included, scoped],
  );
  const separate =
    balances.length === 1 ? namedAccount(homeBalance) : individual(homeBalance);
  const hidden = masked === 'yes';
  const showWeek = !hidden && section === 'week';
  const [viewport, setViewport] = useState(0);
  const [panelTop, setPanelTop] = useState(0);
  const [recent, setRecent] = useState<ActivityRow[]>([]);
  const [hasRecentSnapshot, setHasRecentSnapshot] = useState(false);
  const hasRecentSnapshotRef = useRef(false);
  const [recentError, setRecentError] = useState(false);
  const [recentLoading, setRecentLoading] = useState(true);
  const [recentRetry, setRecentRetry] = useState(0);
  const currentMonth = monthKey(currentDateKey);
  const spent = getMonthlyExpenseTotal(scoped.transactions, currentMonth);
  const totalBudget =
    scoped.budgets.find((b) => !b.category_id)?.amount_minor ?? 0;
  const usage = barPercent(spent, totalBudget);
  const allowance = getDailyAllowanceState(
    totalBudget || null,
    spent,
    currentMonth,
    currentDateKey,
  );
  const remaining =
    totalBudget <= 0
      ? 'No Spending Plan yet'
      : spent > totalBudget
        ? fmt(spent - totalBudget) + ' over'
        : fmt(getBudgetRemaining(totalBudget, spent)) + ' left';
  const recentLimit = 5;
  // Same saved order as the Transactions tab's sort button.
  const recentOrder = activityOrderSetting(settings?.activity_sort_order);
  const greeting = getHomeGreetingCopy(new Date(), settings?.user_name);
  useEffect(() => {
    if (!db || section !== 'recent') return;
    let active = true;
    if (!hasRecentSnapshotRef.current) setRecentLoading(true);
    setRecentError(false);
    listActivity(db, {
      type: 'ALL',
      range: 'ALL',
      limit: recentLimit,
      order: recentOrder,
    })
      .then((rows) => {
        if (active) {
          setRecent(rows);
          hasRecentSnapshotRef.current = true;
          setHasRecentSnapshot(true);
        }
      })
      .catch(() => {
        if (active) setRecentError(true);
      })
      .finally(() => {
        if (active) setRecentLoading(false);
      });
    return () => {
      active = false;
    };
  }, [
    db,
    transactions,
    entries,
    groups,
    recentLimit,
    recentRetry,
    recentOrder,
    section,
  ]);
  // Share this row between the balance and budget-only layouts. Keep both
  // actions outside the clipped animation so they move together while resizing.
  const remainingRow = (
    <View
      style={[
        styles.rowBetween,
        { alignItems: 'center', flexWrap: 'wrap', columnGap: 8 },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityHint="Open spending plan"
        onPress={() => navigation.navigate('Budget')}
        style={{ minHeight: 40, maxWidth: '100%', justifyContent: 'center' }}
      >
        <Text
          style={{
            fontSize: 15,
            fontWeight: '600',
            color:
              totalBudget && spent > totalBudget
                ? colors.negative
                : colors.text,
          }}
        >
          {remaining}
        </Text>
      </Pressable>
      <SafeToSpend
        scoped={scoped}
        today={currentDateKey}
        fmt={fmt}
        adjust={() =>
          navigation.navigate('HomeToolSettings', {
            currency: scoped.currency,
            section: 'safe',
          })
        }
      />
    </View>
  );
  return (
    <Screen>
      <ScrollView
        onLayout={(event) => setViewport(event.nativeEvent.layout.height)}
        showsVerticalScrollIndicator={false}
        style={{ flex: 1 }}
        contentContainerStyle={{
          width: '100%',
          maxWidth: 560,
          alignSelf: 'center',
          paddingBottom: showWeek ? 0 : 24,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <AppHeader
          title={greeting.primary}
          subtitle={displayFullDate(currentDateKey)}
          action={
            <View
              style={{
                flexDirection: 'row',
                flexShrink: 0,
                alignItems: 'center',
              }}
            >
              <AlertBell open={() => navigation.navigate('AlertHistory')} />
              {balances.length || hidden ? (
                <Pressable
                  accessibilityRole="button"
                  android_ripple={{ color: colors.secondary, borderless: true, radius: 22 }}
                  accessibilityLabel={hidden ? 'Show amounts' : 'Hide amounts'}
                  onPress={() =>
                    void saveOption(
                      'masked',
                      hidden ? 'no' : 'yes',
                      hidden ? easeLayout : undefined,
                    )
                      .then(async () => {
                        if (db)
                          await (
                            await import('../services/notifications/NotificationService')
                          ).queueAppReminderReconciliation(db);
                      })
                      .catch(() =>
                        showDialog({ title: 'Could not save visibility' }),
                      )
                  }
                  style={{
                    width: 48,
                    height: 48,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Ionicons
                    allowFontScaling={false}
                    name={hidden ? 'eye-off-outline' : 'eye-outline'}
                    color={colors.primary}
                    size={22}
                  />
                </Pressable>
              ) : null}
              <SearchButton navigation={navigation} />
            </View>
          }
        />
        <ReminderIntroduction />
        <CurrencySwitch />
        <CurrencyProvider currency={scoped.currency}>
          <Card
            style={{
              paddingVertical: spacing.md,
              marginBottom: spacing.md,
            }}
          >
            <View style={[styles.rowBetween, { alignItems: 'center' }]}>
              <View style={{ flex: 1 }}>
                {!balances.length && !hidden && remainingRow}
                {balances.length > 0 && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityHint="Open accounts"
                    onPress={() => navigation.navigate('Accounts')}
                    style={{ minHeight: 40, justifyContent: 'center' }}
                  >
                    {!hidden && !separate && (
                      <Text style={styles.summaryCaption}>Account balance</Text>
                    )}
                    {hidden ? (
                      <Text style={styles.body}>••••</Text>
                    ) : (
                      <Animated.View
                        style={{
                          transformOrigin: 'left center',
                          transform: [
                            {
                              scale: turn.interpolate({
                                inputRange: [0, 1],
                                outputRange: [0.93, 1],
                              }),
                            },
                          ],
                        }}
                      >
                        <MotionView
                          trigger={balances.map((a) => a.amount).join(',')}
                        >
                          {separate ? (
                            balances.map((a) => (
                              <View
                                key={a.id}
                                style={[
                                  styles.rowBetween,
                                  { gap: 8, paddingVertical: 4 },
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.muted,
                                    { flex: 1, marginBottom: 0 },
                                  ]}
                                  numberOfLines={1}
                                >
                                  {a.name}
                                </Text>
                                <Text
                                  style={{
                                    color: colors.text,
                                    fontWeight: '600',
                                    maxWidth: '65%',
                                  }}
                                  adjustsFontSizeToFit
                                  numberOfLines={1}
                                >
                                  {fmt(a.amount)}
                                </Text>
                              </View>
                            ))
                          ) : (
                            <Text
                              adjustsFontSizeToFit
                              numberOfLines={1}
                              style={{
                                fontSize: typography.balance,
                                fontWeight: '600',
                                color: colors.text,
                              }}
                            >
                              {fmt(
                                balances.reduce((sum, a) => sum + a.amount, 0),
                              )}
                            </Text>
                          )}
                        </MotionView>
                      </Animated.View>
                    )}
                  </Pressable>
                )}
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Toggle spending summary"
                disabled={hidden}
                accessibilityState={{ expanded: !collapsed, disabled: hidden }}
                onPress={toggleSummary}
                style={({ pressed }) => ({
                  padding: 12,
                  borderRadius: 24,
                  backgroundColor: pressed ? tones.pressed : undefined,
                })}
              >
                {!hidden && (
                  <Animated.View
                    style={{
                      transform: [
                        {
                          rotate: turn.interpolate({
                            inputRange: [0, 1],
                            outputRange: ['0deg', '180deg'],
                          }),
                        },
                      ],
                    }}
                  >
                    <Ionicons
                      name="chevron-up"
                      color={colors.primary}
                      size={22}
                    />
                  </Animated.View>
                )}
              </Pressable>
            </View>
            {!hidden && (
              <>
                <Animated.View
                  testID="home-plan-clip"
                  pointerEvents={collapsed ? 'none' : 'auto'}
                  importantForAccessibility={
                    collapsed ? 'no-hide-descendants' : 'auto'
                  }
                  accessibilityElementsHidden={collapsed}
                  style={{
                    overflow: 'hidden',
                    height: summaryHeight
                      ? turn.interpolate({
                          inputRange: [0, 1],
                          outputRange: [summaryHeight, 0],
                        })
                      : collapsed
                        ? 0
                        : undefined,
                  }}
                >
                  <Animated.View
                    testID="home-plan-content"
                    onLayout={(e) => {
                      const size = e.nativeEvent.layout.height;
                      if (size > 0) measureSummary(size);
                    }}
                    style={[
                      {
                        flexShrink: 0,
                        opacity: turn.interpolate({
                          inputRange: [0, 0.85, 1],
                          outputRange: [1, 0.1, 0],
                        }),
                        transform: [
                          {
                            translateY: turn.interpolate({
                              inputRange: [0, 1],
                              outputRange: [0, -10],
                            }),
                          },
                        ],
                      },
                      (summaryHeight > 0 || collapsed) && {
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        right: 0,
                      },
                    ]}
                  >
                    <View style={styles.rowBetween}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={collapsed ? undefined : 'Spent'}
                        accessibilityValue={{ text: fmt(spent) }}
                        accessibilityHint="Open Insights"
                        onPress={() => navigation.navigate('Insights')}
                        style={styles.summaryTarget}
                      >
                        <Text style={styles.summaryCaption}>
                          {included.length > 0 &&
                          included.length <
                            accounts.filter(
                              (a) =>
                                !a.is_archived &&
                                a.currency === scoped.currency,
                            ).length
                            ? 'Spent · all accounts'
                            : 'Spent'}{' '}
                          ›
                        </Text>
                        <MoneyText amount={spent} />
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Open spending plan"
                        onPress={() => navigation.navigate('Budget')}
                        style={[
                          styles.summaryTarget,
                          { alignItems: 'flex-end' },
                        ]}
                      >
                        <Text style={styles.summaryCaption}>
                          Spending Plan ›
                        </Text>
                        <MoneyText amount={totalBudget} />
                      </Pressable>
                    </View>
                    <ProgressBar
                      value={usage}
                      over={totalBudget > 0 && spent > totalBudget}
                    />
                    {totalBudget > 0 && (
                      <View
                        style={[
                          styles.rowBetween,
                          { flexWrap: 'wrap', gap: 4 },
                        ]}
                      >
                        <Text style={styles.summaryCaption}>
                          {percentLabel(spent, totalBudget)} used
                        </Text>
                        {allowance.kind === 'available' && (
                          <Text style={styles.summaryCaption}>
                            Daily budget · {fmt(allowance.allowanceMinor)}
                          </Text>
                        )}
                      </View>
                    )}
                  </Animated.View>
                </Animated.View>
                {balances.length > 0 && remainingRow}
              </>
            )}
          </Card>
        </CurrencyProvider>
        <View style={styles.homeActions}>
          {buttons.map(({ route, label, icon }) => {
            const add = route === 'Add';
            return (
              <PressableScale
                key={route}
                accessibilityRole="button"
                accessibilityLabel={
                  add
                    ? 'Add transaction'
                    : route === 'Split'
                      ? 'Split an expense'
                      : label
                }
                onPress={() =>
                  add
                    ? setModal(true)
                    : route === 'Move'
                      ? navigation.navigate('TransactionForm', {
                          type: 'TRANSFER',
                        })
                      : navigation.navigate(route)
                }
                android_ripple={{
                  color: add ? colors.secondary : tones.pressed,
                }}
                containerStyle={styles.homeActionOuter}
                style={[
                  add ? styles.homeActionAdd : styles.homeActionSplit,
                  buttons.length === 2 && styles.homeActionPair,
                ]}
              >
                {icon ? (
                  <Ionicons
                    name={icon}
                    size={compactActions ? 24 : 20}
                    color={add ? colors.surface : tones.onPrimaryContainer}
                  />
                ) : (
                  <SplitIcon
                    size={compactActions ? 24 : 20}
                    color={tones.onPrimaryContainer}
                  />
                )}
                {!compactActions && (
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    style={[
                      add
                        ? styles.homeActionAddText
                        : styles.homeActionSplitText,
                      { flexShrink: 1 },
                    ]}
                  >
                    {label}
                  </Text>
                )}
              </PressableScale>
            );
          })}
        </View>
        {panels.length > 1 && (
          <PanelSelector
            panels={panels}
            active={section}
            select={choosePanel}
          />
        )}
        <MotionView
          trigger={panels.indexOf(section)}
          effect="slide"
          onLayout={(event) => setPanelTop(event.nativeEvent.layout.y)}
          style={
            showWeek
              ? { minHeight: Math.max(0, viewport - panelTop) }
              : undefined
          }
        >
          {section === 'recent' ? (
            <>
              <View style={styles.rowBetween}>
                <Text
                  style={[
                    styles.homeQuickTitle,
                    { marginTop: spacing.sm, marginBottom: spacing.sm },
                  ]}
                >
                  Recent Activity
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="View all activity"
                  onPress={() => navigation.navigate('Transactions')}
                  style={styles.homeActivityLink}
                >
                  <Text style={styles.homeActivityLinkText}>View all</Text>
                </Pressable>
              </View>
              {hidden ? (
                <EmptyState
                  title="Home amounts hidden"
                  subtitle="Tap the eye to show your balances and activity."
                />
              ) : !hasRecentSnapshot && recentLoading ? (
                <EmptyState title="Loading recent activity..." />
              ) : !hasRecentSnapshot && recentError ? (
                <>
                  <EmptyState
                    title="Recent activity is unavailable."
                    subtitle="Try again to see your latest activity."
                  />
                  <SecondaryButton
                    title="Retry recent activity"
                    onPress={() => setRecentRetry((value) => value + 1)}
                  />
                </>
              ) : recent.length ? (
                <>
                  {recent.map((activity) => (
                    <ListRow
                      key={activity.id}
                      preview
                      card
                      icon={activityIcon(activity).name}
                      iconTone={activityIcon(activity).tone}
                      title={activity.title}
                      onPress={() =>
                        navigation.navigate('ActivityDetail', {
                          kind: activity.kind,
                          sourceId: activity.source_id,
                        })
                      }
                      subtitle={activitySubtitle(
                        activity,
                        displayDate(activity.occurred_on),
                      )}
                      right={
                        <MoneyText
                          amount={
                            activity.source === 'REFUND'
                              ? -activity.amount_minor
                              : activity.amount_minor
                          }
                          currency={activity.currency}
                          type={
                            activity.source === 'REFUND'
                              ? 'positive'
                              : activity.type === 'EXPENSE'
                                ? 'negative'
                                : activity.type === 'INCOME'
                                  ? 'positive'
                                  : 'neutral'
                          }
                        />
                      }
                    />
                  ))}
                </>
              ) : (
                <EmptyState
                  title="No activity yet."
                  subtitle="Add an expense, income, People movement, or split to get started."
                />
              )}
              {hasRecentSnapshot && recentError ? (
                <View accessibilityRole="alert">
                  <Text style={styles.muted}>
                    Could not refresh recent activity. Showing the last update.
                  </Text>
                  <SecondaryButton
                    title="Retry recent activity"
                    onPress={() => setRecentRetry((value) => value + 1)}
                  />
                </View>
              ) : null}
            </>
          ) : section === 'none' ? null : hidden ? (
            <EmptyState
              title="Home amounts hidden"
              subtitle="Tap the eye to show your balances."
            />
          ) : (
            <HomeSection
              scoped={scoped}
              section={section}
              navigation={navigation}
              month={currentMonth}
              spent={spent}
            />
          )}
        </MotionView>
        {!hidden && <NextPayment navigation={navigation} />}
      </ScrollView>
      {modal && (
        <AddModal close={() => setModal(false)} navigation={navigation} />
      )}
    </Screen>
  );
}

function AddModal({ close, navigation }: any) {
  const [shown, setShown] = useState(false);
  const [height, measure] = useState(0);
  const { progress: slide, leave } = useOverlayMotion(
    shown && height > 0,
    320,
    235,
  );
  const dismiss = () => leave(close);
  const open = (type: string) =>
    leave(() => {
      close();
      navigation.navigate('TransactionForm', { type: type.toUpperCase() });
    });
  return (
    <Modal
      transparent
      visible
      onRequestClose={dismiss}
      animationType="none"
      onShow={() => setShown(true)}
    >
      <View style={[styles.overlay, { backgroundColor: 'transparent' }]}>
        <Animated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: styles.overlay.backgroundColor, opacity: slide },
          ]}
        />
        <Pressable
          accessibilityLabel="Close Add menu"
          style={StyleSheet.absoluteFill}
          onPress={dismiss}
        />
        <Animated.View
          onLayout={(e) => measure(e.nativeEvent.layout.height)}
          style={{
            opacity: slide.interpolate({
              inputRange: [0, 0.25, 1],
              outputRange: [0, 1, 1],
            }),
            transform: [
              {
                translateY: slide.interpolate({
                  inputRange: [0, 1],
                  outputRange: [height + spacing.xl, 0],
                }),
              },
            ],
          }}
        >
          <Card style={styles.sheet}>
            <ListRow
              icon="arrow-up-outline"
              iconTone="negative"
              title="Expense"
              onPress={() => open('Expense')}
            />
            <ListRow
              icon="arrow-down-outline"
              iconTone="positive"
              title="Income"
              onPress={() => open('Income')}
            />
          </Card>
        </Animated.View>
      </View>
    </Modal>
  );
}
