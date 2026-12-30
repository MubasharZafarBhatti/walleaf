# Walleaf

Walleaf is an offline expense tracker for Android. Track spending across accounts, split bills with friends and settle up when the cash paid differs from the amount owed. Your records stay on your phone unless you export them.

Version 2.4.0 · Android build 29 · [Download the latest APK](https://github.com/MubasharZafarBhatti/walleaf/releases/latest) · [Change history](CHANGELOG.md)

## Getting started

1. Choose a currency and add your accounts. Set a default account or choose one each time you record a payment.
2. Tap **Add** for an expense or income. Tap **Split** to share a bill. Select everyone who paid, then choose who shared the cost.
3. Open **Activity** to check spending by day. Tap **Spent** on Home to explore a date range in Insights.

### Appearance

Choose **More → Settings → Appearance → Theme** to preview Sage, Ocean, Sand, Pine, Midnight or Amethyst. Sage is the default. Your selection applies to both Android widgets. In Activity, consecutive entries on the same day share a panel. The tab indicator follows taps and drags and stays still at rest.

### This week

- To add the Android widget, open **More → Settings → Home → Add This week widget** and confirm. You can also long-press an empty space on your phone’s home screen and choose **Widgets → Walleaf → This week**. The existing + Expense widget remains available.
- To show the chart inside Walleaf, choose **More → Settings → Home → Home sections → This week**. If three sections are selected, uncheck one first.
- The widget uses your main currency. The Home chart follows the currency switch. Each compares spending through today with the same weekdays last week, using your week start. Today is underlined. Refunds reduce spending on the day received. Red bars show days when refunds exceeded purchases. Tap the chart for the week’s activity.
- **Hide amounts** and **App lock** conceal the widget’s total, comparison and chart. The widget uses a private summary for up to 14 days. Android controls the timing of date changes while Walleaf is closed. Open Walleaf to refresh immediately.

### Home and reminders

- **More → Accounts → Account settings → Home balance** controls which accounts appear on the card. Tap the eye to hide amounts or the arrow to collapse the spending details.
- **More → Settings → Home** lets you choose extra shortcuts and up to three sections. Home starts with Add and Split above Today, Smart insights and Favourites. Today’s Summary starts with the opening balance and shows what changed during the day. Switch sections using the selector below the shortcuts.
- **More → Settings → Notifications** controls reminders, quiet hours and alert privacy. Android controls delivery times.
- **More → Settings → Appearance** controls optional transitions. Battery Saver also disables optional motion and touch feedback.

- The Home bell opens received and scheduled notifications. Opening the inbox clears the unread dot. Use the settings button there to manage reminders.
- **More → Spending Plan** opens monthly and category budgets. **Plan** contains upcoming payments and savings goals. The seven-day summary counts every active occurrence due in the selected currency. Overdue bills are shown separately.
- Open a manual transaction to duplicate it with today’s date. Review the details before saving. **More → Recently deleted** can undo manual expenses, income and transfers for 30 days.

## Refunds and Safe to spend

- Open a manual expense in Activity and choose **Record refund**. Choose the date the money arrived and enter the amount returned. The credit increases cash and reduces spending in that category on the refund date. Undo linked credits before editing or deleting a purchase.
- Expand the Home card and tap **Check safe to spend**. Adjust the selected accounts, separate reserve and payday as needed. Linked goal savings are included automatically. Only enter savings that you have set aside separately. The estimate deducts outstanding scheduled bills before payday and respects your remaining monthly budget. Expected income and unscheduled debts are excluded.
- The daily budget is the remaining plan divided by days left in the month. It can exceed the cash available per day.
- In the monthly report, expand **Cash change** to review the opening and closing balance and cash movements.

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

Export a backup before updating. Install version 2.4.0 over your existing installation to retain data and settings. If Android refuses the update, keep the existing app installed. Restore accepts format 2 files with schema 15. Keep earlier backups with their matching app version.

**More → Settings → Backups** offers optional local recovery copies. Keep the latest copy for each of 3, 7 or 14 days of use. They are unencrypted and stored in private app storage. Uninstalling clears them. Export a separate file to keep your records across reinstalls.

Device preferences are separate from financial backups. Password-protected exports require Android 8 or later. Keep the password somewhere safe. Plain JSON backups, PDF reports and CSV files contain readable financial information.

## Built with

Expo SDK 57, React Native 0.86, TypeScript, Expo SQLite, React Navigation and Jest.

The interface review used [Unslop by Damir Sokolovsky](https://github.com/heydamir/unslop), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## Run it

Install Node.js, JDK 17 and the Android SDK. From the project directory, run the following commands with an emulator or a development device connected.

```sh
npm ci
npx expo run:android
```

Expo prebuild generates the native Android project and applies the plugins in `plugins/`. Use a separate test device for locally signed builds. Expo Go lacks the native integration for reminders, app lock and the widget.

## Local release APK

From PowerShell, run `.\scripts\build-and-push.ps1 -BuildOnly` to save a versioned APK under `release` without connecting a phone. The script reads the Android version from `app.json` and checks it against `package.json`. Configure an upload key before publishing. The default local signing key is for testing.

## Checks

```sh
npm run typecheck
npm run lint
npm test
```
