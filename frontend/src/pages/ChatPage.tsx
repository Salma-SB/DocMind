import clsx from "clsx";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Filter, MessagesSquare, Pencil, Plus, Send, Trash2, User } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import AssistantMessage from "../components/chat/AssistantMessage";
import { Button, EmptyState, ErrorBox, Spinner } from "../components/ui";
import { timeAgo } from "../lib/format";
import { api } from "../services/api";
import type { Message } from "../services/types";

function ConversationList({ projectId, activeId }: { projectId: number; activeId?: number }) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const { data } = useQuery({ queryKey: ["conversations", projectId], queryFn: () => api.conversations(projectId) });
  const invalidate = () => qc.invalidateQueries({ queryKey: ["conversations", projectId] });
  const create = useMutation({
    mutationFn: () => api.createConversation(projectId),
    onSuccess: (c) => {
      invalidate();
      nav(`/chat/${projectId}/${c.id}`);
    },
  });
  const rename = useMutation({ mutationFn: ({ id, title }: { id: number; title: string }) => api.renameConversation(id, title), onSuccess: invalidate });
  const remove = useMutation({
    mutationFn: api.deleteConversation,
    onSuccess: (_, id) => {
      invalidate();
      if (id === activeId) nav(`/chat/${projectId}`);
    },
  });

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Button className="mb-3 w-full" onClick={() => create.mutate()} loading={create.isPending}>
        <Plus className="h-4 w-4" /> New conversation
      </Button>
      <div className="mb-2 space-y-1">
        <ErrorBox error={create.error || rename.error || remove.error} />
      </div>
      <div className="min-h-0 flex-1 space-y-1 overflow-y-auto">
        {data?.length === 0 && <p className="px-2 text-xs text-slate-500">No conversations yet.</p>}
        {data?.map((c) => (
          <div
            key={c.id}
            className={clsx(
              "group flex items-center gap-1 rounded-lg px-2 py-2 text-sm",
              c.id === activeId ? "bg-indigo-50 text-indigo-700" : "hover:bg-slate-100",
            )}
          >
            <Link to={`/chat/${projectId}/${c.id}`} className="min-w-0 flex-1">
              <div className="truncate font-medium">{c.title}</div>
              <div className="text-xs text-slate-400">{c.message_count} msgs · {timeAgo(c.updated_at)}</div>
            </Link>
            <button
              className="hidden rounded p-1 text-slate-400 hover:text-slate-700 group-hover:block"
              aria-label="Rename"
              onClick={() => {
                const t = window.prompt("Conversation title", c.title);
                if (t?.trim()) rename.mutate({ id: c.id, title: t.trim() });
              }}
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
            <button
              className="hidden rounded p-1 text-slate-400 hover:text-rose-600 group-hover:block"
              aria-label="Delete"
              onClick={() => window.confirm(`Delete "${c.title}"?`) && remove.mutate(c.id)}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

function Thread({ projectId, conversationId }: { projectId: number; conversationId: number }) {
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const [docFilter, setDocFilter] = useState<number[]>([]);
  const bottom = useRef<HTMLDivElement>(null);
  const key = ["messages", conversationId];
  const { data: messages, isLoading, error } = useQuery({ queryKey: key, queryFn: () => api.messages(conversationId) });
  const { data: docs } = useQuery({ queryKey: ["documents", projectId], queryFn: () => api.documents(projectId) });
  const ready = docs?.filter((d) => d.status === "completed") ?? [];
  const processing = docs?.filter((d) => ["queued", "processing", "uploaded"].includes(d.status)).length ?? 0;

  const send = useMutation({
    mutationFn: (content: string) => api.sendMessage(conversationId, content, docFilter),
    onMutate: (content) => {
      const optimistic: Message = {
        id: -Date.now(), conversation_id: conversationId, role: "user", content, status: "completed",
        citations: [], pipeline_run_id: null, created_at: new Date().toISOString(),
      };
      qc.setQueryData<Message[]>(key, (old) => [...(old ?? []), optimistic]);
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: key });
      qc.invalidateQueries({ queryKey: ["conversations", projectId] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });

  // Braces matter: an effect must not return anything but a cleanup function
  // (recent browsers return a Promise from scrollIntoView).
  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages?.length, send.isPending]);

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    const content = text.trim();
    if (!content || send.isPending) return;
    setText("");
    send.mutate(content);
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-4 py-6 lg:px-8">
        <ErrorBox error={error} />
        {isLoading && <Spinner />}
        {messages?.length === 0 && (
          <EmptyState icon={<MessagesSquare className="h-8 w-8" />} title="Ask a question">
            Answers are generated only from the documents of this project, with citations.
          </EmptyState>
        )}
        {messages?.map((m) =>
          m.role === "user" ? (
            <div key={m.id} className="flex justify-end gap-3">
              <div className="max-w-[80%] whitespace-pre-wrap rounded-2xl rounded-tr-sm bg-indigo-600 px-4 py-2.5 text-sm text-white">{m.content}</div>
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-200 text-slate-600"><User className="h-4 w-4" /></div>
            </div>
          ) : (
            <AssistantMessage key={m.id} message={m} />
          ),
        )}
        {send.isPending && (
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Spinner className="h-4 w-4" /> Waiting for the RAG service (retrieval, augmentation, generation)…
          </div>
        )}
        <ErrorBox error={send.error} />
        <div ref={bottom} />
      </div>

      <form onSubmit={submit} className="border-t border-slate-200 bg-white px-4 py-3 lg:px-8">
        {ready.length === 0 && (
          <p className="mb-2 text-xs text-amber-700">
            {processing > 0 ? `${processing} document(s) still processing. ` : "This project has no processed documents yet. "}
            Questions can only be answered from processed documents.
          </p>
        )}
        {filterOpen && ready.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {ready.map((d) => (
              <label key={d.id} className={clsx("cursor-pointer rounded-full border px-2 py-0.5 text-xs", docFilter.includes(d.id) ? "border-indigo-400 bg-indigo-50 text-indigo-700" : "border-slate-200")}>
                <input
                  type="checkbox"
                  className="sr-only"
                  checked={docFilter.includes(d.id)}
                  onChange={() => setDocFilter((f) => (f.includes(d.id) ? f.filter((x) => x !== d.id) : [...f, d.id]))}
                />
                {d.filename}
              </label>
            ))}
            <span className="text-xs text-slate-400">{docFilter.length ? "only selected documents are searched" : "all documents are searched"}</span>
          </div>
        )}
        <div className="flex items-end gap-2">
          <button
            type="button"
            onClick={() => setFilterOpen(!filterOpen)}
            className={clsx("rounded-lg p-2.5", docFilter.length ? "bg-indigo-50 text-indigo-600" : "text-slate-400 hover:bg-slate-100")}
            aria-label="Filter documents"
            title="Restrict to specific documents"
          >
            <Filter className="h-4 w-4" />
          </button>
          <textarea
            className="input min-h-[44px] flex-1 resize-none"
            rows={1}
            maxLength={4000}
            placeholder="Ask a question about this project's documents…"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKey}
            aria-label="Message"
          />
          <Button type="submit" disabled={!text.trim()} loading={send.isPending} aria-label="Send">
            <Send className="h-4 w-4" />
          </Button>
        </div>
      </form>
    </div>
  );
}

