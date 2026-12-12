# Expense Tracker web and API

## Local setup

1. Copy `.env.example` to `.env.local`.
2. Replace the password placeholder in `MONGODB_URI` with your Atlas database password, URL-encoded. Keep `.env.local` out of source control.
3. Run `npm run dev`.
4. Open the site and create an account with email and a password of at least 10 characters. Sign in to the same account from the Android app.

The first registered account claims existing transactions that do not have an owner. New transactions are scoped to the account that received the notification. Passwords are stored as scrypt hashes. Browser sessions use HTTP-only cookies; mobile sessions are opaque tokens stored in Android SecureStore, and only their hashes are stored in MongoDB.

The dashboard summarizes current-month income and expenses, shows expense totals by category, and lets each account set a monthly limit per category. Expense categories are guessed on-device from notification keywords and can be corrected from the transaction list. Notifications without useful merchant text are filed under **Other / unclassified**. Budgets and category edits are account-scoped.

Set the API URL in the Expo app's `.env` file as `EXPO_PUBLIC_API_URL`. Use the deployed HTTPS URL or an HTTPS development tunnel reachable from the phone. The MongoDB URI remains on the server.

Account verification and password reset by email are not included yet.
