import clsx from "clsx";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Cpu,
  FileText,
  FolderKanban,
  MessageSquare,
  MessagesSquare,
  Plus,
  Sparkles,
} from "lucide-react";
import { useEffect, useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { ErrorBox, Skeleton, StatusBadge } from "../components/ui";
import { useAuth } from "../hooks/useAuth";
import { timeAgo } from "../lib/format";
import { api } from "../services/api";

/* ------------------------------------------------------------------ helpers */

const prefersReducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Animates a number from its previous value to `target`. */
function useCountUp(target: number, duration = 900) {
  const [value, setValue] = useState(prefersReducedMotion() ? target : 0);
  useEffect(() => {
    if (prefersReducedMotion()) {
      setValue(target);
      return;
    }
    let raf = 0;
    const from = value;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setValue(Math.round(from + (target - from) * eased));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, duration]);
  return value;
}

const delay = (ms: number): CSSProperties => ({ animationDelay: `${ms}ms` });

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

const STATUS_COLOR: Record<string, string> = {
  completed: "bg-emerald-500",
  processing: "bg-indigo-500",
  running: "bg-indigo-500",
  queued: "bg-amber-400",
  uploaded: "bg-sky-400",
  pending: "bg-slate-300",
  failed: "bg-rose-500",
};

/* --------------------------------------------------------------- components */

const STATS = [
  { key: "projects", label: "Projects", icon: FolderKanban, tint: "from-indigo-500 to-violet-500", to: "/projects" },
  { key: "documents", label: "Documents", icon: FileText, tint: "from-sky-500 to-cyan-500", to: "/projects" },
  { key: "conversations", label: "Conversations", icon: MessagesSquare, tint: "from-emerald-500 to-teal-500", to: "/chat" },
  { key: "messages", label: "Messages", icon: MessageSquare, tint: "from-amber-500 to-orange-500", to: "/chat" },
] as const;

function StatCard({
  label,
  value,
  icon: Icon,
  tint,
  to,
  index,
}: {
  label: string;
  value: number;
  icon: typeof FileText;
  tint: string;
  to: string;
  index: number;
}) {
  const shown = useCountUp(value);
  return (
    <Link
      to={to}
      style={delay(80 + index * 70)}
      className="group relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition duration-300 hover:-translate-y-1 hover:border-slate-300 hover:shadow-lg hover:shadow-slate-200/70 motion-safe:animate-fade-up motion-reduce:transform-none"
    >
      <div
        className={clsx(
          "pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full bg-gradient-to-br opacity-10 blur-xl transition-opacity duration-300 group-hover:opacity-25",
          tint,
        )}
      />
      <div className="flex items-start justify-between">
        <div
          className={clsx(
            "flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-md transition-transform duration-300 group-hover:scale-110",
            tint,
          )}
        >
          <Icon className="h-5 w-5" />
        </div>
        <ArrowUpRight className="h-4 w-4 text-slate-300 transition duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-slate-500" />
      </div>
      <div className="mt-4 text-3xl font-semibold tracking-tight text-slate-900 tabular-nums">{shown.toLocaleString()}</div>
      <div className="mt-0.5 text-sm font-medium text-slate-500">{label}</div>
    </Link>
  );
}

function SuccessRing({ rate }: { rate: number | null }) {
  const r = 34;
  const c = 2 * Math.PI * r;
  const [offset, setOffset] = useState(c);
  useEffect(() => {
    const id = requestAnimationFrame(() => setOffset(c * (1 - (rate ?? 0))));
    return () => cancelAnimationFrame(id);
  }, [rate, c]);
  const pct = useCountUp(Math.round((rate ?? 0) * 100));
  return (
    <div className="relative h-24 w-24 shrink-0">
      <svg viewBox="0 0 80 80" className="h-24 w-24 -rotate-90">
        <circle cx="40" cy="40" r={r} fill="none" strokeWidth="8" className="stroke-slate-100" />
        <circle
          cx="40"
          cy="40"
          r={r}
          fill="none"
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
          className="stroke-emerald-500 transition-[stroke-dashoffset] duration-1000 ease-out motion-reduce:transition-none"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-lg font-semibold tabular-nums text-slate-900">{rate === null ? "–" : `${pct}%`}</span>
        <span className="text-[10px] font-medium uppercase tracking-wide text-slate-400">indexed</span>
      </div>
    </div>
  );
}

function DocumentHealth({ byStatus }: { byStatus: Record<string, number> }) {
  const entries = Object.entries(byStatus).filter(([, n]) => n > 0);
  const total = entries.reduce((s, [, n]) => s + n, 0);
  const done = byStatus.completed ?? 0;
  const failed = byStatus.failed ?? 0;
  const finished = done + failed;
  const rate = finished > 0 ? done / finished : null;

  return (
    <section
      style={delay(380)}
      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm motion-safe:animate-fade-up lg:col-span-2"
    >
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Document pipeline</h2>
          <p className="text-sm text-slate-500">Processing status across all projects</p>
        </div>
        <Activity className="h-5 w-5 text-slate-300" />
      </div>

      {total === 0 ? (
        <p className="mt-6 text-sm text-slate-500">No documents uploaded yet.</p>
      ) : (
        <div className="mt-5 flex flex-col gap-6 sm:flex-row sm:items-center">
          <SuccessRing rate={rate} />
          <div className="min-w-0 flex-1">
            <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-100">
              {entries.map(([s, n], i) => (
                <div
                  key={s}
                  title={`${s}: ${n}`}
                  style={{ width: `${(n / total) * 100}%`, ...delay(500 + i * 120) }}
                  className={clsx(
                    "h-full origin-left motion-safe:animate-grow-x",
                    STATUS_COLOR[s] ?? "bg-slate-400",
                    (s === "processing" || s === "running") && "motion-safe:animate-pulse",
                  )}
                />
              ))}
            </div>
            <ul className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-3">
              {entries.map(([s, n]) => (
                <li key={s} className="flex items-center gap-2 text-sm">
                  <span className={clsx("h-2.5 w-2.5 rounded-full", STATUS_COLOR[s] ?? "bg-slate-400")} />
                  <span className="capitalize text-slate-600">{s}</span>
                  <span className="ml-auto font-medium tabular-nums text-slate-900">{n}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}

function PipelineStatus() {
  const { data, isLoading } = useQuery({ queryKey: ["rag-health"], queryFn: api.ragHealth, refetchInterval: 30_000 });
  const online = !!data?.reachable;
  const stages = ["Ingestion", "Chunking", "Embeddings", "Retrieval", "Generation"];
  return (
    <section
      style={delay(450)}
      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm motion-safe:animate-fade-up"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold text-slate-900">RAG service</h2>
        <Cpu className="h-5 w-5 text-slate-300" />
      </div>
      <div className="mt-4 flex items-center gap-2.5">
        <span className="relative flex h-3 w-3">
          {online && (
            <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75 motion-safe:animate-ping" />
          )}
          <span
            className={clsx(
              "relative inline-flex h-3 w-3 rounded-full",
              isLoading ? "bg-slate-300" : online ? "bg-emerald-500" : "bg-rose-500",
            )}
          />
        </span>
        <span className="text-sm font-medium text-slate-900">
          {isLoading ? "Checking…" : online ? "Online" : "Offline"}
        </span>
      </div>
      {data?.llm_model && (
        <p className="mt-1 truncate text-xs text-slate-500" title={data.llm_model}>
          Model · <span className="font-mono">{data.llm_model}</span>
        </p>
      )}
      <ol className="mt-5 space-y-2">
        {stages.map((s, i) => (
          <li key={s} style={delay(550 + i * 60)} className="flex items-center gap-2 text-sm text-slate-600 motion-safe:animate-fade-up">
            <CheckCircle2 className={clsx("h-4 w-4", online ? "text-emerald-500" : "text-slate-300")} />
            {s}
          </li>
        ))}
      </ol>
    </section>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading dashboard">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-36" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Skeleton className="h-52 lg:col-span-2" />
        <Skeleton className="h-52" />
      </div>
      <Skeleton className="h-64" />
    </div>
  );
}

/* --------------------------------------------------------------------- page */

export default function DashboardPage() {
  const { user } = useAuth();
  const { data, isLoading, error } = useQuery({ queryKey: ["dashboard"], queryFn: api.dashboard, refetchInterval: 10_000 });
  const firstName = user?.full_name?.split(" ")[0];

  return (
    <div className="min-h-full bg-slate-50/60">
      <div className="mx-auto max-w-6xl space-y-6 p-6 lg:p-8">
        {/* Hero */}
        <header className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-indigo-800 px-6 py-8 text-white shadow-xl shadow-indigo-900/20 motion-safe:animate-fade-up sm:px-8">
          <div className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-indigo-500/30 blur-3xl motion-safe:animate-float" />
          <div
            className="pointer-events-none absolute -bottom-24 left-1/3 h-56 w-56 rounded-full bg-violet-500/20 blur-3xl motion-safe:animate-float"
            style={{ animationDelay: "-4s" }}
          />
          <div className="relative flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <div className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-indigo-100 ring-1 ring-inset ring-white/15 backdrop-blur">
                <Sparkles className="h-3.5 w-3.5" /> DocMind workspace
              </div>
              <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                {greeting()}
                {firstName ? `, ${firstName}` : ""}
              </h1>
              <p className="mt-1.5 max-w-md text-sm text-indigo-100/80">
                Here's what's happening across your projects, documents and conversations.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link
                to="/projects"
                className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-sm font-medium text-indigo-900 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
              >
                <Plus className="h-4 w-4" /> New project
              </Link>
              <Link
                to="/chat"
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-4 py-2 text-sm font-medium text-white ring-1 ring-inset ring-white/20 backdrop-blur transition hover:-translate-y-0.5 hover:bg-white/15"
              >
                <MessagesSquare className="h-4 w-4" /> Open chat
              </Link>
            </div>
          </div>
        </header>

        <ErrorBox error={error} />

        {isLoading || !data ? (
          <DashboardSkeleton />
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {STATS.map(({ key, ...s }, i) => (
                <StatCard key={key} {...s} value={data.totals[key]} index={i} />
              ))}
            </div>

            <div className="grid gap-4 lg:grid-cols-3">
              <DocumentHealth byStatus={data.documents_by_status} />
              <PipelineStatus />
            </div>

            <section
              style={delay(520)}
              className="rounded-2xl border border-slate-200 bg-white shadow-sm motion-safe:animate-fade-up"
            >
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">Recent activity</h2>
                  <p className="text-sm text-slate-500">Latest documents and conversations</p>
                </div>
                <Link
                  to="/projects"
                  className="group inline-flex items-center gap-1 text-sm font-medium text-indigo-600 hover:text-indigo-500"
                >
                  View all <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                </Link>
              </div>

              {data.recent_activity.length === 0 ? (
                <div className="flex flex-col items-center px-6 py-14 text-center">
                  <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-500 motion-safe:animate-float">
                    <FolderKanban className="h-7 w-7" />
                  </div>
                  <h3 className="text-sm font-semibold text-slate-900">Nothing here yet</h3>
                  <p className="mt-1 text-sm text-slate-500">
                    <Link to="/projects" className="font-medium text-indigo-600 hover:underline">
                      Create a project
                    </Link>{" "}
                    and upload documents to get started.
                  </p>
                </div>
              ) : (
                <ul className="relative px-5 py-3">
                  <span className="absolute bottom-6 left-[2.35rem] top-6 w-px bg-slate-100" aria-hidden />
                  {data.recent_activity.map((a, i) => {
                    const isDoc = a.type === "document";
                    const Icon = isDoc ? FileText : MessagesSquare;
                    return (
                      <li key={`${a.type}-${a.id}`} style={delay(600 + i * 50)} className="relative motion-safe:animate-fade-up">
                        <Link
                          to={isDoc ? `/projects/${a.project_id}/documents/${a.id}` : `/chat/${a.project_id}/${a.id}`}
                          className="group -mx-2 flex items-center gap-3 rounded-xl px-2 py-2.5 transition hover:bg-slate-50"
                        >
                          <span
                            className={clsx(
                              "relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ring-4 ring-white transition-transform duration-300 group-hover:scale-110",
                              isDoc ? "bg-sky-50 text-sky-600" : "bg-emerald-50 text-emerald-600",
                            )}
                          >
                            <Icon className="h-4 w-4" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-sm font-medium text-slate-900 group-hover:text-indigo-700">
                              {a.title}
                            </div>
                            <div className="truncate text-xs text-slate-500">
                              {isDoc ? "Document" : "Conversation"}
                              {a.project_name ? ` · ${a.project_name}` : ""}
                            </div>
                          </div>
                          {a.status && <StatusBadge status={a.status} />}
                          <span className="hidden shrink-0 text-xs text-slate-400 sm:inline">{timeAgo(a.at)}</span>
                          <ArrowRight className="h-4 w-4 shrink-0 text-slate-300 opacity-0 transition group-hover:translate-x-0.5 group-hover:opacity-100" />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}
