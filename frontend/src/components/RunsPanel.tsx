import { useQuery } from "@tanstack/react-query";
import { Activity } from "lucide-react";
import { Link } from "react-router-dom";
import { formatDate, formatDuration } from "../lib/format";
import { api } from "../services/api";
import { Card, EmptyState, PageLoader, StatusBadge } from "./ui";

export default function RunsPanel({ projectId }: { projectId: number }) {
  const { data, isLoading } = useQuery({
    queryKey: ["project-runs", projectId],
    queryFn: () => api.projectRuns(projectId),
    refetchInterval: (q) => (q.state.data?.some((r) => r.status === "running") ? 3000 : false),
  });
  if (isLoading) return <PageLoader />;
  if (!data?.length)
    return <EmptyState icon={<Activity className="h-8 w-8" />} title="No pipeline runs yet">Uploads and questions create runs.</EmptyState>;
  return (
    <Card className="divide-y divide-slate-100">
      {data.map((r) => (
        <Link key={r.id} to={`/runs/${r.id}`} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm hover:bg-slate-50">
          <span className="w-16 font-mono text-xs text-slate-400">#{r.id}</span>
          <span className="w-24 font-medium capitalize">{r.kind}</span>
          <StatusBadge status={r.status} />
          <span className="text-slate-500">{formatDuration(r.duration_ms)}</span>
          {r.error && <span className="min-w-0 flex-1 truncate text-xs text-rose-600">{r.error}</span>}
          <span className="ml-auto text-xs text-slate-400">{formatDate(r.created_at)}</span>
        </Link>
      ))}
    </Card>
  );
}
