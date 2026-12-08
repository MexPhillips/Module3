import AsyncStorage from '@react-native-async-storage/async-storage';
import { CATEGORIES } from './finance';

// Web storage uses one key for profiles and one for profile-to-transaction mappings.
const PROFILES_KEY = 'myexpense.profiles.v1';
const TRANSACTIONS_KEY = 'myexpense.transactions.by-profile.v1';
const LEGACY_KEY = 'myexpense.transactions.v1';

export async function loadProfiles() {
  // Recover legacy web data into a default profile when no profiles are saved.
  const savedProfiles = await AsyncStorage.getItem(PROFILES_KEY);
  let profiles = savedProfiles ? JSON.parse(savedProfiles) : [];
  if (!Array.isArray(profiles)) profiles = [];

  if (profiles.length === 0) {
    const legacy = await AsyncStorage.getItem(LEGACY_KEY);
    if (legacy) {
      try {
        const transactions = JSON.parse(legacy);
        if (
          Array.isArray(transactions) &&
          !transactions.some((item) => !isTransaction(item))
        ) {
          const profile = await createProfile('My Profile');
          profiles = [profile];
          await saveTransactions(profile.id, transactions);
        }
      } catch {
        // Ignore invalid legacy data.
      }
      await AsyncStorage.removeItem(LEGACY_KEY);
    }
  }
  return profiles;
}

export async function createProfile(name) {
  // Read-modify-write the profile list while enforcing limits and duplicate names.
  const savedProfiles = await AsyncStorage.getItem(PROFILES_KEY);
  const profiles = savedProfiles ? JSON.parse(savedProfiles) : [];
  if (!Array.isArray(profiles) || profiles.length >= 4) {
    throw new Error('Maximum 4 profiles reached.');
  }

  const trimmedName = String(name ?? '').trim();
  if (!trimmedName) throw new Error('Enter a profile name.');
  if (trimmedName.length > 40) {
    throw new Error('Keep profile names under 40 characters.');
  }
  if (profiles.some((profile) =>
    profile.name.toLowerCase() === trimmedName.toLowerCase(),
  )) {
    throw new Error('A profile with this name already exists.');
  }

  const profile = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    name: trimmedName,
  };
  await AsyncStorage.setItem(
    PROFILES_KEY,
    JSON.stringify([...profiles, profile]),
  );
  return profile;
}

export async function deleteProfile(profileId) {
  // Remove the profile and its entire transaction map entry.
  if (!profileId) throw new Error('Select a profile to delete.');
  const savedProfiles = await AsyncStorage.getItem(PROFILES_KEY);
  const profiles = savedProfiles ? JSON.parse(savedProfiles) : [];
  await AsyncStorage.setItem(
    PROFILES_KEY,
    JSON.stringify(profiles.filter((profile) => profile.id !== profileId)),
  );

  const savedTransactions = await AsyncStorage.getItem(TRANSACTIONS_KEY);
  const byProfile = savedTransactions ? JSON.parse(savedTransactions) : {};
  delete byProfile[profileId];
  await AsyncStorage.setItem(TRANSACTIONS_KEY, JSON.stringify(byProfile));
}

export async function loadTransactions(profileId) {
  // Validate loaded data before components receive it.
  if (!profileId) return [];
  const saved = await AsyncStorage.getItem(TRANSACTIONS_KEY);
  const byProfile = saved ? JSON.parse(saved) : {};
  const transactions = byProfile[profileId] ?? [];
  if (
    !Array.isArray(transactions) ||
    transactions.some((item) => !isTransaction(item))
  ) {
    throw new Error('Saved transactions contain invalid data.');
  }
  return transactions;
}

export async function saveTransactions(profileId, transactions) {
  // Replace only the selected profile's transactions within the shared web storage map.
  if (!profileId) throw new Error('Select a profile first.');
  if (
    !Array.isArray(transactions) ||
    transactions.some((item) => !isTransaction(item))
  ) {
    throw new Error('Saved transactions contain invalid data.');
  }
  const saved = await AsyncStorage.getItem(TRANSACTIONS_KEY);
  const byProfile = saved ? JSON.parse(saved) : {};
  byProfile[profileId] = transactions;
  await AsyncStorage.setItem(TRANSACTIONS_KEY, JSON.stringify(byProfile));
}

function isTransaction(item) {
  // Verify persisted fields because web storage values can be malformed or stale.
  return (
    item !== null &&
    typeof item === 'object' &&
    typeof item.id === 'string' &&
    ['income', 'expense'].includes(item.type) &&
    Number.isSafeInteger(item.amountInCents) &&
    item.amountInCents > 0 &&
    typeof item.description === 'string' &&
    typeof item.date === 'string' &&
    CATEGORIES[item.type].includes(item.category)
  );
}
