import test from 'node:test';
import assert from 'node:assert/strict';
// Test the public finance helpers rather than UI implementation details.
import {
  createTransaction,
  groupTransactionsByDate,
  summarizeExpensesByCategory,
  summarizeTransactions,
  transactionsForMonth,
  validateTransactionInput,
} from '../src/finance.js';

test('validates required fields, amount precision, categories, and calendar dates', () => {
  const input = {
    amount: '12.30',
    description: 'Weekly groceries',
    date: '2026-02-28',
    type: 'expense',
    category: 'Food',
  };
  assert.deepEqual(validateTransactionInput(input), {});
  assert.equal(
    validateTransactionInput({ ...input, amount: '12.345' }).amount,
    'Enter an amount greater than zero with up to 2 decimals.',
  );
  assert.ok(validateTransactionInput({ ...input, amount: '0' }).amount);
  assert.ok(
    validateTransactionInput({ ...input, amount: '90071992547409.92' }).amount,
  );
  assert.equal(
    validateTransactionInput({ ...input, date: '2026-02-30' }).date,
    'Enter a valid date in YYYY-MM-DD format.',
  );
  assert.ok(validateTransactionInput({ ...input, category: 'Salary' }).category);
  assert.ok(validateTransactionInput({ ...input, description: ' ' }).description);
});

test('creates cent-accurate transactions and summarizes income, expenses, and balance', () => {
  const transactions = [
    createTransaction(
      { amount: '100.10', description: 'Paycheck', date: '2026-06-01', type: 'income', category: 'Salary' },
      'income-1',
    ),
    createTransaction(
      { amount: '19.99', description: 'Lunch', date: '2026-06-02', type: 'expense', category: 'Food' },
      'expense-1',
    ),
    createTransaction(
      { amount: '10.11', description: 'Bus pass', date: '2026-06-02', type: 'expense', category: 'Transport' },
      'expense-2',
    ),
  ];

  assert.deepEqual(summarizeTransactions(transactions), {
    incomeInCents: 10010,
    expensesInCents: 3010,
    balanceInCents: 7000,
  });
  assert.deepEqual(summarizeExpensesByCategory(transactions), [
    { category: 'Food', amountInCents: 1999 },
    { category: 'Transport', amountInCents: 1011 },
  ]);
});

test('groups activity by date with local Today and Yesterday labels', () => {
  const transactions = [
    createTransaction(
      { amount: '12', description: 'Bus', date: '2026-06-10', type: 'expense', category: 'Transport' },
      'today-expense',
    ),
    createTransaction(
      { amount: '100', description: 'Paycheck', date: '2026-06-10', type: 'income', category: 'Salary' },
      'today-income',
    ),
    createTransaction(
      { amount: '8', description: 'Coffee', date: '2026-06-09', type: 'expense', category: 'Food' },
      'yesterday-expense',
    ),
  ];

  const groups = groupTransactionsByDate(transactions, new Date(2026, 5, 10, 12));
  assert.deepEqual(
    groups.map(({ label, netInCents }) => ({ label, netInCents })),
    [
      { label: 'Today', netInCents: 8800 },
      { label: 'Yesterday', netInCents: -800 },
    ],
  );
  assert.deepEqual(
    groups[0].transactions.map((transaction) => transaction.id),
    ['today-expense', 'today-income'],
  );
});

test('filters reports to the selected month without including income as spending', () => {
  const transactions = [
    createTransaction(
      { amount: '25', description: 'Rent', date: '2026-06-01', type: 'expense', category: 'Rent' },
      'june-rent',
    ),
    createTransaction(
      { amount: '80', description: 'Paycheck', date: '2026-06-15', type: 'income', category: 'Salary' },
      'june-pay',
    ),
    createTransaction(
      { amount: '9', description: 'Dinner', date: '2026-05-30', type: 'expense', category: 'Food' },
      'may-dinner',
    ),
  ];

  assert.deepEqual(
    transactionsForMonth(transactions, 2026, 5).map((transaction) => transaction.id),
    ['june-rent', 'june-pay'],
  );
  assert.deepEqual(
    summarizeExpensesByCategory(transactionsForMonth(transactions, 2026, 5)),
    [{ category: 'Rent', amountInCents: 2500 }],
  );
});
