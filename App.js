import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Finance helpers keep amount and summary calculations out of the UI components.
import {
  CATEGORIES,
  createTransaction,
  formatCurrency,
  summarizeExpensesByCategory,
  summarizeTransactions,
  groupTransactionsByDate,
  transactionsForMonth,
  validateTransactionInput,
} from './src/finance';

// Storage helpers isolate AsyncStorage access for profiles and transactions.
import {
  createProfile,
  deleteProfile,
  loadProfiles,
  loadTransactions,
  saveTransactions,
} from './src/storage';

// Theme palettes are rebuilt into styles whenever the user changes appearance.
const LIGHT_COLORS = {
  background: '#F4F6FB',
  surface: '#FFFFFF',
  surfaceRaised: '#F1F3F8',
  ink: '#17131F',
  muted: '#777A82',
  line: '#E8E9EE',
  accent: '#3D12A6',
  accentLight: '#EEE8FA',
  income: '#16A36A',
  incomeLight: '#E7F6EE',
  expense: '#E83A50',
  expenseLight: '#FFECEF',
  navy: '#3D12A6',
};
const DARK_COLORS = {
  background: '#11131F',
  surface: '#1B1E2D',
  surfaceRaised: '#242839',
  ink: '#F7F8FF',
  muted: '#A7AAC0',
  line: '#303449',
  accent: '#7C6BF2',
  accentLight: '#312B63',
  income: '#4DD8A1',
  incomeLight: '#203B34',
  expense: '#FF7A8B',
  expenseLight: '#4A2932',
  navy: '#5143B8',
};
let COLORS = LIGHT_COLORS;

// Chart segment colors cycle when there are more categories than entries here.
const CHART_COLORS = [
  '#22D783',
  '#52A7FF',
  '#FF9A4D',
  '#AA73FF',
  '#FF6477',
  '#42C7C0',
  '#E5C94A',
];

const CATEGORY_MARKS = {
  Salary: '💼',
  Freelance: '🧑‍💻',
  Investment: '📈',
  Gift: '🎁',
  Food: '🍽️',
  Transport: '🚌',
  Rent: '🏠',
  Shopping: '🛍️',
  Bills: '🧾',
  Health: '💊',
  Entertainment: '🎬',
  Other: '✨',
};

// Return a local YYYY-MM-DD value for native date inputs.
function todayAsInputDate() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function emptyForm() {
  return {
    amount: '',
    description: '',
    date: todayAsInputDate(),
    type: 'expense',
    category: 'Food',
  };
}

export default function App() {
  // The provider is the app-level wrapper for safe-area and theme consumers.
  return (
    <SafeAreaProvider>
      <TrackerApp />
    </SafeAreaProvider>
  );
}

