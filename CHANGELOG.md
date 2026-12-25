# Walleaf change history

[2.0.5](https://github.com/MubasharZafarBhatti/walleaf/releases/tag/v2.0.5) is the first public release since 1.3.0. The entries in between describe development builds. Their changes are included in 2.0.5.

## 2.0.5

- Switching Transactions to **By Entry** made the daily headings disappear. Both sort orders now show the date on the left and spending on the right. If a day spans several pages, the amount covers the full day under the current filters.
- On smaller screens, the four split methods competed for space. Equal, Exact, Percentage and Shares now use equal-sized buttons that fit in one row or a two-by-two grid. Collector comes after **Add new person**.
- Returning from Split could leave Home blank. The previous screen now stays in place while the new screen slides over it.
- Added short transitions to Home, pickers, filters, progress bars and form feedback. **Settings → Smooth animations** turns them off. Battery Saver and Android’s reduced-motion setting take precedence.

## 2.0.4

Switches changed position abruptly. The thumb now slows down as it reaches either end. Battery Saver keeps the change instant.

## 2.0.3

- The calendar let you page through years of empty months. Navigation now follows the available history, with one extra month ahead. Tapping an entry opens its details directly, even for older transactions.
- Reading a busy day meant adding up individual expenses. Date-sorted transactions and date reports now show daily spending.
- New favourite expenses could start on Cash even when another account was the default. They now follow the account preference.
- A plan could show money as unallocated even after overspending. The wording now distinguishes the amount assigned to categories from the amount left to spend. Added help for Savings opportunities and enlarged the switches.

## 2.0.2

The Home scroll indicator ran alongside the activity cards. Hid the indicator and kept swipe scrolling.

## 2.0.1

- The balance and daily spending could tell different stories on days with transfers or repayments. Added a daily cash-flow breakdown to show what moved in and out.
- Fixed Home privacy after restarting the app. Tightened split validation and added checks to protect linked records when removing entries.
- Adjusted layouts for small screens and larger system text.

## 2.0.0

- Recent Activity repeated much of the Transactions tab. New installations now start with **Today’s Summary**, including the opening balance, spending by category and income when present. Saved Home choices carry over.
- Added a transaction report for a selected date range so a total in Insights can be checked against individual entries.
- Setup now asks for a currency and accounts. Choose a default account or select one for each transaction. New expenses and income require an explicit category.
- Replaced the separate single-payer and multiple-payer modes with one payer list. Contribution fields appear when several people pay.
- Moved account actions into the relevant account and grouped spending plan preferences with the plan.

## 1.9.1

A long greeting pushed the eye icon against the edge of the screen. The greeting now wraps when necessary and leaves space for both the bell and the eye.

## 1.9.0

- A single reminder preference gave little control over who or what prompted an alert. Added a notification centre with separate settings for money owed in either direction, bills, budgets, balances, expense check-ins and backups.
- Added quiet hours, grouped reminders and a schedule preview.
- Home previously showed just one chosen section. You can now pick up to three, put them in order and switch between them without stacking the cards.

## 1.8.0

The Split icon looked too much like People. Replaced it with a divided receipt. Tapping **Spent** now opens Insights. Made the Accounts shortcut and single-account label optional, and added alternatives to Recent Activity.

## 1.7.0

- A combined balance was misleading for people who kept some accounts separate. Home can show all accounts, selected accounts, individual amounts or no balance.
- Added optional shortcuts alongside Add and Split. The row switches to icons when space runs out.
- Made picker dismissal consistent, added touch feedback to bottom tabs and introduced a preview of scheduled reminders.

## 1.6.0

- Finding a payment in a long history took too much scrolling. Added search, month filters and history indexes. Eligible settlements can be undone with their audit details retained.
- Added six themes, a collapsible spending card, a Home privacy control and an Android widget that opens the app without showing balances.
- Added monthly reports, statement exports, app lock and optional password protection for backups.

## 1.5.0

Small settlement differences were only visible one payment at a time. Added **Adjustment History** with totals and filters by person, account, date and adjustment type. Fixed rows showing through the People header and reduced repeated balance calculations on long histories.

## 1.4.0

A rounded payment could leave a small debt open. **Settle in full and adjust difference** records the cash separately from the amount cleared. Receiving Rs. 640 against Rs. 642.50 closes the debt, credits Rs. 640 and records Rs. 2.50 received less. Partial payments remain available.

## 1.3.0

A group sometimes settled through one person. Added a collector for a group or a bill with several payers, and kept the payment instructions consistent with People.

## 1.2.1

A group could require several payments between the same friends. Combined debts into fewer transfers and aligned the group’s payment list with each person’s settlement view.

## 1.2.0

Individual bills made it difficult to see the overall position on a trip. Added group totals, a breakdown of who owes whom and a page for each person.

## 1.1.0

First public Android release. Established the offline ledger for accounts, expenses, income and shared bills.
