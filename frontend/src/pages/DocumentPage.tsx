import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { DocumentProgress } from "../components/DocumentsPanel";
import PipelineView from "../components/pipeline/PipelineView";
import { Card, EmptyState, ErrorBox, PageLoader, StatusBadge } from "../components/ui";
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
  if (!doc.data) return <PageLoader />;
  const d = doc.data;

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-6 lg:p-8">
      <Link to={`/projects/${projectId}`} className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700">
        <ArrowLeft className="h-4 w-4" /> Back to project
      </Link>
      <Card className="p-5">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="min-w-0 truncate text-xl font-semibold">{d.filename}</h1>
          <StatusBadge status={d.status} />
        </div>
        <div className="mt-1 text-sm text-slate-500">
          {formatBytes(d.size_bytes)} · {d.content_type}
          {d.page_count != null && ` · ${d.page_count} pages`}
          {d.chunk_count != null && ` · ${d.chunk_count} chunks`} · uploaded {formatDate(d.created_at)}
          {d.processed_at && ` · processed ${formatDate(d.processed_at)}`}
        </div>
        <DocumentProgress doc={d} />
        {d.error && <p className="mt-2 text-sm text-rose-600">{d.error}</p>}
        {d.summary && (
          <div className="mt-4 rounded-lg bg-indigo-50/60 p-3 text-sm">
            <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-indigo-700">Generated summary</div>
            <p className="whitespace-pre-wrap">{d.summary}</p>
          </div>
        )}
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">RAG ingestion pipeline</h2>
        {runs.data && runs.data.length > 1 && (
          <label className="flex items-center gap-2 text-sm text-slate-600">
            Run
            <select className="input w-auto py-1" value={selected ?? ""} onChange={(e) => setRunId(Number(e.target.value))}>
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
        <EmptyState icon={<span className="text-2xl">⏳</span>} title="No pipeline run yet">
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
