export const ASSET_TYPES = ["Checking", "Savings", "Brokerage", "Retirement", "401K"] as const;
export const DEBT_TYPES = ["Credit Card", "Loan", "Mortgage"] as const;
export const ACCOUNT_TYPES = [...ASSET_TYPES, ...DEBT_TYPES] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export const CURRENCIES = ["USD", "EUR", "GBP", "JPY", "CAD", "AUD"] as const;
export type Currency = (typeof CURRENCIES)[number];

export interface Balance {
  id: string;
  recordedAt: string;
  value: number;
}

export interface Account {
  id: string;
  name: string;
  type: AccountType;
  isDebt: boolean;
  currency: Currency;
  createdAt: string;
  deletedAt: string | null;
  balances: Balance[];
}

export interface Me {
  id: string;
  email: string;
  name: string;
  avatarUrl: string;
  currency: Currency;
}

export interface AccountInput {
  name: string;
  type: AccountType;
  isDebt: boolean;
  currency: Currency;
}
