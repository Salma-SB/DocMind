import clsx from "clsx";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, RotateCcw, Trash2, UploadCloud } from "lucide-react";
import { useDropzone } from "react-dropzone";
import { Link } from "react-router-dom";
import { formatBytes, STAGE_LABELS, timeAgo } from "../lib/format";
import { api } from "../services/api";
import type { DocumentItem, UploadResult } from "../services/types";
import { Card, ConfirmButton, EmptyState, ErrorBox, PageLoader, StatusBadge } from "./ui";

const ACTIVE = new Set(["uploaded", "queued", "processing"]);

export function DocumentProgress({ doc }: { doc: DocumentItem }) {
  if (!ACTIVE.has(doc.status)) return null;
  const p = doc.progress;
  const pct = p ? (100 * p.stages_done) / Math.max(1, p.stages_total) : 0;
  return (
    <div className="mt-1.5 space-y-1">
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
        <div className={clsx("h-full bg-indigo-500 transition-all", !p && "w-1/12 animate-pulse")} style={p ? { width: `${pct}%` } : undefined} />
      </div>
      <div className="text-xs text-slate-500">
        {doc.status === "queued" || doc.status === "uploaded"
          ? "Waiting for the RAG service…"
          : `${STAGE_LABELS[doc.current_stage ?? ""] ?? "Starting"}${p ? ` · stage ${Math.min(p.stages_done + 1, p.stages_total)}/${p.stages_total}` : ""}${
              p?.stage_progress ? ` · ${p.stage_progress.current}/${p.stage_progress.total} ${p.stage_progress.label ?? ""}` : ""
            }`}
      </div>
    </div>
  );
}

export default function DocumentsPanel({ projectId }: { projectId: number }) {
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({
    queryKey: ["documents", projectId],
    queryFn: () => api.documents(projectId),
    refetchInterval: (q) => (q.state.data?.some((d) => ACTIVE.has(d.status)) ? 2000 : false),
  });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["documents", projectId] });
    qc.invalidateQueries({ queryKey: ["project", projectId] });
    qc.invalidateQueries({ queryKey: ["dashboard"] });
  };
  const upload = useMutation<UploadResult, Error, File[]>({ mutationFn: (files) => api.uploadDocuments(projectId, files), onSuccess: refresh });
  const remove = useMutation({ mutationFn: api.deleteDocument, onSuccess: refresh });
  const reprocess = useMutation({ mutationFn: api.reprocessDocument, onSuccess: refresh });

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop: (files) => files.length && upload.mutate(files),
    accept: { "application/pdf": [".pdf"], "text/plain": [".txt"], "text/markdown": [".md"] },
    multiple: true,
    maxFiles: 20,
  });

  return (
    <section className="space-y-4">
      <div
        {...getRootProps()}
        className={clsx(
          "flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-8 text-center transition",
          isDragActive ? "border-indigo-400 bg-indigo-50" : "border-slate-300 bg-white hover:border-indigo-300",
        )}
      >
        <input {...getInputProps()} aria-label="Upload documents" />
        <UploadCloud className={clsx("mb-2 h-8 w-8", isDragActive ? "text-indigo-500" : "text-slate-400")} />
        <p className="text-sm font-medium">{upload.isPending ? "Uploading…" : "Drop documents here or click to browse"}</p>
        <p className="text-xs text-slate-500">PDF, TXT or Markdown · several files at once · max 50 MB each</p>
      </div>
      <ErrorBox error={upload.error} />
      {upload.data?.rejected.length ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          {upload.data.rejected.map((r) => <div key={r.filename}><b>{r.filename}</b>: {r.reason}</div>)}
        </div>
      ) : null}
      <ErrorBox error={error || remove.error || reprocess.error} />

      {isLoading ? (
        <PageLoader />
      ) : !data?.length ? (
        <EmptyState icon={<FileText className="h-8 w-8" />} title="No documents yet">Upload documents to build this project's knowledge base.</EmptyState>
      ) : (
        <Card className="divide-y divide-slate-100">
          {data.map((d) => (
            <div key={d.id} className="flex items-start gap-3 px-4 py-3">
              <FileText className="mt-0.5 h-5 w-5 shrink-0 text-slate-400" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Link to={`/projects/${projectId}/documents/${d.id}`} className="truncate text-sm font-medium hover:text-indigo-600">
                    {d.filename}
                  </Link>
                  <StatusBadge status={d.status} />
                </div>
                <div className="text-xs text-slate-500">
                  {formatBytes(d.size_bytes)}
                  {d.page_count != null && ` · ${d.page_count} pages`}
                  {d.chunk_count != null && ` · ${d.chunk_count} chunks`}
                  {` · uploaded ${timeAgo(d.created_at)}`}
                </div>
                <DocumentProgress doc={d} />
                {d.status === "failed" && d.error && <p className="mt-1 text-xs text-rose-600">{d.error}</p>}
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <Link to={`/projects/${projectId}/documents/${d.id}`} className="rounded-md px-2 py-1 text-xs text-indigo-600 hover:bg-indigo-50">
                  Pipeline
                </Link>
                {(d.status === "failed" || d.status === "completed") && (
                  <button
                    onClick={() => reprocess.mutate(d.id)}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-slate-500 hover:bg-slate-100"
                    title="Run the pipeline again"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                )}
                <ConfirmButton
                  onConfirm={() => remove.mutate(d.id)}
                  label=""
                  icon={<Trash2 className="h-3.5 w-3.5" />}
                  confirmLabel={`Delete "${d.filename}" and its vectors?`}
                />
              </div>
            </div>
          ))}
        </Card>
      )}
    </section>
  );
}
