import clsx from "clsx";
import {
  AlertTriangle,
  Binary,
  Brain,
  CheckCircle2,
  ChevronRight,
  Circle,
  Database,
  FileInput,
  FileText,
  Loader2,
  MinusCircle,
  Scissors,
  Search,
  Sparkles,
  XCircle,
} from "lucide-react";
import { useEffect, useState } from "react";
import { formatDate, formatDuration, STAGE_LABELS } from "../../lib/format";
import type { StageRecord, StageStatus, Trace } from "../../services/types";
import { StatusBadge } from "../ui";
import { Collapsible, JsonView } from "./common";
import StageOutput from "./StageOutputs";

const STAGE_ICONS: Record<string, typeof FileText> = {
  ingestion: FileInput,
  chunking: Scissors,
  summarization: Sparkles,
  embeddings: Binary,
  vector_storage: Database,
  retrieval: Search,
  augmentation: FileText,
  generation: Brain,
};

const STATUS_STYLE: Record<StageStatus, string> = {
  pending: "border-slate-200 bg-white text-slate-400",
  running: "border-indigo-300 bg-indigo-50 text-indigo-700 shadow-md shadow-indigo-500/10",
  completed: "border-emerald-200 bg-white text-slate-800",
  failed: "border-rose-200 bg-rose-50/60 text-rose-700",
  skipped: "border-dashed border-slate-300 bg-slate-50/60 text-slate-400",
};

const ICON_STYLE: Record<StageStatus, string> = {
  pending: "bg-slate-100 text-slate-400",
  running: "bg-indigo-500 text-white shadow-md shadow-indigo-500/30",
  completed: "bg-emerald-500 text-white shadow-sm shadow-emerald-500/30",
  failed: "bg-rose-500 text-white shadow-sm shadow-rose-500/30",
  skipped: "bg-slate-100 text-slate-400",
};

const CONNECTOR_STYLE: Record<StageStatus, string> = {
  pending: "bg-slate-200",
  running: "bg-gradient-to-r from-indigo-400 to-slate-200",
  completed: "bg-emerald-300",
  failed: "bg-rose-300",
  skipped: "bg-slate-200",
};

function StatusIcon({ status }: { status: StageStatus }) {
  const cls = "h-3.5 w-3.5";
  switch (status) {
    case "running":
      return <Loader2 className={clsx(cls, "animate-spin")} />;
    case "completed":
      return <CheckCircle2 className={cls} />;
    case "failed":
      return <XCircle className={cls} />;
    case "skipped":
      return <MinusCircle className={cls} />;
    default:
      return <Circle className={cls} />;
  }
}

/** Keys of the stage input shown in the "Input" box (large payloads are rendered by the stage renderer). */
function Inputs({ stage }: { stage: StageRecord }) {
  const entries = Object.entries(stage.input);
  if (!entries.length) return <p className="text-sm text-slate-400">No input recorded.</p>;
  return <JsonView value={stage.input} className="max-h-48" />;
}

