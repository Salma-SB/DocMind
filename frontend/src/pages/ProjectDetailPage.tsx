import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, MessagesSquare, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import clsx from "clsx";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import DocumentsPanel from "../components/DocumentsPanel";
import RunsPanel from "../components/RunsPanel";
import ProjectForm from "../components/ProjectForm";
import { Button, Card, ConfirmButton, EmptyState, ErrorBox, PageLoader } from "../components/ui";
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
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-500">Questions are answered only from this project's documents.</p>
        <Button variant="secondary" onClick={() => create.mutate()} loading={create.isPending}>
          <Plus className="h-4 w-4" /> New conversation
        </Button>
      </div>
      <ErrorBox error={create.error || remove.error} />
      {isLoading ? (
        <PageLoader />
      ) : !data?.length ? (
        <EmptyState icon={<MessagesSquare className="h-8 w-8" />} title="No conversations">
          Start a conversation to ask questions about this project's documents.
        </EmptyState>
      ) : (
        <Card className="divide-y divide-slate-100">
          {data.map((c) => (
            <Link key={c.id} to={`/chat/${projectId}/${c.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50">
              <MessagesSquare className="h-4 w-4 text-slate-400" />
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{c.title}</span>
              <span className="text-xs text-slate-500">{c.message_count} messages</span>
              <span className="text-xs text-slate-400">{timeAgo(c.updated_at)}</span>
              <ConfirmButton
                onConfirm={() => remove.mutate(c.id)}
                label=""
                icon={<Trash2 className="h-3.5 w-3.5" />}
                confirmLabel={`Delete conversation "${c.title}"?`}
              />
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
  if (isLoading || !project) return <PageLoader />;
  return (
    <div className="space-y-2">
      <Link to="/projects" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700">
        <ArrowLeft className="h-4 w-4" /> Projects
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-semibold">{project.name}</h1>
          <p className="text-sm text-slate-500">{project.description || "No description"}</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => setEditing(true)}>
            <Pencil className="h-4 w-4" /> Edit
          </Button>
          <Button
            variant="danger"
            loading={remove.isPending}
            onClick={() => {
              if (window.confirm(`Delete "${project.name}" with all its documents, conversations and vectors?`)) remove.mutate();
            }}
          >
            <Trash2 className="h-4 w-4" /> Delete
          </Button>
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
  { id: "documents", label: "Documents" },
  { id: "conversations", label: "Conversations" },
  { id: "runs", label: "Pipeline runs" },
] as const;

export default function ProjectDetailPage() {
  const projectId = Number(useParams().projectId);
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as (typeof TABS)[number]["id"]) || "documents";
  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6 lg:p-8">
      <ProjectHeader projectId={projectId} />
      <div className="flex gap-1 border-b border-slate-200" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setParams({ tab: t.id })}
            className={clsx(
              "-mb-px border-b-2 px-4 py-2 text-sm font-medium",
              tab === t.id ? "border-indigo-600 text-indigo-600" : "border-transparent text-slate-500 hover:text-slate-700",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === "documents" && <DocumentsPanel projectId={projectId} />}
      {tab === "conversations" && <ConversationsPanel projectId={projectId} />}
      {tab === "runs" && <RunsPanel projectId={projectId} />}
    </div>
  );
}
