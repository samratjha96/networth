/**
 * Standing inputs: values are edited where they are shown. They look like text with a
 * faint underline, become editable on tap, and save when focus leaves (or on Enter).
 */
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import type { Currency } from "../../shared/model.ts";
import { useAddBalance, useEditBalance } from "../lib/api.ts";
import { compactMoney, money, shortDate } from "../lib/format.ts";
import type { AccountView } from "../lib/portfolio.ts";

/** Accepts 1234.56 and 1,234.56. Rejects ambiguous commas such as 12,50 instead of guessing. */
export function parseAmount(text: string) {
  const cleaned = text.replace(/[$€£¥\s]|C\$|A\$/g, "").replace(/^[−-]/, "-");
  if (!cleaned) return null;
  if (cleaned.includes(",") && !/^-?\d{1,3}(,\d{3})+(\.\d*)?$/.test(cleaned)) return null;
  const n = Number(cleaned.replaceAll(",", ""));
  return Number.isFinite(n) ? n : null;
}

type Status = "idle" | "saving" | "saved" | "error";

function useStatus() {
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (status !== "saved") return;
    const timer = setTimeout(() => setStatus("idle"), 1600);
    return () => clearTimeout(timer);
  }, [status]);
  const run = async (save: () => Promise<unknown>) => {
    setStatus("saving");
    setError(null);
    try {
      await save();
      setStatus("saved");
      return true;
    } catch (e) {
      setStatus("error");
      setError((e as Error).message);
      return false;
    }
  };
  return { status, error, run };
}

const blurOnEnter = (e: KeyboardEvent<HTMLInputElement>, reset: () => void) => {
  if (e.key === "Enter") e.currentTarget.blur();
  if (e.key === "Escape") {
    reset();
    requestAnimationFrame(() => e.currentTarget?.blur());
  }
};

function StatusMark({ status, error }: { status: Status; error: string | null }) {
  if (status === "saving") return <span className="inline-status muted">Saving…</span>;
  if (status === "saved") return <span className="inline-status gain">Saved</span>;
  if (status === "error") return <span className="inline-status loss">{error}</span>;
  return null;
}

interface AmountProps {
  value: number;
  currency: Currency;
  isDebt: boolean;
  label: string;
  compact?: boolean;
  className?: string;
  /** Reports the amount being typed (signed), or null when not editing. */
  onDraft?: (value: number | null) => void;
  onCommit: (amount: number) => Promise<unknown>;
}

/** A balance shown as text that you can type over. Debts are typed as the amount owed. */
export function AmountInput({
  value,
  currency,
  isDebt,
  label,
  compact,
  className = "",
  onDraft,
  onCommit,
}: AmountProps) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const { status, error, run } = useStatus();
  const shown = editing
    ? text
    : (compact ? compactMoney : money)(value, currency).replace("-", "−");
  const typed = isDebt ? Math.abs(value) : value;

  const reset = () => {
    setText(String(typed));
    onDraft?.(null);
  };
  const commit = async () => {
    setEditing(false);
    const amount = parseAmount(text);
    onDraft?.(null);
    if (amount === null || amount === typed) return;
    await run(() => onCommit(amount));
  };

  return (
    <span className={`inline-field ${className} ${isDebt || value < 0 ? "loss" : ""} ${status}`}>
      <input
        className="inline-input num"
        inputMode="decimal"
        autoComplete="off"
        enterKeyHint="done"
        aria-label={label}
        aria-invalid={editing && parseAmount(text) === null}
        value={shown}
        style={{ width: `${Math.max(shown.length, 3) + 0.4}ch` }}
        onFocus={(e) => {
          setEditing(true);
          setText(String(typed));
          requestAnimationFrame(() => e.target.select());
        }}
        onChange={(e) => {
          setText(e.target.value);
          const amount = parseAmount(e.target.value);
          onDraft?.(amount === null ? null : isDebt ? -Math.abs(amount) : amount);
        }}
        onKeyDown={(e) => blurOnEnter(e, reset)}
        onBlur={() => void commit()}
      />
      <StatusMark status={status} error={error} />
    </span>
  );
}

