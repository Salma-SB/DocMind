import clsx from "clsx";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, FileType2, RotateCcw, Trash2, UploadCloud, Workflow } from "lucide-react";
import { useDropzone } from "react-dropzone";
import { Link } from "react-router-dom";
import { formatBytes, STAGE_LABELS, timeAgo } from "../lib/format";
import { api } from "../services/api";
import type { DocumentItem, UploadResult } from "../services/types";
import { Card, ConfirmButton, EmptyState, ErrorBox, Skeleton, StatusBadge } from "./ui";

const ACTIVE = new Set(["uploaded", "queued", "processing"]);

export function DocumentProgress({ doc }: { doc: DocumentItem }) {
  if (!ACTIVE.has(doc.status)) return null;
  const p = doc.progress;
  const pct = p ? (100 * p.stages_done) / Math.max(1, p.stages_total) : 0;
  return (
    <div className="mt-2 space-y-1.5">
      <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
        <div
          className={clsx(
            "relative h-full overflow-hidden rounded-full bg-gradient-to-r from-indigo-500 to-violet-500 transition-all duration-700 ease-out",
            !p && "w-1/12 animate-pulse",
          )}
          style={p ? { width: `${Math.max(pct, 4)}%` } : undefined}
        >
          <span className="absolute inset-0 bg-[linear-gradient(90deg,transparent,rgba(255,255,255,0.5),transparent)] bg-[length:400px_100%] motion-safe:animate-shimmer" />
        </div>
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

function FileIcon({ name }: { name: string }) {
  const ext = name.split(".").pop()?.toLowerCase();
  const tone =
    ext === "pdf"
      ? "bg-rose-50 text-rose-600 ring-rose-100"
      : ext === "md"
        ? "bg-violet-50 text-violet-600 ring-violet-100"
        : "bg-sky-50 text-sky-600 ring-sky-100";
  return (
    <div className={clsx("relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ring-1 ring-inset", tone)}>
      <FileType2 className="h-5 w-5" />
      <span className="absolute -bottom-1 rounded bg-white px-1 text-[9px] font-bold uppercase leading-tight shadow-sm ring-1 ring-slate-200">
        {ext}
      </span>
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
          "group relative flex cursor-pointer flex-col items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed px-6 py-10 text-center transition duration-300",
          isDragActive
            ? "scale-[1.01] border-indigo-400 bg-indigo-50/80 shadow-lg shadow-indigo-500/10"
            : "border-slate-200 bg-white hover:border-indigo-300 hover:bg-indigo-50/30",
        )}
      >
        <input {...getInputProps()} aria-label="Upload documents" />
        <div
          className={clsx(
            "mb-3 flex h-14 w-14 items-center justify-center rounded-2xl transition duration-300",
            isDragActive
              ? "bg-indigo-500 text-white shadow-lg shadow-indigo-500/30"
              : "bg-gradient-to-br from-indigo-50 to-violet-50 text-indigo-500 ring-1 ring-inset ring-indigo-100 group-hover:-translate-y-1",
          )}
        >
          <UploadCloud className={clsx("h-7 w-7", (isDragActive || upload.isPending) && "motion-safe:animate-bounce")} />
        </div>
        <p className="text-sm font-semibold text-slate-900">
          {upload.isPending ? "Uploading…" : isDragActive ? "Release to upload" : "Drop documents here or click to browse"}
        </p>
        <p className="mt-1 text-xs text-slate-500">PDF, TXT or Markdown · several files at once · max 50 MB each</p>
      </div>
      <ErrorBox error={upload.error} />
      {upload.data?.rejected.length ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-800 motion-safe:animate-fade-in">
          {upload.data.rejected.map((r) => <div key={r.filename}><b>{r.filename}</b>: {r.reason}</div>)}
        </div>
      ) : null}
      <ErrorBox error={error || remove.error || reprocess.error} />

      {isLoading ? (
        <div className="space-y-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-[72px]" />
          ))}
        </div>
      ) : !data?.length ? (
        <EmptyState icon={<FileText className="h-7 w-7" />} title="No documents yet">Upload documents to build this project's knowledge base.</EmptyState>
      ) : (
        <Card className="divide-y divide-slate-100 overflow-hidden">
          {data.map((d, i) => (
            <div
              key={d.id}
              style={{ animationDelay: `${i * 40}ms` }}
              className="group flex items-start gap-4 px-5 py-4 transition hover:bg-slate-50/70 motion-safe:animate-fade-up"
            >
              <FileIcon name={d.filename} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Link to={`/projects/${projectId}/documents/${d.id}`} className="truncate text-sm font-semibold text-slate-900 transition hover:text-indigo-600">
                    {d.filename}
                  </Link>
                  <StatusBadge status={d.status} />
                </div>
                <div className="mt-0.5 text-xs text-slate-500">
                  {formatBytes(d.size_bytes)}
                  {d.page_count != null && ` · ${d.page_count} pages`}
                  {d.chunk_count != null && ` · ${d.chunk_count} chunks`}
                  {` · uploaded ${timeAgo(d.created_at)}`}
                </div>
                <DocumentProgress doc={d} />
                {d.status === "failed" && d.error && <p className="mt-1.5 text-xs text-rose-600">{d.error}</p>}
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <Link
                  to={`/projects/${projectId}/documents/${d.id}`}
                  className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-indigo-600 transition hover:bg-indigo-50"
                >
                  <Workflow className="h-3.5 w-3.5" /> Pipeline
                </Link>
                {(d.status === "failed" || d.status === "completed") && (
                  <button
                    onClick={() => reprocess.mutate(d.id)}
                    className="icon-btn"
                    title="Run the pipeline again"
                    aria-label="Reprocess"
                  >
                    <RotateCcw className="h-4 w-4" />
                  </button>
                )}
                <ConfirmButton
                  onConfirm={() => remove.mutate(d.id)}
                  label=""
                  icon={<Trash2 className="h-4 w-4" />}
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
