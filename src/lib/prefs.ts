import { useSyncExternalStore } from "react";
import type { RangeKey } from "./portfolio.ts";

export type ChartStyle = "area" | "line" | "step";

interface Prefs {
  chartStyle: ChartStyle;
  range: RangeKey;
}

const KEY = "argos-prefs";
const defaults: Prefs = { chartStyle: "area", range: "1Y" };

let prefs: Prefs = (() => {
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {
    return defaults;
  }
})();
const listeners = new Set<() => void>();

export function setPrefs(patch: Partial<Prefs>) {
  prefs = { ...prefs, ...patch };
  localStorage.setItem(KEY, JSON.stringify(prefs));
  for (const listener of listeners) listener();
}

export const usePrefs = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => prefs,
  );
