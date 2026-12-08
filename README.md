

Overview

MyExpense Tracker is a dark-themed personal finance app for recording income and expenses, reviewing transaction history, and understanding monthly spending. Its dashboard uses high-contrast cards, green accents, and a category donut chart.

To use the app, tap the center plus button to add a transaction with an amount, description, date, and category. The dashboard then updates the available balance, total income, and total expenses. You can browse date-grouped transactions, search, or filter by income and expenses in the Transactions tab. The Budget tab presents this month's reports, including current-month totals and a category spending chart. The Profile tab provides summary cards that open transaction history and Budget, plus preference cards for storage and currency details.

I created this app to further my learning as a software engineer by building a complete, maintainable React Native app from start to finish. My focus was on practicing clean app structure, input validation, accurate cent-based financial calculations, and local persistence so data remains available after the app is closed and reopened.

Video Link

https://youtu.be/9ZQnDwTWGjg?si=ULz4fAv0eoNZmkjM

Development Environment

I developed this app using Expo SDK 58, React Native 0.88, and React 19, with JavaScript (ES modules).

*Tools and Libraries used:*
- *Framework:* Expo SDK 58, React Native 0.88, React 19
- *Language:* JavaScript (ES modules)
- *Local persistence:* `@react-native-async-storage/async-storage`
- *Safe areas:* `react-native-safe-area-context`
- *UI status bar:* React Native `StatusBar`
- *Chart:* React Native SVG for the spending chart
- *Testing:* http://Node.js built-in test runner

The app's entry point is `index.js`; screen components are in `App.js`; transaction validation and calculations are in `src/finance.js`; device storage is managed by `src/storage.js`.

*Features:*
- Record income and expenses with a required description, date, and category.
- Browse date-grouped transactions, search, or filter by income and expenses.
- Review lifetime income, expenses, and balance on the dashboard.
- See current-month totals and a category spending chart in Budget.
- Use Dashboard, Transactions, Budget, and Profile tabs with a central quick-add button.
- Profile summary cards open transaction history and Budget; preference cards respond with storage and currency details and adapt to narrow screens.
- Persist transactions locally with AsyncStorage.
- Validate positive amounts, two-decimal precision, descriptions, categories, and real calendar dates.

*Installation and Use:*

1. Install http://Node.js (20.19 or newer) and npm.
2. From the project folder, install dependencies:
   npm install
3. Start Expo:
   npx expo start
4. Open the project in Expo Go on a device, or use an Android emulator with Android Studio installed and press `a` in the Expo terminal.
5. Use the bottom tabs to open Dashboard, Transactions, Budget, or Profile. Tap the center plus button to add a transaction. Choose its type and category, enter an amount, description, and `YYYY-MM-DD` date, then save. Amounts are displayed in USD.

Run the finance logic tests with:
npm test
*Verification results:*
- `npm test` — 4 tests passed.
- `npx expo export --platform android` — Android JavaScript bundle exported successfully.
- `npx expo-doctor` — 20/20 checks passed.
- `npm audit --omit=dev` reports three moderate `minimatch` advisories in Expo's dependency tree. The suggested automatic fix would downgrade Expo across a breaking version change, so it was not applied.
- Android emulator/device launch and persistence-after-restart could not be tested because Android SDK tools and a device/emulator are not available in this environment.
- No screenshots were captured because an Android emulator or device was unavailable.

Useful Websites

- https://docs.expo.dev/
- https://reactnative.dev/docs/getting-started
- https://react-native-async-storage.github.io/async-storage/

Future Work

- Add transaction editing and deletion.
- Let users select a preferred currency.
- Add export and backup options for transaction data.

