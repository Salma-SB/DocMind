import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, MessagesSquare, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import ProjectForm from "../components/ProjectForm";
import { Button, Card, ConfirmButton, EmptyState, ErrorBox, PageLoader, StatusBadge } from "../components/ui";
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
        <h2 className="text-base font-semibold">Conversations</h2>
        <Button variant="secondary" onClick={() => create.mutate()} loading={create.isPending}>
          <Plus className="h-4 w-4" /> New conversation
        </Button>
      </div>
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

function DocumentsSummary({ projectId }: { projectId: number }) {
  const { data } = useQuery({ queryKey: ["documents", projectId], queryFn: () => api.documents(projectId) });
  return (
    <section className="space-y-3">
      <h2 className="text-base font-semibold">Documents</h2>
      {!data?.length ? (
        <p className="text-sm text-slate-500">No documents yet.</p>
      ) : (
        <Card className="divide-y divide-slate-100">
          {data.map((d) => (
            <div key={d.id} className="flex items-center gap-3 px-4 py-3 text-sm">
              <span className="min-w-0 flex-1 truncate">{d.filename}</span>
              <StatusBadge status={d.status} />
            </div>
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

export default function ProjectDetailPage() {
  const projectId = Number(useParams().projectId);
  return (
    <div className="mx-auto max-w-6xl space-y-8 p-6 lg:p-8">
      <ProjectHeader projectId={projectId} />
      <DocumentsSummary projectId={projectId} />
      <ConversationsPanel projectId={projectId} />
    </div>
  );
}
