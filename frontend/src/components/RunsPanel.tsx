import clsx from "clsx";
import { useQuery } from "@tanstack/react-query";
import { Activity, ChevronRight, FileInput, MessageCircleQuestion } from "lucide-react";
import { Link } from "react-router-dom";
import { formatDate, formatDuration } from "../lib/format";
import { api } from "../services/api";
import { Card, EmptyState, Skeleton, StatusBadge } from "./ui";

export default function RunsPanel({ projectId }: { projectId: number }) {
  const { data, isLoading } = useQuery({
    queryKey: ["project-runs", projectId],
    queryFn: () => api.projectRuns(projectId),
    refetchInterval: (q) => (q.state.data?.some((r) => r.status === "running") ? 3000 : false),
  });
  if (isLoading)
    return (
      <div className="space-y-2">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-14" />
        ))}
      </div>
    );
  if (!data?.length)
    return <EmptyState icon={<Activity className="h-7 w-7" />} title="No pipeline runs yet">Uploads and questions create runs.</EmptyState>;
  return (
    <Card className="divide-y divide-slate-100 overflow-hidden">
      {data.map((r, i) => {
        const Icon = r.kind === "query" ? MessageCircleQuestion : FileInput;
        return (
          <Link
            key={r.id}
            to={`/runs/${r.id}`}
            style={{ animationDelay: `${Math.min(i, 12) * 30}ms` }}
            className="group flex flex-wrap items-center gap-3 px-5 py-3.5 text-sm transition hover:bg-slate-50/80 motion-safe:animate-fade-up"
          >
            <div
              className={clsx(
                "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset",
                r.kind === "query" ? "bg-emerald-50 text-emerald-600 ring-emerald-100" : "bg-sky-50 text-sky-600 ring-sky-100",
              )}
            >
              <Icon className="h-4 w-4" />
            </div>
            <span className="w-24 font-medium capitalize text-slate-900">{r.kind}</span>
            <span className="w-14 font-mono text-xs text-slate-400">#{r.id}</span>
            <StatusBadge status={r.status} />
            <span className="font-mono text-xs tabular-nums text-slate-500">{formatDuration(r.duration_ms)}</span>
            {r.error && <span className="min-w-0 flex-1 truncate text-xs text-rose-600">{r.error}</span>}
            <span className="ml-auto text-xs text-slate-400">{formatDate(r.created_at)}</span>
            <ChevronRight className="h-4 w-4 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-slate-500" />
          </Link>
        );
      })}
    </Card>
  );
}
