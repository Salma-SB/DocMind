import clsx from "clsx";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Bot, ChevronDown, FileText, Layers, Workflow } from "lucide-react";
import { useState } from "react";
import ReactMarkdown from "react-markdown";
import { formatDuration, pagesLabel } from "../../lib/format";
import { api } from "../../services/api";
import type { Message } from "../../services/types";
import { Collapsible, HtmlTable, ScoreBar, TextBlock } from "../pipeline/common";
import PipelineView from "../pipeline/PipelineView";
import { Modal, Spinner } from "../ui";

function RetrievedChunks({ runId }: { runId: number }) {
  const { data, isLoading, error } = useQuery({ queryKey: ["run", runId], queryFn: () => api.run(runId) });
  if (isLoading) return <Spinner className="h-4 w-4" />;
  if (error) return <p className="text-xs text-rose-600">{String(error)}</p>;
  const retrieval = data?.trace.stages.find((s) => s.name === "retrieval");
  const results: any[] = retrieval?.output.results ?? [];
  if (!results.length) return <p className="text-xs text-slate-500">No chunks were retrieved.</p>;
  return (
    <div className="space-y-2 motion-safe:animate-fade-in">
      <p className="text-xs text-slate-500">
        {retrieval?.metadata.search_type} search · k={retrieval?.metadata.k} · {retrieval?.output.collection_count} vectors in project ·{" "}
        {formatDuration(retrieval?.duration_ms)}
      </p>
      {results.map((r) => (
        <Collapsible
          key={r.chunk_id}
          title={
            <span className="flex flex-wrap items-center gap-2 text-xs">
              <b>Document {r.rank}</b> {r.filename} <span className="text-slate-500">{pagesLabel(r.pages)}</span>
            </span>
          }
          right={<ScoreBar value={r.similarity} />}
        >
          <TextBlock text={r.raw_text || r.content} maxHeight="max-h-60" />
          {r.tables_html?.map((t: string, i: number) => <div key={i} className="mt-2"><HtmlTable html={t} /></div>)}
        </Collapsible>
      ))}
    </div>
  );
}

function TraceModal({ runId, onClose }: { runId: number; onClose: () => void }) {
  const { data } = useQuery({ queryKey: ["run", runId], queryFn: () => api.run(runId) });
  return (
    <Modal open wide onClose={onClose} title={`Execution trace #${runId}`}>
      <div className="-mx-6 -mb-6 max-h-[75vh] overflow-y-auto rounded-b-2xl border-t border-slate-100 bg-slate-50 p-6">
        {data ? <PipelineView trace={data.trace} /> : <Spinner />}
      </div>
    </Modal>
  );
}

export default function AssistantMessage({ message }: { message: Message }) {
  const [showChunks, setShowChunks] = useState(false);
  const [showTrace, setShowTrace] = useState(false);
  const failed = message.status === "failed";
  const cited = message.citations.filter((c) => c.cited_in_answer);
  const sources = cited.length ? cited : message.citations;

  return (
    <div className="flex gap-3">
      <div
        className={clsx(
          "flex h-8 w-8 shrink-0 items-center justify-center rounded-full",
          failed ? "bg-rose-100 text-rose-600 ring-2 ring-white" : "bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-md shadow-indigo-500/20",
        )}
      >
        {failed ? <AlertTriangle className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
      </div>
      <div className="min-w-0 flex-1 space-y-2.5">
        <div
          className={clsx(
            "markdown rounded-2xl rounded-tl-sm border px-4 py-3 text-sm shadow-sm",
            failed ? "border-rose-200 bg-rose-50 text-rose-800" : "border-slate-200 bg-white text-slate-800",
          )}
        >
          <ReactMarkdown>{message.content}</ReactMarkdown>
        </div>
        {sources.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-medium text-slate-500">Sources:</span>
            {sources.map((c) => (
              <span
                key={c.chunk_id}
                title={c.excerpt}
                className="inline-flex cursor-default items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700 shadow-sm transition hover:-translate-y-0.5 hover:border-indigo-200 hover:text-indigo-700"
              >
                <FileText className="h-3 w-3 text-indigo-400" />[{c.index}] {c.filename} {pagesLabel(c.pages)}
              </span>
            ))}
          </div>
        )}
        {message.pipeline_run_id && (
          <div className="flex flex-wrap gap-2 text-xs">
            <button
              className={clsx(
                "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-medium transition",
                showChunks ? "bg-indigo-50 text-indigo-700" : "text-slate-500 hover:bg-slate-100 hover:text-slate-800",
              )}
              onClick={() => setShowChunks(!showChunks)}
            >
              <Layers className="h-3.5 w-3.5" />
              {showChunks ? "Hide" : "Show"} retrieved chunks
              <ChevronDown className={clsx("h-3.5 w-3.5 transition-transform", showChunks && "rotate-180")} />
            </button>
            <button
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
              onClick={() => setShowTrace(true)}
            >
              <Workflow className="h-3.5 w-3.5" /> Inspect RAG trace
            </button>
          </div>
        )}
        {showChunks && message.pipeline_run_id && <RetrievedChunks runId={message.pipeline_run_id} />}
        {showTrace && message.pipeline_run_id && <TraceModal runId={message.pipeline_run_id} onClose={() => setShowTrace(false)} />}
      </div>
    </div>
  );
}
