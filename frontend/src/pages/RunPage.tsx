import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ExternalLink, FileInput, MessageCircleQuestion } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import PipelineView from "../components/pipeline/PipelineView";
import { ErrorBox, PageHeader, Skeleton } from "../components/ui";
import { api } from "../services/api";

export default function RunPage() {
  const runId = Number(useParams().runId);
  const nav = useNavigate();
  const { data, error } = useQuery({
    queryKey: ["run", runId],
    queryFn: () => api.run(runId),
    refetchInterval: (q) => (q.state.data?.status === "running" ? 1500 : false),
  });
  if (error) return <div className="p-8"><ErrorBox error={error} /></div>;
  if (!data)
    return (
      <div className="page-wide">
        <Skeleton className="h-20" />
        <Skeleton className="h-72" />
      </div>
    );
  const question = data.trace.context?.question;
  return (
    <div className="page-wide">
      <button onClick={() => nav(-1)} className="group inline-flex items-center gap-1.5 text-sm text-slate-500 transition hover:text-slate-900">
        <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-0.5" /> Back
      </button>
      <PageHeader
        icon={data.kind === "query" ? <MessageCircleQuestion className="h-6 w-6" /> : <FileInput className="h-6 w-6" />}
        eyebrow="Execution trace"
        title={`${data.kind === "query" ? "Question trace" : "Ingestion trace"} #${data.id}`}
        description={question ? <span className="italic text-slate-600">“{question}”</span> : undefined}
        actions={
          data.document_id ? (
            <Link
              to={`/projects/${data.project_id}/documents/${data.document_id}`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50"
            >
              <ExternalLink className="h-4 w-4" /> Open document
            </Link>
          ) : undefined
        }
      />
      <PipelineView trace={data.trace} documentId={data.document_id ?? undefined} />
    </div>
  );
}