export default function ChatPage() {
  const params = useParams();
  const nav = useNavigate();
  const projectId = params.projectId ? Number(params.projectId) : undefined;
  const conversationId = params.conversationId ? Number(params.conversationId) : undefined;
  const { data: projects, isLoading } = useQuery({ queryKey: ["projects"], queryFn: api.projects });

  useEffect(() => {
    if (!projectId && projects?.length) nav(`/chat/${projects[0].id}`, { replace: true });
  }, [projectId, projects, nav]);

  if (isLoading) return <div className="p-8"><Spinner /></div>;
  if (!projects?.length)
    return (
      <div className="p-8">
        <EmptyState icon={<MessagesSquare className="h-8 w-8" />} title="No projects">
          <Link to="/projects" className="text-indigo-600 hover:underline">Create a project</Link> first.
        </EmptyState>
      </div>
    );

  return (
    <div className="flex h-full min-h-0 flex-col md:flex-row">
      <aside className="flex max-h-72 shrink-0 flex-col border-b border-slate-200 bg-white p-3 md:max-h-none md:w-72 md:border-b-0 md:border-r">
        <label className="label" htmlFor="project-select">Project</label>
        <select
          id="project-select"
          className="input mb-3"
          value={projectId ?? ""}
          onChange={(e) => nav(`/chat/${e.target.value}`)}
        >
          {projects.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
        {projectId && <ConversationList projectId={projectId} activeId={conversationId} />}
      </aside>
      {projectId && conversationId ? (
        <Thread key={conversationId} projectId={projectId} conversationId={conversationId} />
      ) : (
        <div className="flex flex-1 items-center justify-center p-8">
          <EmptyState icon={<MessagesSquare className="h-8 w-8" />} title="Select or create a conversation">
            Each project can have several conversations.
          </EmptyState>
        </div>
      )}
    </div>
  );
}
