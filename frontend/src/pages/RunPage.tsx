import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import PipelineView from "../components/pipeline/PipelineView";
import { ErrorBox, PageLoader } from "../components/ui";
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
  if (!data) return <PageLoader />;
  const question = data.trace.context?.question;
  return (
    <div className="mx-auto max-w-7xl space-y-6 p-6 lg:p-8">
      <button onClick={() => nav(-1)} className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700">
        <ArrowLeft className="h-4 w-4" /> Back
      </button>
      <div>
        <h1 className="text-xl font-semibold">
          {data.kind === "query" ? "Question trace" : "Ingestion trace"} #{data.id}
        </h1>
        {question && <p className="mt-1 text-sm text-slate-600">“{question}”</p>}
        {data.document_id && (
          <Link to={`/projects/${data.project_id}/documents/${data.document_id}`} className="text-sm text-indigo-600 hover:underline">
            Open document
          </Link>
        )}
      </div>
      <PipelineView trace={data.trace} documentId={data.document_id ?? undefined} />
    </div>
  );
}
