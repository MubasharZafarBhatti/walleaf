# Walleaf

Walleaf is an offline expense tracker for Android. Track spending across accounts, split bills with friends and settle up when the cash paid differs from the amount owed. Your records stay on your phone unless you export them.

[Download Walleaf 2.0.5](https://github.com/MubasharZafarBhatti/walleaf/releases/tag/v2.0.5) · [Change history](CHANGELOG.md)

## Getting started

1. Choose a currency and add your accounts. Set a default account or choose one each time you record a payment.
2. Tap **Add** for an expense or income. Tap **Split** to share a bill. Select everyone who paid, then choose who shared the cost.
3. Open **Transactions** to check spending by day. Tap **Spent** on Home to explore a date range in Insights.

### Home and reminders

- **Accounts → Home balance** controls which accounts appear on the card. Tap the eye to hide amounts or the arrow to collapse the spending details.
- **More → Settings → Home sections** lets you choose up to three sections. Today’s Summary starts with the opening balance and shows what changed during the day. Switch sections using the selector below the shortcuts.
- **More → Settings → Notifications** controls reminders, quiet hours and alert privacy. Android controls delivery times.
- **More → Settings → Smooth animations** controls optional transitions. Battery Saver also disables optional motion and touch feedback.

## Features

- Expenses and income, with categories, search and filters
- Cash, bank and other accounts, with transfers between them
- A monthly spending plan that warns you before you overspend
- Savings goals
- People: money you lent or borrowed, and who owes whom
- Split bills, including group trips
- Subscriptions and planned payments, with reminders on the due date
- Charts of where your money goes
- Backup and restore to a file

## Settling a rounded payment

In People or a group's net settlement, enter the cash that changed hands. Choose **Settle in full and adjust difference** to close the debt. Check the preview and confirm. Receiving Rs. 640 against Rs. 642.50 clears the debt and adds Rs. 640 to the selected account. Activity shows the Rs. 2.50 difference.

Leave the option off for a partial payment. Adjusted settlements can be undone instead of edited and do not count toward income or spending. Export a backup before upgrading. Older app versions cannot open the new backup format.

## Adjustment History

Open **Insights → Settlement adjustments** for the selected date range. **View All Adjustments** shows all periods in the selected currency. Filter by year, month, person, account or adjustment type. Tap a row to open its original payment.

Positive differences mean you received extra or gave less. Negative differences mean you received less or gave extra. This read-only report uses the explicit settlement cash recorded since 1.4.0. It never infers adjustments from older payments or moves money a second time.

## Updating and backups

Export a backup before updating. Install the APK over your existing copy of Walleaf. If Android rejects the update, keep the installed app and check the signing certificate. Uninstalling can erase local records.

Device preferences are separate from financial backups. Password-protected exports require Android 8 or later. Keep the password somewhere safe. Plain JSON backups, PDF reports and CSV files contain readable financial information.

## Built with

Expo SDK 57, React Native 0.86, TypeScript, Expo SQLite, React Navigation and Jest.

## Run it

Install Node.js, JDK 17 and the Android SDK. From the project directory, run the following commands with an emulator or a development device connected.

```sh
npm ci
npx expo run:android
```

Expo prebuild generates the native Android project and applies the plugins in `plugins/`. Use a separate test device for locally signed builds. Expo Go lacks the native integration for reminders, app lock and the widget.

## Checks

```sh
npm run typecheck
npm run lint
npm test
```
