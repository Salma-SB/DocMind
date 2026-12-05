import clsx from "clsx";
import { ChevronRight } from "lucide-react";
import { useState, type ReactNode } from "react";

export function KV({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3 lg:grid-cols-4">
      {items
        .filter(([, v]) => v !== undefined && v !== null && v !== "")
        .map(([k, v]) => (
          <div key={k} className="min-w-0 rounded-xl bg-slate-50 px-3 py-2.5 ring-1 ring-inset ring-slate-100">
            <dt className="truncate text-[11px] font-medium uppercase tracking-wide text-slate-400">{k}</dt>
            <dd className="truncate text-sm font-medium text-slate-900" title={typeof v === "string" ? v : undefined}>
              {v}
            </dd>
          </div>
        ))}
    </dl>
  );
}

export function Collapsible({
  title,
  children,
  defaultOpen = false,
  right,
}: {
  title: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
  right?: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className={clsx("overflow-hidden rounded-xl border transition", open ? "border-slate-300 shadow-sm" : "border-slate-200")}>
      <button
        className="flex w-full items-center gap-2 px-3.5 py-2.5 text-left text-sm transition hover:bg-slate-50"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
      >
        <ChevronRight className={clsx("h-4 w-4 shrink-0 text-slate-400 transition-transform duration-200", open && "rotate-90")} />
        <span className="min-w-0 flex-1">{title}</span>
        {right}
      </button>
      {open && <div className="border-t border-slate-100 p-3.5 motion-safe:animate-fade-in">{children}</div>}
    </div>
  );
}

export function JsonView({ value, className }: { value: unknown; className?: string }) {
  return <pre className={clsx("code-block", className)}>{JSON.stringify(value, null, 2)}</pre>;
}

export function TextBlock({ text, maxHeight = "max-h-96" }: { text: string; maxHeight?: string }) {
  return <pre className={clsx("code-block", maxHeight)}>{text}</pre>;
}

/** Table HTML produced by the parser, rendered in a fully sandboxed iframe (no scripts, no same-origin). */
export function HtmlTable({ html }: { html: string }) {
  const [rendered, setRendered] = useState(true);
  const doc = `<!doctype html><style>body{font:12px system-ui;margin:8px}table{border-collapse:collapse}td,th{border:1px solid #cbd5e1;padding:2px 6px}</style>${html}`;
  return (
    <div className="space-y-1">
      <div className="flex gap-2 text-xs">
        <button className={clsx(rendered && "font-semibold text-indigo-600")} onClick={() => setRendered(true)}>Rendered</button>
        <button className={clsx(!rendered && "font-semibold text-indigo-600")} onClick={() => setRendered(false)}>HTML</button>
      </div>
      {rendered ? (
        <iframe title="table" sandbox="" srcDoc={doc} className="h-56 w-full rounded border border-slate-200 bg-white" />
      ) : (
        <TextBlock text={html} maxHeight="max-h-56" />
      )}
    </div>
  );
}

export function Base64Image({ data, alt }: { data: string; alt: string }) {
  return (
    <img
      src={`data:image/jpeg;base64,${data}`}
      alt={alt}
      className="max-h-64 rounded border border-slate-200 bg-white object-contain"
    />
  );
}

export function ScoreBar({ value }: { value: number | null }) {
  if (value == null) return <span className="text-xs text-slate-400">n/a</span>;
  const pct = Math.max(0, Math.min(1, value)) * 100;
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-100">
        <div className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500" style={{ width: `${pct}%` }} />
      </div>
      <span className="font-mono text-xs tabular-nums">{value.toFixed(4)}</span>
    </div>
  );
}

export function Chip({ children, tone = "slate" }: { children: ReactNode; tone?: "slate" | "indigo" | "amber" | "emerald" | "rose" }) {
  const tones = {
    slate: "bg-slate-100 text-slate-700",
    indigo: "bg-indigo-50 text-indigo-700",
    amber: "bg-amber-50 text-amber-700",
    emerald: "bg-emerald-50 text-emerald-700",
    rose: "bg-rose-50 text-rose-700",
  };
  return <span className={clsx("inline-flex rounded-md px-1.5 py-0.5 text-xs font-medium", tones[tone])}>{children}</span>;
}
