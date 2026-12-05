import clsx from "clsx";
import { AlertCircle, Loader2, X } from "lucide-react";
import { useEffect, type ButtonHTMLAttributes, type CSSProperties, type ReactNode } from "react";

type Variant = "primary" | "secondary" | "danger" | "ghost";

export function Button({
  variant = "primary",
  loading,
  className,
  children,
  disabled,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; loading?: boolean }) {
  return (
    <button
      className={clsx(
        "inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition duration-150 focus:outline-none focus-visible:ring-4 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100 motion-reduce:active:scale-100",
        {
          primary:
            "bg-gradient-to-b from-indigo-500 to-indigo-600 text-white shadow-sm shadow-indigo-600/25 ring-1 ring-inset ring-white/10 hover:from-indigo-500 hover:to-indigo-500 hover:shadow-md hover:shadow-indigo-600/30 focus-visible:ring-indigo-500/30",
          secondary:
            "border border-slate-200 bg-white text-slate-700 shadow-sm hover:border-slate-300 hover:bg-slate-50 focus-visible:ring-slate-400/20",
          danger:
            "bg-gradient-to-b from-rose-500 to-rose-600 text-white shadow-sm shadow-rose-600/25 hover:from-rose-500 hover:to-rose-500 focus-visible:ring-rose-500/30",
          ghost: "text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus-visible:ring-slate-400/20",
        }[variant],
        className,
      )}
      disabled={disabled || loading}
      {...rest}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={clsx("animate-spin text-indigo-500", className ?? "h-5 w-5")} />;
}

export function PageLoader() {
  return (
    <div className="flex h-64 flex-col items-center justify-center gap-3 motion-safe:animate-fade-in">
      <div className="relative flex h-12 w-12 items-center justify-center">
        <span className="absolute inset-0 rounded-full bg-indigo-500/10 motion-safe:animate-ping" />
        <Spinner className="h-6 w-6" />
      </div>
      <span className="text-xs font-medium text-slate-400">Loading…</span>
    </div>
  );
}

export function Skeleton({ className, style }: { className?: string; style?: CSSProperties }) {
  return (
    <div
      style={style}
      className={clsx(
        "rounded-2xl bg-[linear-gradient(90deg,theme(colors.slate.100)_0%,theme(colors.slate.200/70%)_50%,theme(colors.slate.100)_100%)] bg-[length:800px_100%] motion-safe:animate-shimmer",
        className,
      )}
    />
  );
}

const BADGE: Record<string, { cls: string; dot: string }> = {
  completed: { cls: "bg-emerald-50 text-emerald-700 ring-emerald-600/15", dot: "bg-emerald-500" },
  failed: { cls: "bg-rose-50 text-rose-700 ring-rose-600/15", dot: "bg-rose-500" },
  processing: { cls: "bg-indigo-50 text-indigo-700 ring-indigo-600/15", dot: "bg-indigo-500" },
  running: { cls: "bg-indigo-50 text-indigo-700 ring-indigo-600/15", dot: "bg-indigo-500" },
  queued: { cls: "bg-amber-50 text-amber-700 ring-amber-600/20", dot: "bg-amber-500" },
  uploaded: { cls: "bg-sky-50 text-sky-700 ring-sky-600/15", dot: "bg-sky-500" },
  pending: { cls: "bg-slate-50 text-slate-500 ring-slate-500/15", dot: "bg-slate-400" },
  skipped: { cls: "bg-slate-50 text-slate-500 ring-slate-500/15", dot: "bg-slate-300" },
};

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  const style = BADGE[status] ?? BADGE.pending;
  const live = status === "processing" || status === "running";
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium capitalize ring-1 ring-inset",
        style.cls,
      )}
    >
      {live ? (
        <Loader2 className="h-3 w-3 animate-spin" />
      ) : (
        <span className={clsx("h-1.5 w-1.5 rounded-full", style.dot)} />
      )}
      {label ?? status}
    </span>
  );
}

export function Card({ className, children, style }: { className?: string; children: ReactNode; style?: CSSProperties }) {
  return (
    <div className={clsx("card", className)} style={style}>
      {children}
    </div>
  );
}

/** Title block used at the top of every page. */
export function PageHeader({
  title,
  description,
  icon,
  actions,
  eyebrow,
}: {
  title: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  actions?: ReactNode;
  eyebrow?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4 motion-safe:animate-fade-up">
      <div className="flex min-w-0 items-start gap-4">
        {icon && (
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-lg shadow-indigo-500/25">
            {icon}
          </div>
        )}
        <div className="min-w-0">
          {eyebrow && <div className="mb-1 text-xs font-medium uppercase tracking-wider text-indigo-600">{eyebrow}</div>}
          <h1 className="truncate text-2xl font-semibold tracking-tight text-slate-900">{title}</h1>
          {description && <div className="mt-1 text-sm text-slate-500">{description}</div>}
        </div>
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function EmptyState({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="relative flex flex-col items-center justify-center overflow-hidden rounded-2xl border border-dashed border-slate-300 bg-white/70 px-6 py-14 text-center motion-safe:animate-fade-up">
      <div className="pointer-events-none absolute left-1/2 top-0 h-32 w-64 -translate-x-1/2 rounded-full bg-indigo-100/60 blur-3xl" />
      <div className="relative mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-50 to-violet-50 text-indigo-500 ring-1 ring-inset ring-indigo-100 motion-safe:animate-float">
        {icon}
      </div>
      <h3 className="relative text-sm font-semibold text-slate-900">{title}</h3>
      {children && <div className="relative mt-1 max-w-sm text-sm text-slate-500">{children}</div>}
    </div>
  );
}

export function ErrorBox({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700 motion-safe:animate-fade-in"
    >
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
      <span className="min-w-0 break-words">{error instanceof Error ? error.message : String(error)}</span>
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  wide = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm motion-safe:animate-fade-in" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={clsx(
          "relative w-full rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl motion-safe:animate-scale-in",
          wide ? "max-w-6xl" : "max-w-lg",
        )}
      >
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
          <button onClick={onClose} className="icon-btn" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function ConfirmButton({
  onConfirm,
  label,
  confirmLabel = "Confirm delete?",
  icon,
  className,
}: {
  onConfirm: () => void;
  label: ReactNode;
  confirmLabel?: string;
  icon?: ReactNode;
  className?: string;
}) {
  return (
    <button
      className={clsx(
        "inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs text-slate-400 transition hover:bg-rose-50 hover:text-rose-600",
        className,
      )}
      aria-label={typeof label === "string" && label ? label : "Delete"}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (window.confirm(confirmLabel)) onConfirm();
      }}
    >
      {icon}
      {label}
    </button>
  );
}
