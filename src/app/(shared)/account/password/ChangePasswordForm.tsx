"use client";

import { useState, useTransition } from "react";
import { CheckCircle2, Eye, EyeOff, KeyRound, Loader2 } from "lucide-react";
import { changeMyPasswordAction } from "./actions";
import { checkNewPassword, PASSWORD_MIN_LENGTH } from "@/lib/password-policy";

function PasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete: string;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={show ? "text" : "password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          required
          className="h-11 w-full rounded-xl border bg-background px-3 pr-11 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
        />
        <button
          type="button"
          onClick={() => setShow((s) => !s)}
          aria-label={show ? `Hide ${label}` : `Show ${label}`}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
        >
          {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>
    </div>
  );
}

export default function ChangePasswordForm() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const rules = [
    { ok: next.length >= PASSWORD_MIN_LENGTH, label: `At least ${PASSWORD_MIN_LENGTH} characters` },
    { ok: /[A-Za-z]/.test(next) && /\d/.test(next), label: "Contains a letter and a number" },
    { ok: !!next && next === confirm, label: "Both new passwords match" },
  ];

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setDone(null);
    const policyError = checkNewPassword(next, current);
    if (policyError) return setError(policyError);
    if (next !== confirm) return setError("The new passwords don't match.");

    startTransition(async () => {
      const res = await changeMyPasswordAction({ currentPassword: current, newPassword: next });
      if (res.success) {
        setDone(res.message);
        setCurrent("");
        setNext("");
        setConfirm("");
      } else {
        setError(res.error);
      }
    });
  };

  return (
    <form onSubmit={submit} className="space-y-5 rounded-2xl border bg-card p-6 shadow-sm">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10">
          <KeyRound className="h-5 w-5 text-primary" />
        </div>
        <p className="text-sm text-muted-foreground">Enter your current password, then choose a new one.</p>
      </div>

      <PasswordField id="current-password" label="Current password" value={current} onChange={setCurrent} autoComplete="current-password" />
      <PasswordField id="new-password" label="New password" value={next} onChange={setNext} autoComplete="new-password" />
      <PasswordField id="confirm-password" label="Confirm new password" value={confirm} onChange={setConfirm} autoComplete="new-password" />

      <ul className="space-y-1 text-xs">
        {rules.map((r) => (
          <li key={r.label} className={`flex items-center gap-1.5 ${r.ok ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground"}`}>
            <CheckCircle2 className={`h-3.5 w-3.5 ${r.ok ? "" : "opacity-40"}`} />
            {r.label}
          </li>
        ))}
      </ul>

      {error && (
        <p role="alert" className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
          {error}
        </p>
      )}
      {done && (
        <p role="status" className="rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
          {done}
        </p>
      )}

      <button
        type="submit"
        disabled={isPending}
        className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary text-sm font-semibold text-primary-foreground disabled:opacity-60"
      >
        {isPending && <Loader2 className="h-4 w-4 animate-spin" />}
        {isPending ? "Updating…" : "Change password"}
      </button>

      <p className="text-center text-xs text-muted-foreground">
        Forgot your current password?{" "}
        <a href="/forgot-password" className="font-medium text-primary hover:underline">
          Reset it by email
        </a>
      </p>
    </form>
  );
}
