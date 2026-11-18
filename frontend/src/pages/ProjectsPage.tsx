import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, FolderKanban, MessagesSquare, Plus } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import ProjectForm from "../components/ProjectForm";
import { Button, Card, EmptyState, ErrorBox, PageLoader } from "../components/ui";
import { timeAgo } from "../lib/format";
import { api } from "../services/api";

export default function ProjectsPage() {
  const qc = useQueryClient();
  const nav = useNavigate();
  const [creating, setCreating] = useState(false);
  const { data, isLoading, error } = useQuery({ queryKey: ["projects"], queryFn: api.projects });
  const create = useMutation({
    mutationFn: ({ name, description }: { name: string; description: string }) => api.createProject(name, description),
    onSuccess: (p) => {
      qc.invalidateQueries({ queryKey: ["projects"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      nav(`/projects/${p.id}`);
    },
  });

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6 lg:p-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Projects</h1>
          <p className="text-sm text-slate-500">Each project has its own documents, conversations and vector index.</p>
        </div>
        <Button onClick={() => setCreating(true)}>
          <Plus className="h-4 w-4" /> New project
        </Button>
      </div>
      <ErrorBox error={error} />
      {isLoading ? (
        <PageLoader />
      ) : !data?.length ? (
        <EmptyState icon={<FolderKanban className="h-8 w-8" />} title="No projects yet">
          Create a project to upload documents and start asking questions.
        </EmptyState>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data.map((p) => (
            <Link key={p.id} to={`/projects/${p.id}`}>
              <Card className="h-full p-5 transition hover:border-indigo-300 hover:shadow-md">
                <div className="flex items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                    <FolderKanban className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="truncate font-semibold">{p.name}</h3>
                    <p className="line-clamp-2 text-sm text-slate-500">{p.description || "No description"}</p>
                  </div>
                </div>
                <div className="mt-4 flex items-center gap-4 text-xs text-slate-500">
                  <span className="flex items-center gap-1"><FileText className="h-3.5 w-3.5" />{p.document_count} docs</span>
                  <span className="flex items-center gap-1"><MessagesSquare className="h-3.5 w-3.5" />{p.conversation_count} chats</span>
                  <span className="ml-auto">{timeAgo(p.updated_at)}</span>
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
      {creating && (
        <ProjectForm
          open
          onClose={() => setCreating(false)}
          title="New project"
          submitLabel="Create"
          onSubmit={(name, description) => create.mutateAsync({ name, description })}
        />
      )}
    </div>
  );
}