function StageDetail({ stage, documentId }: { stage: StageRecord; documentId?: number }) {
  const meta = Object.fromEntries(Object.entries(stage.metadata).filter(([k]) => k !== "template" && k !== "traceback"));
  return (
    <div key={stage.name} className="space-y-4 motion-safe:animate-fade-in">
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 pb-4">
        <h3 className="text-lg font-semibold tracking-tight">{STAGE_LABELS[stage.name] ?? stage.name}</h3>
        <StatusBadge status={stage.status} />
        <span className="text-sm text-slate-500">Duration: {formatDuration(stage.duration_ms)}</span>
        {stage.started_at && <span className="text-xs text-slate-400">Started {formatDate(stage.started_at)}</span>}
      </div>
      {stage.progress && stage.status === "running" && (
        <div>
          <div className="mb-1 text-xs text-slate-500">
            {stage.progress.current} / {stage.progress.total} {stage.progress.label}
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500 transition-all duration-500" style={{ width: `${(100 * stage.progress.current) / Math.max(1, stage.progress.total)}%` }} />
          </div>
        </div>
      )}
      {stage.errors.length > 0 && (
        <div className="space-y-1 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
          {stage.errors.map((e, i) => <div key={i} className="flex gap-2"><XCircle className="mt-0.5 h-4 w-4 shrink-0" />{e}</div>)}
          {stage.metadata.traceback && (
            <details className="text-xs"><summary className="cursor-pointer">Traceback</summary><pre className="whitespace-pre-wrap">{stage.metadata.traceback}</pre></details>
          )}
        </div>
      )}
      {stage.warnings.length > 0 && (
        <div className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          {stage.warnings.map((w, i) => <div key={i} className="flex gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{w}</div>)}
        </div>
      )}
      {stage.status === "pending" && <p className="text-sm text-slate-500">This stage has not started yet.</p>}
      {stage.status === "running" && Object.keys(stage.output).length === 0 && (
        <p className="text-sm text-slate-500">Running… output will appear when the stage finishes.</p>
      )}
      <StageOutput stage={stage} documentId={documentId} />
      <Collapsible title={<span className="font-medium">Input</span>}>
        <Inputs stage={stage} />
      </Collapsible>
      {Object.keys(meta).length > 0 && (
        <Collapsible title={<span className="font-medium">Metadata</span>}>
          <JsonView value={meta} className="max-h-48" />
        </Collapsible>
      )}
      <Collapsible title={<span className="font-medium">Raw stage output (JSON)</span>}>
        <JsonView value={stage.output} />
      </Collapsible>
    </div>
  );
}

export default function PipelineView({ trace, documentId }: { trace: Trace; documentId?: number }) {
  const pick = () =>
    trace.stages.find((s) => s.status === "running")?.name ??
    trace.stages.find((s) => s.status === "failed")?.name ??
    trace.stages[0]?.name;
  const [selected, setSelected] = useState<string | undefined>(pick);

  // Follow the running stage while the pipeline is live.
  useEffect(() => {
    if (trace.status === "running") setSelected(pick());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trace.current_stage, trace.status]);

  const stage = trace.stages.find((s) => s.name === selected);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <StatusBadge status={trace.status} />
        <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 font-medium text-slate-600 ring-1 ring-inset ring-slate-200">
          Total {formatDuration(trace.duration_ms)}
        </span>
        {trace.started_at && <span className="text-slate-400">{formatDate(trace.started_at)}</span>}
        <span className="font-mono text-xs text-slate-400">run {trace.run_id.slice(0, 12)}</span>
      </div>
      {trace.error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
          <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
          {trace.error}
        </div>
      )}
      <ol className="flex flex-wrap items-stretch gap-y-3" aria-label="Pipeline stages">
        {trace.stages.map((s, i) => {
          const Icon = STAGE_ICONS[s.name] ?? Circle;
          const isSelected = selected === s.name;
          return (
            <li
              key={s.name}
              className="flex items-center motion-safe:animate-fade-up"
              style={{ animationDelay: `${i * 60}ms` }}
            >
              <button
                onClick={() => setSelected(s.name)}
                aria-pressed={isSelected}
                className={clsx(
                  "group flex min-w-[9.5rem] items-center gap-2.5 rounded-2xl border px-3 py-2.5 text-left transition duration-200 hover:-translate-y-0.5 hover:shadow-lift motion-reduce:transform-none",
                  STATUS_STYLE[s.status],
                  isSelected && "ring-2 ring-indigo-500 ring-offset-2 ring-offset-slate-50",
                )}
              >
                <span
                  className={clsx(
                    "relative flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition-transform duration-200 group-hover:scale-105",
                    ICON_STYLE[s.status],
                  )}
                >
                  {s.status === "running" && (
                    <span className="absolute inset-0 rounded-xl bg-indigo-400 opacity-60 motion-safe:animate-ping" />
                  )}
                  <Icon className="relative h-4 w-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">{STAGE_LABELS[s.name] ?? s.name}</span>
                  <span className="flex items-center gap-1 text-xs opacity-80">
                    <StatusIcon status={s.status} />
                    {s.status}
                    {s.duration_ms != null && <span className="opacity-70">· {formatDuration(s.duration_ms)}</span>}
                  </span>
                  {(s.warnings.length > 0 || s.errors.length > 0) && (
                    <span className="block text-[10px] font-medium">
                      {s.errors.length > 0 && <span className="text-rose-600">{s.errors.length} error </span>}
                      {s.warnings.length > 0 && <span className="text-amber-600">{s.warnings.length} warning</span>}
                    </span>
                  )}
                </span>
              </button>
              {i < trace.stages.length - 1 && (
                <span className="flex items-center px-1" aria-hidden>
                  <span className={clsx("h-0.5 w-4 rounded-full", CONNECTOR_STYLE[s.status])} />
                  <ChevronRight className={clsx("-ml-1 h-3.5 w-3.5", s.status === "completed" ? "text-emerald-400" : "text-slate-300")} />
                </span>
              )}
            </li>
          );
        })}
      </ol>
      {stage && (
        <div className="card p-6">
          <StageDetail stage={stage} documentId={documentId} />
        </div>
      )}
    </div>
  );
}
