export const CATEGORIES = {
  income: ['Salary', 'Freelance', 'Investment', 'Gift', 'Other'],
  expense: [
    'Food',
    'Transport',
    'Rent',
    'Shopping',
    'Bills',
    'Health',
    'Entertainment',
    'Other',
  ],
};

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const AMOUNT_PATTERN = /^\d+(?:\.\d{1,2})?$/;

export function validateTransactionInput(input) {
  const errors = {};
  const amountText = String(input.amount ?? '').trim();
  const description = String(input.description ?? '').trim();

  if (amountToCents(amountText) === null) {
    errors.amount = 'Enter an amount greater than zero with up to 2 decimals.';
  }
  if (!description) {
    errors.description = 'Enter a description.';
  } else if (description.length > 80) {
    errors.description = 'Keep the description under 80 characters.';
  }
  if (!DATE_PATTERN.test(input.date ?? '') || !isRealDate(input.date)) {
    errors.date = 'Enter a valid date in YYYY-MM-DD format.';
  }
  if (!['income', 'expense'].includes(input.type)) {
    errors.type = 'Choose income or expense.';
  }
  if (!CATEGORIES[input.type]?.includes(input.category)) {
    errors.category = 'Choose a category.';
  }

  return errors;
}

export function createTransaction(input, id = `${Date.now()}-${Math.random()}`) {
  const errors = validateTransactionInput(input);
  if (Object.keys(errors).length > 0) {
    throw new Error('Cannot create a transaction with invalid fields.');
  }

  const amountText = String(input.amount).trim();
  const description = String(input.description).trim();
  return {
    id,
    type: input.type,
    amountInCents: amountToCents(amountText),
    description,
    category: input.category,
    date: input.date,
  };
}

export function summarizeTransactions(transactions) {
  return transactions.reduce(
    (summary, transaction) => {
      if (transaction.type === 'income') {
        summary.incomeInCents += transaction.amountInCents;
      } else {
        summary.expensesInCents += transaction.amountInCents;
      }
      summary.balanceInCents =
        summary.incomeInCents - summary.expensesInCents;
      return summary;
    },
    { incomeInCents: 0, expensesInCents: 0, balanceInCents: 0 },
  );
}

export function summarizeExpensesByCategory(transactions) {
  const totals = new Map();
  for (const transaction of transactions) {
    if (transaction.type !== 'expense') continue;
    totals.set(
      transaction.category,
      (totals.get(transaction.category) ?? 0) + transaction.amountInCents,
    );
  }

  return [...totals.entries()]
    .map(([category, amountInCents]) => ({ category, amountInCents }))
    .sort((a, b) => b.amountInCents - a.amountInCents);
}

export function transactionsForMonth(transactions, year, month) {
  const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}-`;
  return transactions.filter((transaction) =>
    transaction.date.startsWith(monthPrefix),
  );
}

export function groupTransactionsByDate(
  transactions,
  referenceDate = new Date(),
) {
  const today = toDateKey(referenceDate);
  const yesterdayDate = new Date(referenceDate);
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  const yesterday = toDateKey(yesterdayDate);
  const groups = new Map();

  for (const transaction of [...transactions].sort((a, b) =>
    b.date.localeCompare(a.date),
  )) {
    let group = groups.get(transaction.date);
    if (!group) {
      group = {
        date: transaction.date,
        label:
          transaction.date === today
            ? 'Today'
            : transaction.date === yesterday
              ? 'Yesterday'
              : formatDateLabel(transaction.date),
        netInCents: 0,
        transactions: [],
      };
      groups.set(transaction.date, group);
    }

    group.netInCents +=
      transaction.type === 'income'
        ? transaction.amountInCents
        : -transaction.amountInCents;
    group.transactions.push(transaction);
  }

  return [...groups.values()];
}

export function formatCurrency(amountInCents) {
  return new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency: 'USD',
  }).format(amountInCents / 100);
}

function toDateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function formatDateLabel(value) {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString(undefined, {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

function isRealDate(value) {
  if (!DATE_PATTERN.test(value ?? '')) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return (
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
  );
}

function amountToCents(value) {
  if (!AMOUNT_PATTERN.test(value)) return null;
  const [whole, fraction = ''] = value.split('.');
  const cents = Number(`${whole}${fraction.padEnd(2, '0')}`);
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
}