function TrackerApp() {
  // State is divided between persisted app data and temporary UI/form state.
  const [transactions, setTransactions] = useState([]);
  const [profiles, setProfiles] = useState([]);
  const [activeProfile, setActiveProfile] = useState(null);
  const [themeMode, setThemeMode] = useState('light');
  const [profileName, setProfileName] = useState('');
  const [profileError, setProfileError] = useState('');
  const [profileToDelete, setProfileToDelete] = useState(null);
  const [screen, setScreen] = useState('profiles');
  const [filter, setFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchVisible, setSearchVisible] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    // Restore the saved appearance before the rest of the app is rendered.
    AsyncStorage.getItem('myexpense.theme.v1')
      .then((savedMode) => {
        if (savedMode === 'dark') {
          setThemeMode('dark');
          COLORS = DARK_COLORS;
          buildStyles();
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    // Load the profile list once on mount and whenever an explicit reload is requested.
    let active = true;
    setLoading(true);
    setLoadError('');
    loadProfiles()
      .then((savedProfiles) => {
        if (active) setProfiles(savedProfiles);
      })
      .catch((error) => {
        if (active) {
          setLoadError(error.message || 'Transactions could not be loaded.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [reloadKey]);

  useEffect(() => {
    // Switching profiles replaces the active transaction set with that profile's data.
    if (!activeProfile) return undefined;
    let active = true;
    setLoading(true);
    loadTransactions(activeProfile.id)
      .then((savedTransactions) => {
        if (active) setTransactions(savedTransactions);
      })
      .catch((error) => {
        if (active) setLoadError(error.message || 'Transactions could not be loaded.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activeProfile]);

  const totals = useMemo(
    // Memoized summaries avoid recalculating balances and category totals on every render.
    () => summarizeTransactions(transactions),
    [transactions],
  );
  const currentMonthTransactions = useMemo(() => {
    const now = new Date();
    return transactionsForMonth(
      transactions,
      now.getFullYear(),
      now.getMonth(),
    );
  }, [transactions]);
  const monthlyTotals = useMemo(
    () => summarizeTransactions(currentMonthTransactions),
    [currentMonthTransactions],
  );
  const categoryTotals = useMemo(
    () => summarizeExpensesByCategory(currentMonthTransactions),
    [currentMonthTransactions],
  );

  function openAddForm() {
    // A fresh form prevents validation errors or old values from leaking into new entries.
    setErrors({});
    setForm(emptyForm());
    setScreen('add');
  }

  async function addProfile() {
    setProfileError('');
    try {
      const profile = await createProfile(profileName);
      setProfiles((current) => [...current, profile]);
      setProfileName('');
    } catch (error) {
      setProfileError(error.message || 'Could not add profile.');
    }
  }

  async function removeProfile(profileId) {
    try {
      await deleteProfile(profileId);
      const remainingProfiles = profiles.filter((profile) => profile.id !== profileId);
      setProfiles(remainingProfiles);
      setProfileToDelete(null);
      if (activeProfile?.id === profileId) {
        setActiveProfile(null);
        setTransactions([]);
      }
    } catch (error) {
      Alert.alert('Could not delete profile', error.message || 'Please try again.');
    }
  }

  async function toggleTheme(nextMode) {
    // Update the in-memory palette immediately, then persist the preference.
    setThemeMode(nextMode);
    COLORS = nextMode === 'dark' ? DARK_COLORS : LIGHT_COLORS;
    buildStyles();
    try {
      await AsyncStorage.setItem('myexpense.theme.v1', nextMode);
    } catch {}
  }

  function selectProfile(profile) {
    // Clear stale transactions so the previous profile is not visible during loading.
    setActiveProfile(profile);
    setTransactions([]);
    setScreen('home');
  }

  function switchProfile() {
    setActiveProfile(null);
    setTransactions([]);
    setProfileName('');
    setProfileError('');
    setScreen('profiles');
  }

  async function submitTransaction() {
    // Validate first, then prepend the new entry for immediate list and balance updates.
    const validationErrors = validateTransactionInput(form);
    setErrors(validationErrors);
    if (Object.keys(validationErrors).length > 0) return;

    const transaction = createTransaction(form);
    const updatedTransactions = [transaction, ...transactions];
    setSaving(true);
    try {
      await saveTransactions(activeProfile.id, updatedTransactions);
      setTransactions(updatedTransactions);
      setScreen('home');
      setForm(emptyForm());
      setErrors({});
    } catch (error) {
      Alert.alert(
        'Could not save transaction',
        error.message || 'Please try again.',
      );
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    // Keep loading and error screens independent of profile and navigation state.
    return (
      <SafeAreaView style={styles.centered} edges={['top', 'bottom']}>
        <StatusBar barStyle="light-content" />
        <ActivityIndicator size="large" color={COLORS.accent} />
        <Text style={styles.loadingLabel}>Loading your transactions...</Text>
      </SafeAreaView>
    );
  }

  if (loadError) {
    return (
      <SafeAreaView style={styles.centered} edges={['top', 'bottom']}>
        <StatusBar barStyle="light-content" />
        <Text style={styles.errorTitle}>Your data could not be loaded</Text>
        <Text style={styles.errorCopy}>{loadError}</Text>
        <ActionButton
          label="Try again"
          onPress={() => setReloadKey((key) => key + 1)}
        />
      </SafeAreaView>
    );
  }

  return (
    // Render the active screen here; bottom navigation hides on setup and entry screens.
    <SafeAreaView style={styles.app} edges={['top', 'bottom']}>
      <StatusBar
        barStyle={
          screen === 'splash' ||
          screen === 'add' ||
          screen === 'activity' ||
          screen === 'reports' ||
          screen === 'profile'
            ? 'light-content'
            : 'dark-content'
        }
      />
      <View style={styles.page}>
        {screen === 'profiles' && (
          <ProfileSelectionScreen
            profiles={profiles}
            activeProfile={activeProfile}
            profileName={profileName}
            profileError={profileError}
            onDeleteProfile={removeProfile}
            profileToDelete={profileToDelete}
            onRequestDeleteProfile={setProfileToDelete}
            setProfileName={(value) => {
              setProfileName(value);
              setProfileError('');
            }}
            onAddProfile={addProfile}
            onSelectProfile={selectProfile}
          />
        )}
        {screen === 'splash' && <SplashScreen onStart={() => setScreen('home')} />}
        {screen === 'home' && (
          <HomeScreen
            transactions={transactions}
            totals={totals}
            monthlyTotals={monthlyTotals}
            categoryTotals={categoryTotals}
            activeProfile={activeProfile}
            onAdd={openAddForm}
            onShowActivity={() => setScreen('activity')}
            onShowProfile={() => setScreen('profile')}
          />
        )}
        {screen === 'activity' && (
          <ActivityScreen
            transactions={transactions}
            filter={filter}
            setFilter={setFilter}
            searchQuery={searchQuery}
            setSearchQuery={setSearchQuery}
            searchVisible={searchVisible}
            setSearchVisible={setSearchVisible}
            onAdd={openAddForm}
          />
        )}
        {screen === 'reports' && (
          <ReportsScreen
            monthlyTotals={monthlyTotals}
            categoryTotals={categoryTotals}
          />
        )}
        {screen === 'profile' && (
          <ProfileScreen
            transactions={transactions}
            totals={totals}
            onNavigate={setScreen}
            activeProfile={activeProfile}
            onSwitchProfile={switchProfile}
            themeMode={themeMode}
            onToggleTheme={toggleTheme}
          />
        )}
        {screen === 'add' && (
          <AddScreen
            form={form}
            errors={errors}
            saving={saving}
            setForm={setForm}
            onSubmit={submitTransaction}
            onCancel={() => {
              setErrors({});
              setScreen('home');
            }}
          />
        )}
      </View>
      {screen !== 'profiles' && screen !== 'splash' && screen !== 'add' ? (
        <BottomNavigation
          active={screen}
          onNavigate={setScreen}
          onAdd={openAddForm}
        />
      ) : null}
    </SafeAreaView>
  );
}

function ProfileSelectionScreen({
  profiles,
  activeProfile,
  profileName,
  profileError,
  setProfileName,
  onAddProfile,
  onSelectProfile,
  onDeleteProfile,
  profileToDelete,
  onRequestDeleteProfile,
}) {
  // Limit profile creation while preserving existing profiles for selection.
  const atMaximum = profiles.length >= 4;

  return (
    <ScrollView
      contentContainerStyle={styles.profileSelectionContent}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.profileSelectionHeader}>
        <Text style={styles.profileSelectionTitle}>MyExpense Tracker</Text>
        <Text style={styles.profileSelectionQuestion}>Who's using the app?</Text>
        <Text style={styles.profileSelectionSubtitle}>
          Select a profile or add a new one.
        </Text>
      </View>

      {profileToDelete ? (
        <View style={styles.profileDeleteConfirm}>
          <Text style={styles.profileDeleteConfirmTitle}>
            Delete {profileToDelete.name}?
          </Text>
          <Text style={styles.profileDeleteConfirmCopy}>
            This removes the profile and all of its transactions.
          </Text>
          <View style={styles.profileDeleteConfirmActions}>
            <Pressable
              onPress={() => onRequestDeleteProfile(null)}
              style={({ pressed }) => [
                styles.profileDeleteCancel,
                pressed && styles.profileDeleteButtonPressed,
              ]}
            >
              <Text style={styles.profileDeleteCancelText}>Cancel</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                onDeleteProfile(profileToDelete.id);
                onRequestDeleteProfile(null);
              }}
              style={({ pressed }) => [
                styles.profileDeleteConfirmButton,
                pressed && styles.profileDeleteButtonPressed,
              ]}
            >
              <Text style={styles.profileDeleteConfirmText}>Delete Profile</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      <View style={styles.profileList}>
        {profiles.map((profile) => {
          const selected = activeProfile?.id === profile.id;
          return (
            <View key={profile.id} style={styles.profileListItem}>
              <Pressable
                onPress={() => onSelectProfile(profile)}
                style={({ pressed }) => [
                  styles.profileListSelect,
                  pressed && styles.profileListSelectPressed,
                ]}
                accessibilityRole="button"
                accessibilityLabel={`Open ${profile.name}'s profile`}
              >
                <View style={styles.profileListAvatar}>
                  <Text style={styles.profileListAvatarText}>●</Text>
                </View>
                <Text style={styles.profileListName}>{profile.name}</Text>
                <Text style={selected ? styles.profileSelected : styles.profileListAction}>
                  {selected ? 'Selected' : 'Profile'}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => onRequestDeleteProfile(profile)}
                style={({ pressed }) => [
                  styles.profileDeleteButton,
                  pressed && styles.profileDeleteButtonPressed,
                ]}
                accessibilityRole="button"
                accessibilityLabel={`Delete ${profile.name}`}
              >
                <Text style={styles.profileDeleteText}>Delete</Text>
              </Pressable>
            </View>
          );
        })}
      </View>

      {atMaximum ? (
        <View style={styles.profileMaximum}>
          <Text style={styles.profileMaximumText}>
            Maximum 4 profiles reached.
          </Text>
        </View>
      ) : (
        <View style={styles.profileAddSection}>
          <Text style={styles.profileAddTitle}>Add Profile</Text>
          <TextInput
            value={profileName}
            onChangeText={setProfileName}
            placeholder="Enter profile name"
            placeholderTextColor="#AEB1BD"
            style={styles.profileNameInput}
            maxLength={40}
            accessibilityLabel="Profile name"
            returnKeyType="done"
            onSubmitEditing={onAddProfile}
          />
          {profileError ? (
            <Text style={styles.profileError}>{profileError}</Text>
          ) : null}
          <Pressable
            onPress={onAddProfile}
            style={({ pressed }) => [
              styles.profileAddButton,
              pressed && styles.profileAddButtonPressed,
            ]}
            accessibilityRole="button"
          >
            <Text style={styles.profileAddButtonText}>+ Add Profile</Text>
          </Pressable>
          <Text style={styles.profileLimitText}>Maximum 4 profiles</Text>
        </View>
      )}
    </ScrollView>
  );
}

function SplashScreen({ onStart }) {
  // The splash screen introduces the app before entering profile selection.
  return (
    <View style={styles.splashScreen}>
      <View style={styles.splashIcon}>
        <View style={styles.splashWallet}>
          <View style={styles.splashWalletCard} />
          <View style={styles.splashWalletFlap}>
            <View style={styles.splashWalletDot} />
          </View>
        </View>
      </View>
      <Text style={styles.splashTitle}>MyExpense</Text>
      <Text style={[styles.splashTitle, styles.splashTitleSecond]}>Tracker</Text>
      <Text style={styles.splashTagline}>Track · Manage · Save</Text>
      <View style={styles.splashBottom}>
        <Text style={styles.splashCopy}>Take control of your{'\n'}personal finances</Text>
        <Pressable
          onPress={onStart}
          style={styles.splashButton}
          accessibilityRole="button"
        >
          <Text style={styles.splashButtonText}>Get Started</Text>
        </Pressable>
      </View>
    </View>
  );
}

function HomeScreen({
  transactions,
  totals,
  monthlyTotals,
  categoryTotals,
  activeProfile,
  onAdd,
  onShowActivity,
  onShowProfile,
}) {
  // Aggregate cards and the recent list give a concise overview of account activity.
  return (
    <ScrollView
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.homeTopBar}>
        <Pressable
          onPress={onShowProfile}
          style={styles.headerIcon}
          accessibilityRole="button"
          accessibilityLabel="Open profile"
        >
          <Text style={styles.headerIconText}>☰</Text>
        </Pressable>
        <Text style={styles.brand}>
          {activeProfile?.name ? `${activeProfile.name}'s Tracker` : 'MyExpense Tracker'}
        </Text>
        <Pressable
          onPress={onShowActivity}
          style={styles.headerIcon}
          accessibilityRole="button"
          accessibilityLabel="View reports"
        >
          <Text style={styles.headerIconText}>▥</Text>
        </Pressable>
      </View>

      <View style={styles.balanceCard}>
        <View style={styles.balanceHeader}>
          <Text style={styles.balanceLabel}>Total Balance</Text>
          <Text style={styles.balancePeriod}>ALL TIME⌄</Text>
        </View>
        <Text style={styles.balanceAmount} numberOfLines={1} adjustsFontSizeToFit>
          {formatCurrency(totals.balanceInCents)}
        </Text>
        <View style={styles.balanceFooter}>
          <View style={styles.balanceTrend}>
            <Text style={styles.balanceTrendMark}>↗</Text>
            <Text style={styles.balanceHint}>Income less expenses</Text>
          </View>
          <View style={styles.balanceChartMark}>
            <Text style={styles.balanceChartText}>⌁</Text>
          </View>
        </View>
      </View>

      <View style={styles.summaryRow}>
        <SummaryTile
          label="Total Income"
          amount={monthlyTotals.incomeInCents}
          positive
          mark="↙"
        />
        <SummaryTile
          label="Total Expense"
          amount={monthlyTotals.expensesInCents}
          mark="↗"
        />
      </View>

      <View style={styles.sectionHeading}>
        <Text style={styles.sectionTitle}>Expense Overview</Text>
        <Text style={styles.monthTag}>THIS MONTH⌄</Text>
      </View>
      <View style={styles.overviewCard}>
        {categoryTotals.length === 0 ? (
          <Text style={styles.chartEmptyText}>
            No expenses this month yet.
          </Text>
        ) : (
          <View style={styles.overviewChartRow}>
            <DonutChart
              categoryTotals={categoryTotals}
              totalInCents={monthlyTotals.expensesInCents}
            />
            <View style={styles.chartLegend}>
              {categoryTotals.slice(0, 5).map((item, index) => (
                <View key={item.category} style={styles.chartLegendRow}>
                  <View
                    style={[
                      styles.chartLegendDot,
                      { backgroundColor: CHART_COLORS[index % CHART_COLORS.length] },
                    ]}
                  />
                  <Text style={styles.chartLegendName} numberOfLines={1}>
                    {item.category}
                  </Text>
                  <Text style={styles.chartLegendAmount}>
                    {formatCurrency(item.amountInCents)}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        )}
      </View>

      <View style={styles.sectionHeading}>
        <Text style={styles.sectionTitle}>Recent Transactions</Text>
        <Pressable onPress={onShowActivity} accessibilityRole="button">
          <Text style={styles.linkText}>See all</Text>
        </Pressable>
      </View>

      {transactions.length === 0 ? (
        <EmptyState
          mark="＋"
          title="Start with your first transaction"
          copy="Add income or an expense to see your balance and reports."
          actionLabel="Add transaction"
          onAction={onAdd}
        />
      ) : (
        <View style={styles.transactionCard}>
          {transactions.slice(0, 4).map((transaction) => (
            <TransactionRow key={transaction.id} transaction={transaction} />
          ))}
        </View>
      )}
      <Text style={styles.currencyNote}>Amounts shown in USD</Text>
    </ScrollView>
  );
}

function DonutChart({ categoryTotals, totalInCents }) {
  // SVG stroke segments are rotated from the top and partitioned by percentage.
  const radius = 52;
  const strokeWidth = 18;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <View style={styles.donutWrap}>
      <Svg width={132} height={132} viewBox="0 0 132 132">
        <Circle
          cx="66"
          cy="66"
          r={radius}
          stroke={COLORS.line}
          strokeWidth={strokeWidth}
          fill="none"
        />
        {categoryTotals.map(({ category, amountInCents }, index) => {
          const share = amountInCents / totalInCents;
          const segmentLength = Math.max(0, circumference * share - 3);
          const segment = (
            <Circle
              key={category}
              cx="66"
              cy="66"
              r={radius}
              stroke={CHART_COLORS[index % CHART_COLORS.length]}
              strokeWidth={strokeWidth}
              strokeDasharray={`${segmentLength} ${circumference - segmentLength}`}
              strokeDashoffset={-offset}
              strokeLinecap="butt"
              fill="none"
              rotation="-90"
              origin="66, 66"
            />
          );
          offset += circumference * share;
          return segment;
        })}
      </Svg>
      <View style={styles.donutCenter}>
        <Text style={styles.donutCenterLabel}>Total</Text>
        <Text style={styles.donutCenterValue} adjustsFontSizeToFit numberOfLines={1}>
          {formatCurrency(totalInCents)}
        </Text>
      </View>
    </View>
  );
}

function SummaryTile({ label, amount, positive, mark }) {
  const color = positive ? COLORS.income : COLORS.expense;
  const background = positive ? COLORS.incomeLight : COLORS.expenseLight;

  return (
    <View style={styles.summaryTile}>
      <View style={styles.summaryTileTop}>
        <View style={[styles.summaryMark, { backgroundColor: background }]}>
          <Text style={[styles.summaryMarkText, { color }]}>{mark}</Text>
        </View>
        <Text style={styles.summaryLabel}>{label}</Text>
      </View>
      <Text style={styles.summaryAmount}>{formatCurrency(amount)}</Text>
    </View>
  );
}

function ActivityScreen({
  transactions,
  filter,
  setFilter,
  searchQuery,
  setSearchQuery,
  searchVisible,
  setSearchVisible,
  onAdd,
}) {
  // Apply both the transaction-type filter and a case-insensitive text search.
  const searchTerm = searchQuery.trim().toLowerCase();
  const visibleTransactions = transactions.filter(
    (transaction) =>
      (filter === 'all' || transaction.type === filter) &&
      (!searchTerm ||
        transaction.description.toLowerCase().includes(searchTerm) ||
        transaction.category.toLowerCase().includes(searchTerm)),
  );
  const groups = groupTransactionsByDate(visibleTransactions);

  return (
    <ScrollView
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.activityHeading}>
        <View style={styles.purpleBack}>
          <Text style={styles.purpleBackText}>‹</Text>
        </View>
        <Text style={styles.purpleHeaderTitle}>Transaction History</Text>
        <Pressable
          onPress={() => {
            setSearchVisible((visible) => !visible);
            if (searchVisible) setSearchQuery('');
          }}
          style={styles.headerIcon}
          accessibilityRole="button"
          accessibilityLabel={searchVisible ? 'Close search' : 'Search transactions'}
        >
          <Text style={styles.headerIconText}>{searchVisible ? '×' : '⌕'}</Text>
        </Pressable>
      </View>
      {searchVisible ? (
        <TextInput
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder="Search description or category"
          placeholderTextColor={COLORS.muted}
          style={styles.searchInput}
          autoFocus
          accessibilityLabel="Search transactions"
        />
      ) : null}
      <View style={styles.filterRow}>
        {[
          ['all', 'All'],
          ['income', 'Income'],
          ['expense', 'Expenses'],
        ].map(([value, label]) => (
          <Pressable
            key={value}
            onPress={() => setFilter(value)}
            style={[
              styles.filterButton,
              filter === value && styles.filterButtonSelected,
            ]}
            accessibilityRole="button"
            accessibilityState={{ selected: filter === value }}
          >
            <Text
              style={[
                styles.filterText,
                filter === value && styles.filterTextSelected,
              ]}
            >
              {label}
            </Text>
          </Pressable>
        ))}
      </View>
      {visibleTransactions.length === 0 ? (
        <EmptyState
          mark="⌕"
          title={transactions.length === 0 ? 'No transactions yet' : 'Nothing here yet'}
          copy={
            transactions.length === 0
              ? 'Your saved activity will appear here.'
              : 'Try a different filter or search term.'
          }
        />
      ) : (
        groups.map((group) => (
          <View key={group.date} style={styles.activityGroup}>
            <View style={styles.activityGroupHeading}>
              <Text style={styles.activityGroupLabel}>{group.label}</Text>
              <Text
                style={[
                  styles.activityGroupTotal,
                  { color: group.netInCents >= 0 ? COLORS.income : COLORS.expense },
                ]}
              >
                {formatSignedAmount(group.netInCents)}
              </Text>
            </View>
            <View style={styles.transactionCard}>
              {group.transactions.map((transaction) => (
                <TransactionRow key={transaction.id} transaction={transaction} />
              ))}
            </View>
          </View>
        ))
      )}
      <ActionButton label="＋  Add Transaction" onPress={onAdd} />
    </ScrollView>
  );
}

function ReportsScreen({ monthlyTotals, categoryTotals }) {
  // Categories are already sorted by amount; the first entry is also the largest share.
  const monthLabel = new Intl.DateTimeFormat(undefined, {
    month: 'long',
    year: 'numeric',
  }).format(new Date());
  const largestCategory = categoryTotals[0]?.amountInCents ?? 0;

  return (
    <ScrollView
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
    >
      <ScreenHeading title="Budget" subtitle={`Monthly spending · ${monthLabel}`} />
      <View style={styles.reportTabs}>
        <View style={[styles.reportTab, styles.reportTabActive]}><Text style={styles.reportTabTextActive}>This Month</Text></View>
        <View style={styles.reportTab}><Text style={styles.reportTabText}>Last Month</Text></View>
        <View style={styles.reportTab}><Text style={styles.reportTabText}>This Year</Text></View>
      </View>
      <View style={styles.reportSummary}>
        <Text style={styles.reportEyebrow}>SPENDING THIS MONTH</Text>
        <Text style={styles.reportAmount}>
          {formatCurrency(monthlyTotals.expensesInCents)}
        </Text>
        {categoryTotals.length > 0 ? (
          <View style={styles.reportDonutRow}>
            <DonutChart
              categoryTotals={categoryTotals}
              totalInCents={monthlyTotals.expensesInCents}
            />
            <View style={styles.reportDonutSummary}>
              <Text style={styles.reportSmallLabel}>Across</Text>
              <Text style={styles.reportSmallAmount}>
                {categoryTotals.length} {categoryTotals.length === 1 ? 'category' : 'categories'}
              </Text>
            </View>
          </View>
        ) : null}
        <View style={styles.reportDivider} />
        <View style={styles.reportTotalsRow}>
          <View>
            <Text style={styles.reportSmallLabel}>Income</Text>
            <Text style={[styles.reportSmallAmount, { color: COLORS.income }]}>
              {formatCurrency(monthlyTotals.incomeInCents)}
            </Text>
          </View>
          <View>
            <Text style={styles.reportSmallLabel}>Net balance</Text>
            <Text style={styles.reportSmallAmount}>
              {formatCurrency(monthlyTotals.balanceInCents)}
            </Text>
          </View>
        </View>
      </View>

      <View style={styles.sectionHeading}>
        <Text style={styles.sectionTitle}>Spending by category</Text>
        <Text style={styles.monthTag}>THIS MONTH</Text>
      </View>
      {categoryTotals.length === 0 ? (
        <EmptyState
          mark="◔"
          title="No spending to report"
          copy="Add an expense this month and its category will show here."
        />
      ) : (
        <View style={styles.categoryCard}>
          {categoryTotals.map(({ category, amountInCents }, index) => {
            const share = amountInCents / monthlyTotals.expensesInCents;
            const barWidth =
              largestCategory > 0 ? amountInCents / largestCategory : 0;
            const categoryColor = CHART_COLORS[index % CHART_COLORS.length];
            return (
              <View key={category} style={styles.categoryItem}>
                <View style={styles.categoryTop}>
                  <View style={styles.categoryNameWrap}>
                    <View
                      style={[
                        styles.chartLegendDot,
                        { backgroundColor: categoryColor },
                      ]}
                    />
                    <Text style={styles.categoryName}>{category}</Text>
                  </View>
                  <View style={styles.categoryAmountWrap}>
                    <Text style={styles.categoryAmount}>
                      {formatCurrency(amountInCents)}
                    </Text>
                    <Text style={styles.categoryShare}>
                      {Math.round(share * 100)}%
                    </Text>
                  </View>
                </View>
                <View style={styles.progressTrack}>
                  <View
                    style={[
                      styles.progressFill,
                      { width: `${barWidth * 100}%`, backgroundColor: categoryColor },
                    ]}
                  />
                </View>
              </View>
            );
          })}
        </View>
      )}
      <Text style={styles.reportFootnote}>
        Reports use the transaction dates saved on this device.
      </Text>
    </ScrollView>
  );
}

function ProfileScreen({
  transactions,
  totals,
  onNavigate,
  activeProfile,
  onSwitchProfile,
  themeMode,
  onToggleTheme,
}) {
  return (
    <ScrollView
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.purpleScreenHeader}>
        <Pressable onPress={() => onNavigate('home')} style={styles.purpleBack}>
          <Text style={styles.purpleBackText}>‹</Text>
        </Pressable>
        <Text style={styles.purpleHeaderTitle}>Settings</Text>
        <View style={styles.purpleHeaderSpacer} />
      </View>
      <View style={styles.settingsCard}>
        <ProfileSetting
          mark="●"
          markStyle="profile"
          label="Current Profile"
          value={activeProfile?.name || 'No profile'}
          onPress={onSwitchProfile}
        />
        <ProfileSetting
          mark="●"
          markStyle="profile"
          label="Profile"
          value="Switch or delete profiles"
          onPress={onSwitchProfile}
        />
        <ProfileSetting
          mark="◆"
          markStyle="data"
          label="Data Management"
          value="Backup & restore data"
          onPress={() => Alert.alert('On-device storage', `${transactions.length} transactions are stored on this device.`)}
        />
        <ProfileSetting
          mark="i"
          markStyle="about"
          label="About"
          value="App version 1.0.0"
          onPress={() => Alert.alert('MyExpense Tracker', 'Version 1.0.0')}
        />
      </View>
      <View style={styles.themeSettingCard}>
        <View style={styles.themeSettingCopy}>
          <Text style={styles.themeSettingTitle}>Appearance</Text>
          <Text style={styles.themeSettingSubtitle}>
            {themeMode === 'dark' ? 'Dark mode' : 'Light mode'}
          </Text>
        </View>
        <Pressable
          onPress={() => onToggleTheme(themeMode === 'dark' ? 'light' : 'dark')}
          style={({ pressed }) => [
            styles.themeSwitch,
            themeMode === 'dark' && styles.themeSwitchDark,
            pressed && styles.themeSwitchPressed,
          ]}
          accessibilityRole="switch"
          accessibilityState={{ checked: themeMode === 'dark' }}
          accessibilityLabel="Toggle dark mode"
        >
          <View
            style={[
              styles.themeSwitchThumb,
              themeMode === 'dark' && styles.themeSwitchThumbDark,
            ]}
          />
        </Pressable>
      </View>
      <Pressable
        onPress={onSwitchProfile}
        style={styles.logoutButton}
        accessibilityRole="button"
      >
        <Text style={styles.logoutButtonText}>↪  Switch Profile</Text>
      </Pressable>
    </ScrollView>
  );
}

function ProfileSetting({ mark, markStyle, label, value, onPress }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.profileSettingRow,
        pressed && styles.profileCardPressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value}`}
    >
      <View style={[
        styles.profileSettingMark,
        markStyle === 'data' && styles.profileSettingMarkData,
        markStyle === 'about' && styles.profileSettingMarkAbout,
      ]}>
        <Text style={styles.profileSettingMarkText}>{mark}</Text>
      </View>
      <Text style={styles.profileSettingLabel}>{label}</Text>
      <Text style={styles.profileSettingValue} numberOfLines={1}>
        {value}
      </Text>
      <Text style={styles.profileSettingChevron}>›</Text>
    </Pressable>
  );
}

function AddScreen({ form, errors, saving, setForm, onSubmit, onCancel }) {
  // Categories depend on the selected transaction type.
  const categories = CATEGORIES[form.type];

  function updateField(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function changeType(type) {
    // Changing type also chooses a valid default category for that type.
    setForm((current) => ({
      ...current,
      type,
      category: CATEGORIES[type][0],
    }));
  }

  return (
    <KeyboardAvoidingView
      style={styles.addScreen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.addHeader}>
          <Pressable
            onPress={onCancel}
            style={styles.backButton}
            accessibilityRole="button"
            accessibilityLabel="Cancel and return"
          >
            <Text style={styles.backButtonText}>‹</Text>
          </Pressable>
          <Text style={styles.addHeaderTitle}>Add Transaction</Text>
          <View style={{ flex: 1 }} />
        </View>

        <Text style={styles.fieldLabel}>Transaction type</Text>
        <View style={styles.typeRow}>
          {[
            ['income', 'Income'],
            ['expense', 'Expense'],
          ].map(([type, label]) => (
            <Pressable
              key={type}
              onPress={() => changeType(type)}
              style={[
                styles.typeButton,
                form.type === type &&
                  (type === 'income'
                    ? styles.incomeTypeSelected
                    : styles.expenseTypeSelected),
              ]}
              accessibilityRole="button"
              accessibilityState={{ selected: form.type === type }}
            >
              <Text
                style={[
                  styles.typeText,
                  form.type === type && styles.typeTextSelected,
                ]}
              >
                {label}
              </Text>
            </Pressable>
          ))}
        </View>
        {errors.type ? <FieldError message={errors.type} /> : null}

        <Text style={styles.fieldLabel}>Amount *</Text>
        <View style={styles.inputWrap}>
          <Text style={styles.inputPrefix}>$</Text>
          <TextInput
            value={form.amount}
            onChangeText={(value) => updateField('amount', value)}
            placeholder="0.00"
            placeholderTextColor={COLORS.muted}
            keyboardType="decimal-pad"
            style={styles.amountInput}
            accessibilityLabel="Amount in US dollars"
          />
        </View>
        {errors.amount ? <FieldError message={errors.amount} /> : null}

        <Text style={styles.fieldLabel}>Description *</Text>
        <TextInput
          value={form.description}
          onChangeText={(value) => updateField('description', value)}
          placeholder="e.g. Groceries"
          placeholderTextColor={COLORS.muted}
          style={styles.textInput}
          maxLength={80}
          returnKeyType="done"
          accessibilityLabel="Transaction description"
        />
        {errors.description ? (
          <FieldError message={errors.description} />
        ) : null}

        <Text style={styles.fieldLabel}>Category *</Text>
        <View style={styles.chipWrap}>
          {categories.map((category) => (
            <Pressable
              key={category}
              onPress={() => updateField('category', category)}
              style={[
                styles.categoryChip,
                form.category === category && styles.categoryChipSelected,
              ]}
              accessibilityRole="button"
              accessibilityState={{ selected: form.category === category }}
            >
              <Text style={styles.chipEmoji}>
                {CATEGORY_MARKS[category] || '✨'}
              </Text>
              <Text
                style={[
                  styles.categoryChipText,
                  form.category === category && styles.categoryChipTextSelected,
                ]}
              >
                {category}
              </Text>
            </Pressable>
          ))}
        </View>
        {errors.category ? <FieldError message={errors.category} /> : null}

        <Text style={styles.fieldLabel}>Date</Text>
        <TextInput
          value={form.date}
          onChangeText={(value) => updateField('date', value)}
          placeholder="YYYY-MM-DD"
          placeholderTextColor={COLORS.muted}
          style={styles.textInput}
          maxLength={10}
          keyboardType="numbers-and-punctuation"
          accessibilityLabel="Transaction date in year-month-day format"
        />
        {errors.date ? <FieldError message={errors.date} /> : null}

        <ActionButton
          label={saving ? 'Saving...' : 'Add Transaction'}
          onPress={onSubmit}
          disabled={saving}
        />
        <Text style={styles.formNote}>Your transaction is saved on this device.</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function ScreenHeading({ title, subtitle }) {
  return (
    <View style={styles.purpleScreenHeader}>
      <View style={styles.purpleBack}>
        <Text style={styles.purpleBackText}>‹</Text>
      </View>
      <Text style={styles.purpleHeaderTitle}>{title === 'Budget' ? 'Spending Reports' : title}</Text>
      <View style={styles.purpleHeaderSpacer} />
    </View>
  );
}

function TransactionRow({ transaction }) {
  // Income and expense use the same row with transaction-specific styling and signs.
  const isIncome = transaction.type === 'income';
  return (
    <View style={styles.transactionRow}>
      <View
        style={[
          styles.transactionIcon,
          { backgroundColor: isIncome ? COLORS.incomeLight : COLORS.accentLight },
        ]}
      >
        <Text style={styles.transactionEmoji}>
          {CATEGORY_MARKS[transaction.category] || '✨'}
        </Text>
      </View>
      <View style={styles.transactionInfo}>
        <Text style={styles.transactionDescription} numberOfLines={1}>
          {transaction.description}
        </Text>
        <Text style={styles.transactionMeta}>
          {transaction.category} · {formatDate(transaction.date)}
        </Text>
      </View>
      <Text
        style={[
          styles.transactionAmount,
          { color: isIncome ? COLORS.income : COLORS.ink },
        ]}
      >
        {isIncome ? '+' : '−'}
        {formatCurrency(transaction.amountInCents)}
      </Text>
    </View>
  );
}

function EmptyState({ mark, title, copy, actionLabel, onAction }) {
  return (
    <View style={styles.emptyCard}>
      <View style={styles.emptyMark}>
        <Text style={styles.emptyMarkText}>{mark}</Text>
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyCopy}>{copy}</Text>
      {actionLabel ? (
        <Pressable onPress={onAction} style={styles.emptyAction}>
          <Text style={styles.emptyActionText}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function FieldError({ message }) {
  return <Text style={styles.fieldError}>{message}</Text>;
}

function ActionButton({ label, onPress, disabled = false }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.primaryButton,
        disabled && styles.buttonDisabled,
        pressed && styles.buttonPressed,
      ]}
      accessibilityRole="button"
    >
      <Text style={styles.primaryButtonText}>{label}</Text>
    </Pressable>
  );
}

function BottomNavigation({ active, onNavigate, onAdd }) {
  // Central tab definitions keep navigation labels, icons, and routing in one place.
  const tabs = [
    { key: 'home', label: 'Home', mark: '⌂' },
    { key: 'reports', label: 'Reports', mark: '▥' },
    { key: 'activity', label: 'History', mark: '≡' },
    { key: 'profile', label: 'Settings', mark: '⚙' },
  ];

  return (
    <View style={styles.bottomBar}>
      <NavItem
        tab={tabs[0]}
        active={active === tabs[0].key}
        onPress={() => onNavigate(tabs[0].key)}
      />
      <NavItem
        tab={tabs[1]}
        active={active === tabs[1].key}
        onPress={() => onNavigate(tabs[1].key)}
      />
      <NavItem
        tab={tabs[2]}
        active={active === tabs[2].key}
        onPress={() => onNavigate(tabs[2].key)}
      />
      <NavItem
        tab={tabs[3]}
        active={active === tabs[3].key}
        onPress={() => onNavigate(tabs[3].key)}
      />
    </View>
  );
}

function NavItem({ tab, active, onPress }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.navItem,
        pressed && styles.navItemPressed,
      ]}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
    >
      <Text style={[styles.navMark, active && styles.navMarkActive]}>
        {tab.mark}
      </Text>
      <Text style={[styles.navLabel, active && styles.navLabelActive]}>
        {tab.label}
      </Text>
    </Pressable>
  );
}

function formatDate(value) {
  // Constructing a local date avoids timezone shifts in YYYY-MM-DD values.
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatSignedAmount(amountInCents) {
  if (amountInCents === 0) return formatCurrency(0);
  return `${amountInCents > 0 ? '+' : '−'}${formatCurrency(Math.abs(amountInCents))}`;
}

let styles;
function buildStyles() {
  // Recreate styles after theme changes because styles reference the active palette.
  styles = StyleSheet.create({
  app: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  page: {
    flex: 1,
  },
  profileSelectionContent: {
    flexGrow: 1,
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 24,
    backgroundColor: COLORS.background,
  },
  profileSelectionHeader: {
    alignItems: 'center',
    marginBottom: 22,
  },
  profileSelectionTitle: {
    color: COLORS.ink,
    fontSize: 34,
    lineHeight: 40,
    fontWeight: '800',
  },
  profileSelectionQuestion: {
    color: COLORS.ink,
    fontSize: 22,
    fontWeight: '800',
    marginTop: 6,
  },
  profileSelectionSubtitle: {
    color: COLORS.muted,
    fontSize: 13,
    marginTop: 8,
  },
  profileList: {
    gap: 9,
  },
  profileListItem: {
    height: 58,
    borderRadius: 12,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surfaceRaised,
  },
  profileListSelect: {
    flex: 1,
    height: '100%',
    flexDirection: 'row',
    alignItems: 'center',
  },
  profileListSelectPressed: {
    opacity: 0.72,
  },
  profileListAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#A9AEFF',
  },
  profileListAvatarText: {
    color: '#A9AEFF',
    fontSize: 12,
  },
  profileListName: {
    flex: 1,
    color: COLORS.ink,
    fontSize: 15,
    fontWeight: '700',
    marginLeft: 10,
  },
  profileListAction: {
    color: '#00D1A5',
    fontSize: 12,
    fontWeight: '700',
  },
  profileSelected: {
    color: '#00D1A5',
    fontSize: 12,
    fontWeight: '700',
  },
  profileDeleteButton: {
    minWidth: 54,
    minHeight: 36,
    marginLeft: 8,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.expenseLight,
  },
  profileDeleteButtonPressed: {
    opacity: 0.7,
  },
  profileDeleteConfirm: {
    marginBottom: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.expense,
    backgroundColor: COLORS.expenseLight,
    padding: 14,
  },
  profileDeleteConfirmTitle: {
    color: COLORS.ink,
    fontSize: 16,
    fontWeight: '800',
  },
  profileDeleteConfirmCopy: {
    color: COLORS.muted,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 5,
  },
  profileDeleteConfirmActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },
  profileDeleteCancel: {
    flex: 1,
    height: 42,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.surface,
  },
  profileDeleteCancelText: {
    color: COLORS.ink,
    fontSize: 13,
    fontWeight: '700',
  },
  profileDeleteConfirmButton: {
    flex: 1,
    height: 42,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.expense,
  },
  profileDeleteConfirmText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight:'800',
  },
  profileDeleteText: {
    color: COLORS.expense,
    fontSize: 11,
    fontWeight: '800',
  },
  profileAddSection: {
    marginTop: 22,
  },
  profileAddTitle: {
    color: COLORS.ink,
    fontSize: 16,
    fontWeight: '800',
    marginBottom: 10,
  },
  profileNameInput: {
    height: 58,
    borderRadius: 12,
    paddingHorizontal: 16,
    backgroundColor: COLORS.surfaceRaised,
    color: COLORS.ink,
    fontSize: 15,
  },
  profileError: {
    color: '#FF9BAB',
    fontSize: 12,
    marginTop: 8,
  },
  profileAddButton: {
    height: 54,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#5143F5',
    marginTop: 14,
  },
  profileAddButtonText: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
  },
  profileAddButtonPressed: {
    opacity: 0.78,
    transform: [{ scale: 0.985 }],
  },
  profileLimitText: {
    color: '#AEB1BD',
    fontSize: 12,
    textAlign: 'center',
    marginTop: 12,
  },
  profileMaximum: {
    alignItems: 'center',
    marginTop: 30,
  },
  profileMaximumText: {
    color: '#AEB1BD',
    fontSize: 14,
  },
  splashScreen: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: '#5143B8',
    paddingTop: 105,
  },
  splashIcon: {
    width: 150,
    height: 150,
    alignItems: 'center',
    justifyContent: 'center',
  },
  splashWallet: {
    width: 118,
    height: 78,
    justifyContent: 'flex-end',
    backgroundColor: COLORS.surface,
    borderRadius: 7,
  },
  splashWalletCard: {
    position: 'absolute',
    width: 74,
    height: 48,
    left: 22,
    top: -26,
    borderRadius: 5,
    borderTopWidth: 8,
    borderTopColor: '#EAF0FF',
    backgroundColor: '#BDE5E8',
    transform: [{ rotate: '-20deg' }],
  },
  splashWalletFlap: {
    position: 'absolute',
    right: -2,
    top: 17,
    width: 58,
    height: 42,
    borderRadius: 21,
    borderWidth: 9,
    borderColor: '#FFFFFF',
    backgroundColor: '#5143B8',
  },
  splashWalletDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: COLORS.surface,
    position: 'absolute',
    left: 9,
    top: 8,
  },
  splashTitle: {
    color: '#FFFFFF',
    fontSize: 36,
    lineHeight: 40,
    fontWeight: '800',
  },
  splashTitleSecond: {
    marginTop: 0,
  },
  splashTagline: {
    color: '#CFCBFF',
    fontSize: 16,
    marginTop: 12,
  },
  splashBottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 56,
    alignItems: 'center',
  },
  splashCopy: {
    color: '#FFFFFF',
    fontSize: 17,
    lineHeight: 24,
    textAlign: 'center',
    marginBottom: 42,
  },
  splashButton: {
    width: '82%',
    height: 54,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  splashButtonText: {
    color: '#3D12A6',
    fontSize: 17,
    fontWeight: '800',
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'android' ? 12 : 8,
    paddingBottom: 28,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
    backgroundColor: COLORS.background,
  },
  loadingLabel: {
    marginTop: 14,
    color: COLORS.muted,
    fontSize: 14,
  },
  errorTitle: {
    color: COLORS.ink,
    fontSize: 20,
    fontWeight: '700',
    textAlign: 'center',
  },
  errorCopy: {
    color: COLORS.muted,
    lineHeight: 21,
    textAlign: 'center',
    marginTop: 10,
    marginBottom: 22,
  },
  homeTopBar: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 15,
    backgroundColor: COLORS.surface,
    marginHorizontal: -16,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.line,
  },
  headerIcon: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    backgroundColor: COLORS.surface,
  },
  headerIconText: {
    color: COLORS.accent,
    fontSize: 20,
    fontWeight: '600',
  },
  brand: {
    color: COLORS.ink,
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  brandAccent: {
    color: COLORS.accent,
  },
  balanceHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  balancePeriod: {
    color: '#D8D4FF',
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  balanceCard: {
    padding: 17,
    borderRadius: 12,
    backgroundColor: '#5143B8',
    borderWidth: 0,
    marginBottom: 11,
  },
  balanceLabel: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '500',
  },
  balanceAmount: {
    color: '#FFFFFF',
    fontSize: 31,
    fontWeight: '800',
    letterSpacing: -1,
    marginTop: 10,
  },
  balanceFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 11,
  },
  balanceTrend: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  balanceTrendMark: {
    color: COLORS.income,
    fontSize: 15,
    fontWeight: '800',
    marginRight: 6,
  },
  balanceHint: {
    color: '#D8D4FF',
    fontSize: 10,
  },
  balanceChartMark: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    backgroundColor: '#6D5BC9',
  },
  balanceChartText: {
    color: '#FFFFFF',
    fontSize: 21,
    fontWeight: '700',
  },
  summaryRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 18,
  },
  summaryTile: {
    flex: 1,
    padding: 10,
    borderRadius: 10,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.line,
  },
  summaryTileTop: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  summaryMark: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    marginRight: 7,
  },
  summaryMarkText: {
    fontSize: 14,
    fontWeight: '800',
  },
  summaryLabel: {
    color: COLORS.muted,
    fontSize: 10,
  },
  summaryAmount: {
    color: COLORS.ink,
    fontSize: 15,
    fontWeight: '700',
    marginTop: 10,
  },
  overviewCard: {
    padding: 11,
    borderRadius: 12,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.line,
    marginBottom: 20,
  },
  overviewChartRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  donutWrap: {
    width: 132,
    height: 132,
    alignItems: 'center',
    justifyContent: 'center',
  },
  donutCenter: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 27,
  },
  donutCenterLabel: {
    color: COLORS.muted,
    fontSize: 9,
    marginBottom: 3,
  },
  donutCenterValue: {
    color: COLORS.ink,
    fontSize: 12,
    fontWeight: '700',
  },
  chartLegend: {
    flex: 1,
    marginLeft: 7,
  },
  chartLegendRow: {
    minHeight: 22,
    flexDirection: 'row',
    alignItems: 'center',
  },
  chartLegendDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    marginRight: 6,
  },
  chartLegendName: {
    flex: 1,
    color: COLORS.ink,
    fontSize: 9,
  },
  chartLegendAmount: {
    color: COLORS.muted,
    fontSize: 8,
    marginLeft: 4,
  },
  chartEmptyText: {
    color: COLORS.muted,
    fontSize: 12,
    textAlign: 'center',
    paddingVertical: 28,
  },
  sectionHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 9,
  },
  sectionTitle: {
    color: COLORS.ink,
    fontSize: 17,
    fontWeight: '700',
  },
  linkText: {
    color: COLORS.accent,
    fontSize: 13,
    fontWeight: '700',
  },
  transactionCard: {
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.line,
  },
  transactionRow: {
    minHeight: 66,
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.line,
  },
  transactionIcon: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 18,
    marginRight: 9,
  },
  transactionEmoji: {
    fontSize: 18,
  },
  transactionInfo: {
    flex: 1,
    paddingRight: 8,
  },
  transactionDescription: {
    color: COLORS.ink,
    fontSize: 13,
    fontWeight: '700',
  },
  transactionMeta: {
    color: COLORS.muted,
    fontSize: 11,
    marginTop: 5,
  },
  transactionAmount: {
    fontSize: 12,
    fontWeight: '700',
  },
  currencyNote: {
    color: COLORS.muted,
    textAlign: 'center',
    fontSize: 11,
    marginTop: 16,
  },
  screenHeading: {
    marginBottom: 21,
  },
  purpleScreenHeader: {
    height: 68,
    marginHorizontal: -16,
    marginTop: -8,
    marginBottom: 16,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#5143B8',
  },
  purpleBack: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  purpleBackText: {
    color: '#FFFFFF',
    fontSize: 32,
    lineHeight: 34,
  },
  purpleHeaderTitle: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
    textAlign: 'center',
  },
  purpleHeaderSpacer: {
    width: 40,
  },
  activityHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: -16,
    marginTop: -8,
    marginBottom: 14,
    height: 68,
    paddingHorizontal: 12,
    backgroundColor: '#5143B8',
  },
  searchInput: {
    minHeight: 44,
    paddingHorizontal: 13,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.line,
    backgroundColor: COLORS.surface,
    color: COLORS.ink,
    fontSize: 12,
    marginBottom: 12,
  },
  activityGroup: {
    marginBottom: 15,
  },
  activityGroupHeading: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  activityGroupLabel: {
    color: COLORS.ink,
    fontSize: 11,
    fontWeight: '700',
  },
  activityGroupTotal: {
    fontSize: 11,
    fontWeight: '700',
  },
  pageTitle: {
    color: COLORS.ink,
    fontSize: 25,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  pageSubtitle: {
    color: COLORS.muted,
    fontSize: 13,
    marginTop: 5,
  },
  filterRow: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 14,
    backgroundColor: COLORS.surfaceRaised,
    marginBottom: 18,
  },
  filterButton: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: 11,
  },
  filterButtonSelected: {
    backgroundColor: COLORS.accent,
  },
  filterText: {
    color: COLORS.muted,
    fontSize: 12,
    fontWeight: '600',
  },
  filterTextSelected: {
    color: '#07120C',
  },
  reportSummary: {
    padding: 17,
    borderRadius: 18,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.line,
    marginBottom: 21,
  },
  reportTabs: {
    height: 42,
    flexDirection: 'row',
    alignItems: 'center',
    padding: 3,
    borderRadius: 18,
    backgroundColor: COLORS.surface,
    marginBottom: 12,
  },
  reportTab: {
    flex: 1,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reportTabActive: {
    borderRadius: 18,
    backgroundColor: '#5143B8',
  },
  reportTabText: {
    color: COLORS.ink,
    fontSize: 12,
  },
  reportTabTextActive: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  reportEyebrow: {
    color: '#C4CAD9',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  reportAmount: {
    color: COLORS.ink,
    fontSize: 28,
    fontWeight: '800',
    marginTop: 8,
  },
  reportDivider: {
    height: 1,
    backgroundColor: COLORS.line,
    marginVertical: 14,
  },
  reportDonutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 7,
  },
  reportDonutSummary: {
    marginLeft: 12,
  },
  reportTotalsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  reportSmallLabel: {
    color: COLORS.muted,
    fontSize: 11,
    marginBottom: 5,
  },
  reportSmallAmount: {
    color: COLORS.ink,
    fontSize: 16,
    fontWeight: '700',
  },
  monthTag: {
    color: COLORS.muted,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.7,
  },
  categoryCard: {
    paddingHorizontal: 16,
    paddingVertical: 3,
    borderRadius: 18,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.line,
  },
  categoryItem: {
    paddingVertical: 14,
  },
  categoryTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  categoryNameWrap: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  categoryName: {
    color: COLORS.ink,
    fontSize: 13,
    fontWeight: '600',
  },
  categoryAmountWrap: {
    alignItems: 'flex-end',
  },
  categoryAmount: {
    color: COLORS.ink,
    fontSize: 13,
    fontWeight: '700',
  },
  categoryShare: {
    color: COLORS.muted,
    fontSize: 10,
    marginTop: 3,
  },
  progressTrack: {
    height: 5,
    backgroundColor: COLORS.surfaceRaised,
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
    backgroundColor: COLORS.accent,
  },
  reportFootnote: {
    color: COLORS.muted,
    fontSize: 11,
    lineHeight: 17,
    textAlign: 'center',
    marginTop: 16,
  },
  profileCard: {
    alignItems: 'center',
    paddingVertical: 24,
    borderRadius: 18,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.line,
    marginBottom: 13,
  },
  profileAvatar: {
    width: 66,
    height: 66,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 24,
    backgroundColor: COLORS.accent,
    marginBottom: 12,
  },
  profileAvatarText: {
    color: '#07120C',
    fontSize: 28,
    fontWeight: '800',
  },
  profileName: {
    color: COLORS.ink,
    fontSize: 16,
    fontWeight: '700',
  },
  profileCaption: {
    color: COLORS.muted,
    fontSize: 11,
    marginTop: 5,
  },
  profileStats: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 23,
  },
  profileStatsCompact: {
    flexDirection: 'column',
    gap: 8,
  },
  profileStatCard: {
    flex: 1,
    minWidth: 0,
    minHeight: 92,
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.line,
  },
  profileCardPressed: {
    opacity: 0.72,
    backgroundColor: COLORS.surfaceRaised,
  },
  profileStatValue: {
    color: COLORS.ink,
    fontSize: 17,
    fontWeight: '700',
  },
  profileStatLabel: {
    color: COLORS.muted,
    fontSize: 10,
    marginTop: 5,
  },
  profileStatAction: {
    color: COLORS.accent,
    fontSize: 10,
    fontWeight: '700',
    marginTop: 9,
  },
  profileSettings: {
    paddingHorizontal: 12,
    borderRadius: 15,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.line,
    marginTop: 11,
  },
  settingsCard: {
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.line,
  },
  profileSettingRow: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.line,
  },
  profileSettingMark: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 17,
    backgroundColor: '#5143B8',
    marginRight: 9,
  },
  profileSettingMarkText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  profileSettingMarkData: {
    backgroundColor: '#5143B8',
  },
  profileSettingMarkAbout: {
    backgroundColor: '#5143B8',
  },
  profileSettingLabel: {
    flex: 1,
    minWidth: 52,
    color: COLORS.ink,
    fontSize: 11,
    fontWeight: '600',
  },
  profileSettingValue: {
    flexShrink: 1,
    color: COLORS.muted,
    fontSize: 9,
    textAlign: 'right',
    marginLeft: 6,
  },
  profileSettingChevron: {
    color: COLORS.muted,
    fontSize: 19,
    marginLeft: 7,
  },
  logoutButton: {
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    backgroundColor: '#FFB0B7',
    marginTop: 18,
  },
  logoutButtonText: {
    color: '#A91C2D',
    fontSize: 16,
    fontWeight: '800',
  },
  themeSettingCard: {
    minHeight: 68,
    marginTop: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.line,
    backgroundColor: COLORS.surface,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  themeSettingCopy: {
    flex: 1,
  },
  themeSettingTitle: {
    color: COLORS.ink,
    fontSize: 14,
    fontWeight: '700',
  },
  themeSettingSubtitle: {
    color: COLORS.muted,
    fontSize: 11,
    marginTop: 4,
  },
  themeSwitch: {
    width: 52,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#C9CCD8',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  themeSwitchDark: {
    backgroundColor: '#5143B8',
  },
  themeSwitchPressed: {
    opacity: 0.72,
  },
  themeSwitchThumb: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
  },
  themeSwitchThumbDark: {
    alignSelf: 'flex-end',
  },
  emptyCard: {
    alignItems: 'center',
    paddingHorizontal: 25,
    paddingVertical: 28,
    borderRadius: 18,
    backgroundColor: COLORS.surface,
  },
  emptyMark: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 17,
    backgroundColor: COLORS.accentLight,
    marginBottom: 13,
  },
  emptyMarkText: {
    color: COLORS.accent,
    fontSize: 22,
    fontWeight: '500',
  },
  emptyTitle: {
    color: COLORS.ink,
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
  },
  emptyCopy: {
    color: COLORS.muted,
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
    marginTop: 7,
  },
  emptyAction: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 11,
    backgroundColor: COLORS.accentLight,
    marginTop: 15,
  },
  emptyActionText: {
    color: COLORS.accent,
    fontSize: 12,
    fontWeight: '700',
  },
  addScreen: {
    flex: 1,
  },
  addHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 68,
    marginHorizontal: -16,
    marginTop: -8,
    marginBottom: 10,
    paddingHorizontal: 12,
    backgroundColor: '#5143B8',
  },
  addHeaderTitle: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
    textAlign: 'center',
  },
  backButton: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    backgroundColor: 'transparent',
    marginRight: 12,
  },
  backButtonText: {
    color: '#FFFFFF',
    fontSize: 31,
    lineHeight: 34,
    marginTop: -4,
  },
  fieldLabel: {
    color: COLORS.ink,
    fontSize: 13,
    fontWeight: '700',
    marginTop: 17,
    marginBottom: 9,
  },
  typeRow: {
    flexDirection: 'row',
    borderRadius: 12,
    backgroundColor: '#E6E4EF',
    padding: 3,
    gap: 0,
  },
  typeButton: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 11,
    borderWidth: 0,
    borderRadius: 10,
    backgroundColor: 'transparent',
  },
  incomeTypeSelected: {
    borderWidth: 0,
    backgroundColor: '#5143B8',
  },
  expenseTypeSelected: {
    borderWidth: 0,
    backgroundColor: '#5143B8',
  },
  typeText: {
    color: COLORS.muted,
    fontSize: 13,
    fontWeight: '600',
  },
  typeTextSelected: {
    color: '#FFFFFF',
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 15,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 13,
    backgroundColor: COLORS.surface,
  },
  inputPrefix: {
    color: COLORS.muted,
    fontSize: 18,
    marginRight: 8,
  },
  amountInput: {
    flex: 1,
    color: COLORS.ink,
    fontSize: 17,
    minHeight: 50,
    paddingVertical: 10,
  },
  textInput: {
    minHeight: 49,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 13,
    backgroundColor: COLORS.surface,
    color: COLORS.ink,
    fontSize: 13,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  categoryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 12,
    backgroundColor: COLORS.surface,
  },
  categoryChipSelected: {
    borderColor: '#5143B8',
    backgroundColor: '#F1EEFF',
  },
  chipEmoji: {
    fontSize: 13,
    marginRight: 6,
  },
  categoryChipText: {
    color: COLORS.muted,
    fontSize: 11,
    fontWeight: '600',
  },
  categoryChipTextSelected: {
    color: COLORS.accent,
  },
  fieldError: {
    color: COLORS.expense,
    fontSize: 11,
    marginTop: 6,
  },
  primaryButton: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 52,
    borderRadius: 12,
    backgroundColor: '#5143B8',
    marginTop: 23,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  buttonPressed: {
    opacity: 0.78,
    transform: [{ scale: 0.985 }],
  },
  formNote: {
    color: COLORS.muted,
    fontSize: 10,
    textAlign: 'center',
    marginTop: 10,
  },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    minHeight: 66,
    paddingHorizontal: 5,
    paddingTop: 7,
    paddingBottom: Platform.OS === 'ios' ? 10 : 6,
    borderTopWidth: 1,
    borderTopColor: COLORS.line,
    backgroundColor: COLORS.surface,
  },
  navItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navItemPressed: {
    opacity: 0.65,
  },
  navMark: {
    color: '#707977',
    fontSize: 18,
    lineHeight: 22,
  },
  navMarkActive: {
    color: COLORS.accent,
  },
  navLabel: {
    color: '#707977',
    fontSize: 8,
    fontWeight: '600',
    marginTop: 2,
    textAlign: 'center',
  },
  navLabelActive: {
    color: COLORS.accent,
  },
  navAdd: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 21,
    backgroundColor: COLORS.accent,
    marginHorizontal: 5,
    marginTop: -13,
  },
  navAddText: {
    color: '#07120C',
    fontSize: 26,
    lineHeight: 30,
  },
  });
}

buildStyles();
