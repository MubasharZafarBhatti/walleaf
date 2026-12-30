// Keep the physical fill independent of display rounding.
export function percentage(amount: number, limit: number) {
  if (limit <= 0 || amount <= 0) return 0;
  if (amount === limit) return 100;
  const percent = (amount / limit) * 100;
  return amount < limit
    ? Math.min(99, Math.floor(percent + 1e-10))
    : Math.min(999, Math.max(101, Math.floor(percent + 1e-10)));
}
export function percentLabel(amount: number, limit: number) {
  const value = percentage(amount, limit);
  if (limit > 0 && amount > 0 && value === 0) return '<1%';
  if (limit > 0 && amount > limit && amount / limit < 1.01) return '>100%';
  return value + '%';
}
export const barPercent = (amount: number, limit: number) =>
  limit > 0 ? Math.max(0, Math.min(100, (amount / limit) * 100)) : 0;
