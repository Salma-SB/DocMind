import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, ChevronRight, FileText, MessagesSquare, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import clsx from "clsx";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import DocumentsPanel from "../components/DocumentsPanel";
import RunsPanel from "../components/RunsPanel";
import ProjectForm from "../components/ProjectForm";
import { Button, Card, ConfirmButton, EmptyState, ErrorBox, Skeleton } from "../components/ui";
import { timeAgo } from "../lib/format";
import { api } from "../services/api";

function ConversationsPanel({ projectId }: { projectId: number }) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const { data, isLoading } = useQuery({ queryKey: ["conversations", projectId], queryFn: () => api.conversations(projectId) });
  const create = useMutation({
    mutationFn: () => api.createConversation(projectId),
    onSuccess: (c) => {
      qc.invalidateQueries({ queryKey: ["conversations", projectId] });
      nav(`/chat/${projectId}/${c.id}`);
    },
  });
  const remove = useMutation({
    mutationFn: api.deleteConversation,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["conversations", projectId] }),
  });

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-500">Questions are answered only from this project's documents.</p>
        <Button onClick={() => create.mutate()} loading={create.isPending}>
          <Plus className="h-4 w-4" /> New conversation
        </Button>
      </div>
      <ErrorBox error={create.error || remove.error} />
      {isLoading ? (
        <div className="space-y-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-16" />
          ))}
        </div>
      ) : !data?.length ? (
        <EmptyState icon={<MessagesSquare className="h-7 w-7" />} title="No conversations">
          Start a conversation to ask questions about this project's documents.
        </EmptyState>
      ) : (
        <Card className="divide-y divide-slate-100 overflow-hidden">
          {data.map((c, i) => (
            <Link
              key={c.id}
              to={`/chat/${projectId}/${c.id}`}
              style={{ animationDelay: `${i * 40}ms` }}
              className="group flex items-center gap-3 px-5 py-3.5 transition hover:bg-slate-50/80 motion-safe:animate-fade-up"
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 ring-1 ring-inset ring-emerald-100 transition-transform group-hover:scale-105">
                <MessagesSquare className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium text-slate-900 group-hover:text-indigo-700">{c.title}</div>
                <div className="text-xs text-slate-500">
                  {c.message_count} messages · {timeAgo(c.updated_at)}
                </div>
              </div>
              <ConfirmButton
                onConfirm={() => remove.mutate(c.id)}
                label=""
                icon={<Trash2 className="h-4 w-4" />}
                confirmLabel={`Delete conversation "${c.title}"?`}
                className="opacity-0 group-hover:opacity-100 focus:opacity-100"
              />
              <ChevronRight className="h-4 w-4 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-slate-500" />
            </Link>
          ))}
        </Card>
      )}
    </section>
  );
}

export function ProjectHeader({ projectId }: { projectId: number }) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const [editing, setEditing] = useState(false);
  const { data: project, isLoading, error } = useQuery({ queryKey: ["project", projectId], queryFn: () => api.project(projectId) });
  const update = useMutation({
    mutationFn: (d: { name: string; description: string }) => api.updateProject(projectId, d),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["project", projectId] });
      qc.invalidateQueries({ queryKey: ["projects"] });
    },
  });
  const remove = useMutation({
    mutationFn: () => api.deleteProject(projectId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["projects"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      nav("/projects");
    },
  });

  if (error) return <ErrorBox error={error} />;
  if (isLoading || !project) return <Skeleton className="h-36" />;
  return (
    <div className="space-y-3">
      <nav className="flex items-center gap-1.5 text-sm text-slate-500 motion-safe:animate-fade-in" aria-label="Breadcrumb">
        <Link to="/projects" className="transition hover:text-slate-900">Projects</Link>
        <ChevronRight className="h-3.5 w-3.5 text-slate-300" />
        <span className="truncate font-medium text-slate-900">{project.name}</span>
      </nav>
      <div className="card relative overflow-hidden p-6 motion-safe:animate-fade-up">
        <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-indigo-100/70 blur-3xl" />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 text-xl font-semibold text-white shadow-lg shadow-indigo-500/25">
              {project.name.trim()[0]?.toUpperCase()}
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-2xl font-semibold tracking-tight">{project.name}</h1>
              <p className="mt-0.5 text-sm text-slate-500">{project.description || "No description"}</p>
              <div className="mt-3 flex flex-wrap gap-2 text-xs">
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 font-medium text-slate-600">
                  <FileText className="h-3.5 w-3.5" /> {project.document_count} documents
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 font-medium text-slate-600">
                  <MessagesSquare className="h-3.5 w-3.5" /> {project.conversation_count} conversations
                </span>
                <span className="inline-flex items-center rounded-full px-1 py-1 text-slate-400">Updated {timeAgo(project.updated_at)}</span>
              </div>
            </div>
          </div>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setEditing(true)}>
              <Pencil className="h-4 w-4" /> Edit
            </Button>
            <Button
              variant="secondary"
              className="hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
              loading={remove.isPending}
              onClick={() => {
                if (window.confirm(`Delete "${project.name}" with all its documents, conversations and vectors?`)) remove.mutate();
              }}
            >
              <Trash2 className="h-4 w-4" /> Delete
            </Button>
          </div>
        </div>
      </div>
      {editing && (
        <ProjectForm
          open
          onClose={() => setEditing(false)}
          initial={project}
          title="Edit project"
          submitLabel="Save"
          onSubmit={(name, description) => update.mutateAsync({ name, description })}
        />
      )}
    </div>
  );
}

const TABS = [
  { id: "documents", label: "Documents", icon: FileText },
  { id: "conversations", label: "Conversations", icon: MessagesSquare },
  { id: "runs", label: "Pipeline runs", icon: Activity },
] as const;

export default function ProjectDetailPage() {
  const projectId = Number(useParams().projectId);
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as (typeof TABS)[number]["id"]) || "documents";
  return (
    <div className="page">
      <ProjectHeader projectId={projectId} />
      <div
        className="inline-flex gap-1 rounded-xl bg-slate-100 p-1 ring-1 ring-inset ring-slate-200/60 motion-safe:animate-fade-up"
        style={{ animationDelay: "80ms" }}
        role="tablist"
      >
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setParams({ tab: t.id })}
            className={clsx(
              "inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition duration-200",
              tab === t.id ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200/60" : "text-slate-500 hover:text-slate-800",
            )}
          >
            <t.icon className={clsx("h-4 w-4", tab === t.id ? "text-indigo-600" : "text-slate-400")} />
            {t.label}
          </button>
        ))}
      </div>
      <div key={tab} className="motion-safe:animate-fade-in">
        {tab === "documents" && <DocumentsPanel projectId={projectId} />}
        {tab === "conversations" && <ConversationsPanel projectId={projectId} />}
        {tab === "runs" && <RunsPanel projectId={projectId} />}
      </div>
    </div>
  );
}
