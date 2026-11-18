import { useQuery } from "@tanstack/react-query";
import { FileText, FolderKanban, MessageSquare, MessagesSquare } from "lucide-react";
import { Link } from "react-router-dom";
import { Card, EmptyState, ErrorBox, PageLoader, StatusBadge } from "../components/ui";
import { useAuth } from "../hooks/useAuth";
import { timeAgo } from "../lib/format";
import { api } from "../services/api";

function Stat({ label, value, icon: Icon }: { label: string; value: number; icon: typeof FileText }) {
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-slate-500">{label}</span>
        <Icon className="h-5 w-5 text-indigo-500" />
      </div>
      <div className="mt-2 text-3xl font-semibold tabular-nums">{value}</div>
    </Card>
  );
}

export default function DashboardPage() {
  const { user } = useAuth();
  const { data, isLoading, error } = useQuery({ queryKey: ["dashboard"], queryFn: api.dashboard, refetchInterval: 10_000 });

  return (
    <div className="mx-auto max-w-6xl space-y-8 p-6 lg:p-8">
      <div>
        <h1 className="text-2xl font-semibold">Welcome{user?.full_name ? `, ${user.full_name}` : ""}</h1>
        <p className="text-sm text-slate-500">Overview of your projects, documents and conversations.</p>
      </div>
      <ErrorBox error={error} />
      {isLoading || !data ? (
        <PageLoader />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Projects" value={data.totals.projects} icon={FolderKanban} />
            <Stat label="Documents" value={data.totals.documents} icon={FileText} />
            <Stat label="Conversations" value={data.totals.conversations} icon={MessagesSquare} />
            <Stat label="Messages" value={data.totals.messages} icon={MessageSquare} />
          </div>

          {Object.keys(data.documents_by_status).length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-sm text-slate-500">
              Documents by status:
              {Object.entries(data.documents_by_status).map(([s, n]) => (
                <StatusBadge key={s} status={s} label={`${s} · ${n}`} />
              ))}
            </div>
          )}

          <section>
            <h2 className="mb-3 text-base font-semibold">Recent activity</h2>
            {data.recent_activity.length === 0 ? (
              <EmptyState icon={<FolderKanban className="h-8 w-8" />} title="Nothing here yet">
                <Link to="/projects" className="text-indigo-600 hover:underline">Create a project</Link> and upload documents to get started.
              </EmptyState>
            ) : (
              <Card className="divide-y divide-slate-100">
                {data.recent_activity.map((a) => (
                  <Link
                    key={`${a.type}-${a.id}`}
                    to={a.type === "document" ? `/projects/${a.project_id}/documents/${a.id}` : `/chat/${a.project_id}/${a.id}`}
                    className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50"
                  >
                    {a.type === "document" ? (
                      <FileText className="h-4 w-4 shrink-0 text-slate-400" />
                    ) : (
                      <MessagesSquare className="h-4 w-4 shrink-0 text-slate-400" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{a.title}</div>
                      <div className="text-xs text-slate-500">{a.project_name}</div>
                    </div>
                    {a.status && <StatusBadge status={a.status} />}
                    <span className="shrink-0 text-xs text-slate-400">{timeAgo(a.at)}</span>
                  </Link>
                ))}
              </Card>
            )}
          </section>
        </>
      )}
    </div>
  );
}
