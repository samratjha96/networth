/**
 * Standing inputs: values are edited where they are shown. They look like text with a
 * faint underline, become editable on tap, and save when focus leaves (or on Enter).
 * A field saves only if you changed it from what it showed when you started editing.
 */
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import type { Currency } from "../../shared/model.ts";
import { useAddBalance } from "../lib/api.ts";
import { compactMoney, money, shortDate } from "../lib/format.ts";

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
    } catch (e) {
      setStatus("error");
      setError((e as Error).message);
    }
  };
  return { status, error, run };
}

function StatusMark({ status, error }: { status: Status; error: string | null }) {
  if (status === "saving") return <span className="inline-status muted">Saving…</span>;
  if (status === "saved") return <span className="inline-status gain">Saved</span>;
  if (status === "error") return <span className="inline-status loss">{error}</span>;
  return null;
}

/** Enter saves by leaving the field; Escape leaves it without saving. */
function useEditKeys() {
  const cancelled = useRef(false);
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    if (e.key === "Enter") input.blur();
    if (e.key === "Escape") {
      cancelled.current = true;
      input.blur();
    }
  };
  /** True once per blur if Escape was pressed. */
  const wasCancelled = () => {
    const value = cancelled.current;
    cancelled.current = false;
    return value;
  };
  return { onKeyDown, wasCancelled };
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
  /** Reports when editing starts and ends. */
  onEditing?: (editing: boolean) => void;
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
  onEditing,
  onCommit,
}: AmountProps) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const original = useRef(0);
  const dirty = useRef(false);
  const keys = useEditKeys();
  const { status, error, run } = useStatus();
  const typed = isDebt ? Math.abs(value) : value;
  const shown = editing
    ? text
    : (compact ? compactMoney : money)(value, currency).replace("-", "−");

  return (
    <span className={`inline-field ${className} ${isDebt || value < 0 ? "loss" : ""} ${status}`}>
      {/* Sizes the field to its text in whatever face the context uses. */}
      <span className="inline-mirror" aria-hidden="true">
        {shown || " "}
      </span>
      <input
        className="inline-input num"
        size={1}
        inputMode="decimal"
        autoComplete="off"
        enterKeyHint="done"
        aria-label={label}
        aria-invalid={editing && dirty.current && parseAmount(text) === null}
        value={shown}
        onFocus={(e) => {
          original.current = typed;
          dirty.current = false;
          setEditing(true);
          onEditing?.(true);
          setText(String(typed));
          const input = e.target;
          requestAnimationFrame(() => input.select());
        }}
        onChange={(e) => {
          dirty.current = true;
          setText(e.target.value);
          const amount = parseAmount(e.target.value);
          onDraft?.(amount === null ? null : isDebt ? -Math.abs(amount) : amount);
        }}
        onKeyDown={keys.onKeyDown}
        onBlur={(e) => {
          setEditing(false);
          onEditing?.(false);
          onDraft?.(null);
          const cancelled = keys.wasCancelled();
          // Read the field itself, not state, so a blur right after typing sees the final text.
          const amount = parseAmount(e.currentTarget.value);
          if (cancelled || !dirty.current || amount === null || amount === original.current) return;
          void run(() => onCommit(amount));
        }}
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
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(value);
  const original = useRef(value);
  const keys = useEditKeys();
  const { status, error, run } = useStatus();
  const shown = editing ? text : value;
  return (
    <span className={`inline-field ${className} ${status}`}>
      <span className="inline-mirror" aria-hidden="true">
        {shown || " "}
      </span>
      <input
        className="inline-input"
        size={1}
        aria-label={label}
        value={shown}
        maxLength={100}
        onFocus={() => {
          original.current = value;
          setText(value);
          setEditing(true);
        }}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={keys.onKeyDown}
        onBlur={(e) => {
          setEditing(false);
          const next = e.currentTarget.value.trim();
          if (keys.wasCancelled() || !next || next === original.current) return;
          void run(() => onCommit(next));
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

export const localDate = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** Today means now; another day is recorded at local noon. */
export const recordedAtFor = (date: string) =>
  date === localDate(new Date().toISOString())
    ? new Date().toISOString()
    : new Date(`${date}T12:00:00`).toISOString();

export const dateLabel = (iso: string) =>
  shortDate(iso, new Date(iso).getFullYear() !== new Date().getFullYear());

/** A date shown as readable text. The native date picker sits invisibly on top. */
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
  return (
    <span className={`inline-field inline-date ${status}`}>
      <span className="inline-date-text">{dateLabel(value)}</span>
      <input
        type="date"
        aria-label={label}
        value={localDate(value)}
        max={localDate(new Date().toISOString())}
        onChange={(e) => {
          const date = e.target.value;
          if (!date || date === localDate(value)) return;
          void run(() => onCommit(recordedAtFor(date)));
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
  accessibleLabel,
  className = "",
  onConfirm,
}: {
  label: string;
  confirm: string;
  accessibleLabel?: string;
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
      aria-label={armed ? confirm : (accessibleLabel ?? label)}
      onClick={() => (armed ? void onConfirm() : setArmed(true))}
    >
      {armed ? confirm : label}
    </button>
  );
}

function localDayBounds() {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { replaceSince: start.toISOString(), replaceUntil: end.toISOString() };
}

const inFlight = new Map<string, Promise<unknown>>();

/**
 * Saves a balance for an account. The server corrects today's entry if there is one
 * (by your local day) and otherwise adds one, inside one transaction. Saves for one
 * account are sent one after another, so the last value you typed is the one kept.
 */
export function useSaveBalance(accountId: string | undefined) {
  const add = useAddBalance();
  return (amount: number) => {
    if (!accountId) return Promise.resolve();
    // The day is the one you saved on, even if the request waits behind another save.
    const day = localDayBounds();
    const previous = inFlight.get(accountId) ?? Promise.resolve();
    const next = previous
      .catch(() => undefined)
      .then(() => add.mutateAsync({ accountId, value: amount, ...day }));
    inFlight.set(accountId, next);
    return next;
  };
}
