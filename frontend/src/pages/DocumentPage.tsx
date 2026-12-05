import { useQuery } from "@tanstack/react-query";
import { ChevronRight, FileText, Hourglass, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { DocumentProgress } from "../components/DocumentsPanel";
import PipelineView from "../components/pipeline/PipelineView";
import { Card, EmptyState, ErrorBox, PageLoader, Skeleton, StatusBadge } from "../components/ui";
import { formatBytes, formatDate, formatDuration } from "../lib/format";
import { api } from "../services/api";

const LIVE = new Set(["uploaded", "queued", "processing"]);

export default function DocumentPage() {
  const projectId = Number(useParams().projectId);
  const documentId = Number(useParams().documentId);
  const [runId, setRunId] = useState<number | null>(null);

  const doc = useQuery({
    queryKey: ["document", documentId],
    queryFn: () => api.document(documentId),
    refetchInterval: (q) => (q.state.data && LIVE.has(q.state.data.status) ? 1500 : false),
  });
  const live = !!doc.data && LIVE.has(doc.data.status);
  const runs = useQuery({
    queryKey: ["document-runs", documentId, doc.data?.latest_run_id, doc.data?.status],
    queryFn: () => api.documentRuns(documentId),
    enabled: !!doc.data,
  });
  const selected = runId ?? doc.data?.latest_run_id ?? null;
  const run = useQuery({
    queryKey: ["run", selected],
    queryFn: () => api.run(selected!),
    enabled: selected != null,
    refetchInterval: (q) => (live && q.state.data?.status === "running" ? 1500 : false),
  });

  // When a new run starts (reprocess), follow it.
  useEffect(() => {
    setRunId(null);
  }, [doc.data?.latest_run_id]);

  if (doc.error) return <div className="p-8"><ErrorBox error={doc.error} /></div>;
  if (!doc.data)
    return (
      <div className="page-wide">
        <Skeleton className="h-36" />
        <Skeleton className="h-24" />
        <Skeleton className="h-72" />
      </div>
    );
  const d = doc.data;

  return (
    <div className="page-wide">
      <nav className="flex items-center gap-1.5 text-sm text-slate-500" aria-label="Breadcrumb">
        <Link to="/projects" className="transition hover:text-slate-900">Projects</Link>
        <ChevronRight className="h-3.5 w-3.5 text-slate-300" />
        <Link to={`/projects/${projectId}`} className="transition hover:text-slate-900">Back to project</Link>
        <ChevronRight className="h-3.5 w-3.5 text-slate-300" />
        <span className="truncate font-medium text-slate-900">{d.filename}</span>
      </nav>

      <Card className="relative overflow-hidden p-6 motion-safe:animate-fade-up">
        <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-indigo-100/70 blur-3xl" />
        <div className="relative flex flex-wrap items-start gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-lg shadow-indigo-500/25">
            <FileText className="h-6 w-6" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="min-w-0 truncate text-xl font-semibold tracking-tight">{d.filename}</h1>
              <StatusBadge status={d.status} />
            </div>
            <div className="mt-1 text-sm text-slate-500">
              {formatBytes(d.size_bytes)} · {d.content_type}
              {d.page_count != null && ` · ${d.page_count} pages`}
              {d.chunk_count != null && ` · ${d.chunk_count} chunks`} · uploaded {formatDate(d.created_at)}
              {d.processed_at && ` · processed ${formatDate(d.processed_at)}`}
            </div>
            <DocumentProgress doc={d} />
          </div>
        </div>
        {d.error && (
          <div className="relative mt-4">
            <ErrorBox error={d.error} />
          </div>
        )}
        {d.summary && (
          <div className="relative mt-5 rounded-xl bg-gradient-to-br from-indigo-50 to-violet-50/60 p-4 text-sm ring-1 ring-inset ring-indigo-100">
            <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-indigo-700">
              <Sparkles className="h-3.5 w-3.5" /> Generated summary
            </div>
            <p className="whitespace-pre-wrap leading-relaxed text-slate-700">{d.summary}</p>
          </div>
        )}
      </Card>

      <div className="flex flex-wrap items-end justify-between gap-3 motion-safe:animate-fade-up" style={{ animationDelay: "80ms" }}>
        <div>
          <h2 className="text-lg font-semibold tracking-tight">RAG ingestion pipeline</h2>
          <p className="text-sm text-slate-500">Click a stage to inspect its input, output and timing.</p>
        </div>
        {runs.data && runs.data.length > 1 && (
          <label className="flex items-center gap-2 text-sm text-slate-600">
            Run
            <select className="input w-auto py-1.5" value={selected ?? ""} onChange={(e) => setRunId(Number(e.target.value))}>
              {runs.data.map((r) => (
                <option key={r.id} value={r.id}>
                  #{r.id} · {r.status} · {formatDate(r.created_at)} · {formatDuration(r.duration_ms)}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {run.error && <ErrorBox error={run.error} />}
      {selected == null ? (
        <EmptyState icon={<Hourglass className="h-7 w-7" />} title="No pipeline run yet">
          {d.status === "failed" ? "The document could not be sent to the RAG service." : "Processing will start shortly."}
        </EmptyState>
      ) : run.data ? (
        <PipelineView trace={run.data.trace} documentId={documentId} />
      ) : (
        <PageLoader />
      )}
    </div>
  );
}
