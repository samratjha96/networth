/**
 * Account type colours, taken from a peacock's tail: Argos's hundred eyes ended up on it.
 * Assets wear the feather's blues and greens; debts wear its copper.
 */
const TYPE_COLORS: Record<string, string> = {
  Brokerage: "#3f7fd8",
  "401K": "#1fa89a",
  Retirement: "#57b86a",
  Savings: "#39b6cf",
  Checking: "#c9a243",
  "Credit Card": "#d9734e",
  Loan: "#b5553c",
  Mortgage: "#8f4130",
};

export const typeColor = (type: string) => TYPE_COLORS[type] ?? "#8aa7a2";
