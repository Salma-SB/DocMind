import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, Clock, FileText, FolderKanban, MessagesSquare, Plus, Search } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import ProjectForm from "../components/ProjectForm";
import { Button, EmptyState, ErrorBox, PageHeader, Skeleton } from "../components/ui";
import { timeAgo } from "../lib/format";
import { api } from "../services/api";

const ACCENTS = [
  "from-indigo-500 to-violet-500",
  "from-sky-500 to-cyan-500",
  "from-emerald-500 to-teal-500",
  "from-amber-500 to-orange-500",
  "from-rose-500 to-pink-500",
  "from-fuchsia-500 to-purple-500",
];

export default function ProjectsPage() {
  const qc = useQueryClient();
  const nav = useNavigate();
  const [creating, setCreating] = useState(false);
  const [query, setQuery] = useState("");
  const { data, isLoading, error } = useQuery({ queryKey: ["projects"], queryFn: api.projects });
  const create = useMutation({
    mutationFn: ({ name, description }: { name: string; description: string }) => api.createProject(name, description),
    onSuccess: (p) => {
      qc.invalidateQueries({ queryKey: ["projects"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      nav(`/projects/${p.id}`);
    },
  });

  const q = query.trim().toLowerCase();
  const visible = data?.filter((p) => !q || p.name.toLowerCase().includes(q) || p.description?.toLowerCase().includes(q));

  return (
    <div className="page">
      <PageHeader
        icon={<FolderKanban className="h-6 w-6" />}
        title="Projects"
        description="Each project has its own documents, conversations and vector index."
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus className="h-4 w-4" /> New project
          </Button>
        }
      />
      <ErrorBox error={error} />

      {data && data.length > 3 && (
        <div className="relative max-w-sm motion-safe:animate-fade-up" style={{ animationDelay: "60ms" }}>
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            className="input pl-10"
            placeholder="Search projects…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search projects"
          />
        </div>
      )}

      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-44" />
          ))}
        </div>
      ) : !data?.length ? (
        <EmptyState icon={<FolderKanban className="h-7 w-7" />} title="No projects yet">
          Create a project to upload documents and start asking questions.
          <div className="mt-5">
            <Button onClick={() => setCreating(true)}>
              <Plus className="h-4 w-4" /> Create your first project
            </Button>
          </div>
        </EmptyState>
      ) : !visible?.length ? (
        <p className="py-10 text-center text-sm text-slate-500">No project matches “{query}”.</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((p, i) => {
            const accent = ACCENTS[p.id % ACCENTS.length];
            return (
              <Link
                key={p.id}
                to={`/projects/${p.id}`}
                style={{ animationDelay: `${80 + i * 50}ms` }}
                className="card card-hover group relative flex flex-col overflow-hidden p-5 motion-safe:animate-fade-up"
              >
                <div className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${accent} opacity-80`} />
                <div className="flex items-start gap-3">
                  <div
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${accent} text-base font-semibold text-white shadow-md transition-transform duration-300 group-hover:scale-105`}
                  >
                    {p.name.trim()[0]?.toUpperCase() ?? <FolderKanban className="h-5 w-5" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate font-semibold text-slate-900 group-hover:text-indigo-700">{p.name}</h3>
                    <p className="mt-0.5 line-clamp-2 text-sm text-slate-500">{p.description || "No description"}</p>
                  </div>
                  <ArrowUpRight className="h-4 w-4 shrink-0 text-slate-300 transition duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-indigo-500" />
                </div>
                <div className="mt-auto flex items-center gap-2 pt-5 text-xs">
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-1 font-medium text-slate-600">
                    <FileText className="h-3.5 w-3.5" />
                    {p.document_count} docs
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-1 font-medium text-slate-600">
                    <MessagesSquare className="h-3.5 w-3.5" />
                    {p.conversation_count} chats
                  </span>
                  <span className="ml-auto inline-flex items-center gap-1 text-slate-400">
                    <Clock className="h-3.5 w-3.5" />
                    {timeAgo(p.updated_at)}
                  </span>
                </div>
              </Link>
            );
          })}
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
