import type { Currency } from "../../shared/model.ts";

const cache = new Map<string, Intl.NumberFormat>();
function formatter(currency: Currency, compact: boolean) {
  const key = `${currency}:${compact}`;
  let f = cache.get(key);
  if (!f) {
    f = new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      currencyDisplay: "narrowSymbol",
      ...(compact ? { notation: "compact", maximumFractionDigits: 2 } : {}),
    });
    cache.set(key, f);
  }
  return f;
}

export const money = (value: number, currency: Currency = "USD") =>
  formatter(currency, false).format(value);

export const compactMoney = (value: number, currency: Currency = "USD") =>
  formatter(currency, true).format(value);

/** "+$1.2K" / "−$300" with a true minus sign. */
export const signedMoney = (value: number, currency: Currency = "USD", compact = false) => {
  const text = (compact ? compactMoney : money)(Math.abs(value), currency);
  return value > 0 ? `+${text}` : value < 0 ? `−${text}` : text;
};

export const percent = (value: number) => `${Math.abs(value).toFixed(1)}%`;

export const tone = (value: number) => (value > 0 ? "gain" : value < 0 ? "loss" : "flat");

export const shortDate = (iso: string, withYear = false) =>
  new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(withYear ? { year: "numeric" } : {}),
  });

export const monthLabel = (ym: string, style: "long" | "short" | "narrow" = "long") =>
  new Date(`${ym}-15T12:00:00`).toLocaleDateString("en-US", {
    month: style,
    ...(style === "long" ? { year: "numeric" } : {}),
  });

/** Splits $1,234.56 into whole and cents parts for the large display style. */
export function splitMoney(value: number, currency: Currency = "USD") {
  const text = money(value, currency);
  const dot = text.lastIndexOf(".");
  return dot === -1
    ? { whole: text, cents: "" }
    : { whole: text.slice(0, dot), cents: text.slice(dot) };
}
