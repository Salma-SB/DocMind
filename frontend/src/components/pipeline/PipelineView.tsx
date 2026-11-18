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
  running: "border-indigo-400 bg-indigo-50 text-indigo-700 ring-2 ring-indigo-200",
  completed: "border-emerald-300 bg-emerald-50 text-emerald-800",
  failed: "border-rose-300 bg-rose-50 text-rose-700",
  skipped: "border-dashed border-slate-300 bg-slate-50 text-slate-400",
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
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="text-lg font-semibold">{STAGE_LABELS[stage.name] ?? stage.name}</h3>
        <StatusBadge status={stage.status} />
        <span className="text-sm text-slate-500">Duration: {formatDuration(stage.duration_ms)}</span>
        {stage.started_at && <span className="text-xs text-slate-400">Started {formatDate(stage.started_at)}</span>}
      </div>
      {stage.progress && stage.status === "running" && (
        <div>
          <div className="mb-1 text-xs text-slate-500">
            {stage.progress.current} / {stage.progress.total} {stage.progress.label}
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
            <div className="h-full bg-indigo-500 transition-all" style={{ width: `${(100 * stage.progress.current) / Math.max(1, stage.progress.total)}%` }} />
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
        <span className="text-slate-500">Total: {formatDuration(trace.duration_ms)}</span>
        {trace.started_at && <span className="text-slate-400">{formatDate(trace.started_at)}</span>}
        <span className="font-mono text-xs text-slate-400">run {trace.run_id.slice(0, 12)}</span>
      </div>
      {trace.error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{trace.error}</div>
      )}
      <ol className="flex flex-wrap items-stretch gap-1" aria-label="Pipeline stages">
        {trace.stages.map((s, i) => {
          const Icon = STAGE_ICONS[s.name] ?? Circle;
          return (
            <li key={s.name} className="flex items-center gap-1">
              <button
                onClick={() => setSelected(s.name)}
                aria-pressed={selected === s.name}
                className={clsx(
                  "flex min-w-[8.5rem] flex-col items-start gap-1 rounded-xl border px-3 py-2 text-left transition hover:shadow",
                  STATUS_STYLE[s.status],
                  selected === s.name && "outline outline-2 outline-offset-2 outline-indigo-500",
                )}
              >
                <span className="flex items-center gap-1.5 text-sm font-semibold">
                  <Icon className="h-4 w-4" />
                  {STAGE_LABELS[s.name] ?? s.name}
                </span>
                <span className="flex items-center gap-1 text-xs">
                  <StatusIcon status={s.status} />
                  {s.status}
                  {s.duration_ms != null && <span className="opacity-70">· {formatDuration(s.duration_ms)}</span>}
                </span>
                {(s.warnings.length > 0 || s.errors.length > 0) && (
                  <span className="text-[10px]">
                    {s.errors.length > 0 && <span className="text-rose-600">{s.errors.length} error </span>}
                    {s.warnings.length > 0 && <span className="text-amber-600">{s.warnings.length} warning</span>}
                  </span>
                )}
              </button>
              {i < trace.stages.length - 1 && <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" />}
            </li>
          );
        })}
      </ol>
      {stage && (
        <div className="card p-5">
          <StageDetail stage={stage} documentId={documentId} />
        </div>
      )}
    </div>
  );
}
