import * as SQLite from 'expo-sqlite';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CATEGORIES } from './finance';

// SQLite is the native source of truth; this key supports legacy AsyncStorage migration.
const STORAGE_KEY = 'myexpense.transactions.v1';
let databasePromise;

async function getDatabase() {
  // Reuse one database connection and initialize tables only when first requested.
  if (!databasePromise) {
    databasePromise = SQLite.openDatabaseAsync('myexpense.db');
  }
  const db = await databasePromise;
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS profiles (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY NOT NULL,
      profile_id TEXT NOT NULL,
      type TEXT NOT NULL,
      amount_in_cents INTEGER NOT NULL,
      description TEXT NOT NULL,
      category TEXT NOT NULL,
      date TEXT NOT NULL,
      FOREIGN KEY(profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );
  `);
  return db;
}

export async function loadProfiles() {
  // Profiles are ordered by creation time for stable selection-screen behavior.
  const db = await getDatabase();
  let profiles = await db.getAllAsync(
    'SELECT id, name FROM profiles ORDER BY created_at ASC',
  );

  if (profiles.length === 0) {
    // Migrate a pre-profile AsyncStorage list into a default profile once.
    const saved = await AsyncStorage.getItem(STORAGE_KEY);
    if (saved !== null) {
      try {
        const legacyTransactions = JSON.parse(saved);
        if (
          Array.isArray(legacyTransactions) &&
          !legacyTransactions.some((item) => !isTransaction(item))
        ) {
          const legacyProfile = await createProfile('My Profile');
          profiles = [legacyProfile];
          await saveTransactions(legacyProfile.id, legacyTransactions);
        }
      } catch {
        // Ignore invalid legacy data; the new SQLite store remains usable.
      }
      await AsyncStorage.removeItem(STORAGE_KEY);
    }
  }

  return profiles.map((profile) => ({
    id: profile.id,
    name: profile.name,
  }));
}

export async function createProfile(name) {
  // Enforce profile limits and basic identity rules before writing to SQLite.
  const db = await getDatabase();
  const existing = await db.getAllAsync(
    'SELECT id FROM profiles ORDER BY created_at ASC',
  );
  if (existing.length >= 4) {
    throw new Error('Maximum 4 profiles reached.');
  }

  const trimmedName = String(name ?? '').trim();
  if (!trimmedName) throw new Error('Enter a profile name.');
  if (trimmedName.length > 40) {
    throw new Error('Keep profile names under 40 characters.');
  }

  const duplicate = await db.getFirstAsync(
    'SELECT id FROM profiles WHERE lower(name) = lower(?)',
    [trimmedName],
  );
  if (duplicate) throw new Error('A profile with this name already exists.');

  const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  await db.runAsync(
    'INSERT INTO profiles (id, name, created_at) VALUES (?, ?, ?)',
    [id, trimmedName, Date.now()],
  );
  return { id, name: trimmedName };
}

export async function deleteProfile(profileId) {
  // Delete transactions explicitly before removing the profile row.
  if (!profileId) throw new Error('Select a profile to delete.');
  const db = await getDatabase();
  await db.runAsync('DELETE FROM transactions WHERE profile_id = ?', [profileId]);
  await db.runAsync('DELETE FROM profiles WHERE id = ?', [profileId]);
}

export async function loadTransactions(profileId) {
  // Return an empty list for no selection and newest dates first otherwise.
  if (!profileId) return [];
  const db = await getDatabase();
  const rows = await db.getAllAsync(
    `SELECT id, type, amount_in_cents, description, category, date
     FROM transactions
     WHERE profile_id = ?
     ORDER BY date DESC, rowid DESC`,
    [profileId],
  );
  return rows.map((row) => ({
    id: row.id,
    type: row.type,
    amountInCents: row.amount_in_cents,
    description: row.description,
    category: row.category,
    date: row.date,
  }));
}

export async function saveTransactions(profileId, transactions) {
  // Validate persistence shape, then replace the selected profile's transaction rows.
  if (!profileId) throw new Error('Select a profile first.');
  if (
    !Array.isArray(transactions) ||
    transactions.some((item) => !isTransaction(item))
  ) {
    throw new Error('Saved transactions contain invalid data.');
  }

  const db = await getDatabase();
  await db.runAsync('DELETE FROM transactions WHERE profile_id = ?', [profileId]);
  for (const transaction of transactions) {
    await db.runAsync(
      `INSERT INTO transactions
       (id, profile_id, type, amount_in_cents, description, category, date)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        transaction.id,
        profileId,
        transaction.type,
        transaction.amountInCents,
        transaction.description,
        transaction.category,
        transaction.date,
      ],
    );
  }
}

function isTransaction(item) {
  // Defensively validate legacy and restored records before storing or rendering them.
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