/** A name shown as text that you can type over. */
export function TextInput({
  value,
  label,
  className = "",
  onCommit,
}: {
  value: string;
  label: string;
  className?: string;
  onCommit: (text: string) => Promise<unknown>;
}) {
  const [text, setText] = useState(value);
  const { status, error, run } = useStatus();
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(value);
  }, [value]);
  return (
    <span className={`inline-field ${className} ${status}`}>
      <input
        className="inline-input"
        aria-label={label}
        value={text}
        maxLength={100}
        style={{ width: `${Math.max(text.length, 4) + 1}ch` }}
        onFocus={() => {
          focused.current = true;
        }}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => blurOnEnter(e, () => setText(value))}
        onBlur={() => {
          focused.current = false;
          const next = text.trim();
          if (!next) return setText(value);
          if (next !== value) void run(() => onCommit(next));
        }}
      />
      <StatusMark status={status} error={error} />
    </span>
  );
}

/** A choice shown as a quiet chip that opens the native picker. */
export function SelectInput<T extends string>({
  value,
  options,
  label,
  onChange,
}: {
  value: T;
  options: readonly T[];
  label: string;
  onChange: (value: T) => void;
}) {
  return (
    <span className="inline-select">
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
      <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
        <path d="M2 4l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.4" />
      </svg>
    </span>
  );
}

const localDate = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/**
 * A date shown as readable text. The native date picker sits invisibly on top, so
 * tapping the text opens it. Moving to today records the current time; another day, local noon.
 */
export function DateInput({
  value,
  label,
  onCommit,
}: {
  value: string;
  label: string;
  onCommit: (iso: string) => Promise<unknown>;
}) {
  const { status, error, run } = useStatus();
  const today = localDate(new Date().toISOString());
  return (
    <span className={`inline-field inline-date ${status}`}>
      <span className="inline-date-text">
        {shortDate(value, new Date(value).getFullYear() !== new Date().getFullYear())}
      </span>
      <input
        type="date"
        aria-label={label}
        value={localDate(value)}
        max={today}
        onChange={(e) => {
          const date = e.target.value;
          if (!date || date === localDate(value)) return;
          const iso =
            date === today ? new Date().toISOString() : new Date(`${date}T12:00:00`).toISOString();
          void run(() => onCommit(iso));
        }}
      />
      <StatusMark status={status} error={error} />
    </span>
  );
}

/** A destructive action that asks for a second tap instead of a dialog. */
export function ConfirmButton({
  label,
  confirm,
  className = "",
  onConfirm,
}: {
  label: string;
  confirm: string;
  className?: string;
  onConfirm: () => Promise<unknown>;
}) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const timer = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(timer);
  }, [armed]);
  return (
    <button
      type="button"
      className={`confirm-button ${armed ? "armed" : ""} ${className}`}
      aria-label={armed ? confirm : label}
      onClick={() => (armed ? void onConfirm() : setArmed(true))}
    >
      {armed ? confirm : label}
    </button>
  );
}

const localDay = (t: number) => new Date(t).toDateString();

/**
 * Saves a new balance for an account. A second change on the same day corrects
 * today's entry instead of adding another one.
 */
export function useSaveBalance(view: AccountView | undefined) {
  const add = useAddBalance();
  const edit = useEditBalance();
  return async (amount: number) => {
    if (!view) return;
    const last = view.account.balances.at(-1);
    if (last && localDay(Date.parse(last.recordedAt)) === localDay(Date.now())) {
      return edit.mutateAsync({ id: last.id, value: amount, recordedAt: last.recordedAt });
    }
    return add.mutateAsync({ accountId: view.account.id, value: amount });
  };
}
