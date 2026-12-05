import clsx from "clsx";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, FileText, Filter, MessagesSquare, Pencil, Plus, Send, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import AssistantMessage from "../components/chat/AssistantMessage";
import { Button, EmptyState, ErrorBox, Skeleton, Spinner } from "../components/ui";
import { useAuth } from "../hooks/useAuth";
import { timeAgo } from "../lib/format";
import { api } from "../services/api";
import type { Message } from "../services/types";

const SUGGESTIONS = ["Summarize the main points of these documents", "What are the key findings?", "List the important figures and tables"];

function ConversationList({ projectId, activeId }: { projectId: number; activeId?: number }) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const { data, isLoading } = useQuery({ queryKey: ["conversations", projectId], queryFn: () => api.conversations(projectId) });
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
      <div className="mb-1.5 px-2 text-[11px] font-medium uppercase tracking-wider text-slate-400">History</div>
      <div className="-mx-1 min-h-0 flex-1 space-y-0.5 overflow-y-auto px-1">
        {isLoading && [0, 1, 2].map((i) => <Skeleton key={i} className="mb-1 h-12 rounded-xl" />)}
        {data?.length === 0 && <p className="px-2 text-xs text-slate-500">No conversations yet.</p>}
        {data?.map((c, i) => {
          const active = c.id === activeId;
          return (
            <div
              key={c.id}
              style={{ animationDelay: `${Math.min(i, 10) * 30}ms` }}
              className={clsx(
                "group relative flex items-center gap-1 rounded-xl px-2.5 py-2 text-sm transition motion-safe:animate-fade-up",
                active ? "bg-indigo-50 text-indigo-900 ring-1 ring-inset ring-indigo-100" : "text-slate-700 hover:bg-slate-100/80",
              )}
            >
              {active && <span className="absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-indigo-500" />}
              <Link to={`/chat/${projectId}/${c.id}`} className="min-w-0 flex-1">
                <div className="truncate font-medium">{c.title}</div>
                <div className={clsx("text-xs", active ? "text-indigo-500/80" : "text-slate-400")}>
                  {c.message_count} msgs · {timeAgo(c.updated_at)}
                </div>
              </Link>
              <button
                className="hidden rounded-lg p-1.5 text-slate-400 transition hover:bg-white hover:text-slate-700 group-hover:block"
                aria-label="Rename"
                onClick={() => {
                  const t = window.prompt("Conversation title", c.title);
                  if (t?.trim()) rename.mutate({ id: c.id, title: t.trim() });
                }}
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button
                className="hidden rounded-lg p-1.5 text-slate-400 transition hover:bg-white hover:text-rose-600 group-hover:block"
                aria-label="Delete"
                onClick={() => window.confirm(`Delete "${c.title}"?`) && remove.mutate(c.id)}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function TypingIndicator() {
  return (
    <div className="flex gap-3 motion-safe:animate-fade-up">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-md shadow-indigo-500/20">
        <Bot className="h-4 w-4" />
      </div>
      <div className="rounded-2xl rounded-tl-sm border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <div className="flex items-center gap-3">
          <span className="flex gap-1">
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                className="h-1.5 w-1.5 rounded-full bg-indigo-400 motion-safe:animate-typing-dot"
                style={{ animationDelay: `${i * 0.15}s` }}
              />
            ))}
          </span>
          <span className="text-xs text-slate-500">Retrieving, augmenting and generating…</span>
        </div>
      </div>
    </div>
  );
}

function Thread({ projectId, conversationId }: { projectId: number; conversationId: number }) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const [text, setText] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const [docFilter, setDocFilter] = useState<number[]>([]);
  const bottom = useRef<HTMLDivElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const key = ["messages", conversationId];
  const { data: messages, isLoading, error } = useQuery({ queryKey: key, queryFn: () => api.messages(conversationId) });
  const { data: docs } = useQuery({ queryKey: ["documents", projectId], queryFn: () => api.documents(projectId) });
  const ready = docs?.filter((d) => d.status === "completed") ?? [];
  const processing = docs?.filter((d) => ["queued", "processing", "uploaded"].includes(d.status)).length ?? 0;
  const userInitial = (user?.full_name || user?.email || "?").trim()[0]?.toUpperCase();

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

  // Grow the composer with its content.
  useEffect(() => {
    const el = textarea.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [text]);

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
    <div className="flex min-h-0 flex-1 flex-col bg-gradient-to-b from-slate-50 to-white">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 lg:px-8">
          <ErrorBox error={error} />
          {isLoading && (
            <div className="space-y-4">
              <Skeleton className="ml-auto h-12 w-2/3" />
              <Skeleton className="h-28 w-5/6" />
            </div>
          )}
          {messages?.length === 0 && (
            <div className="flex flex-col items-center pt-10 text-center motion-safe:animate-fade-up">
              <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-xl shadow-indigo-500/25 motion-safe:animate-float">
                <MessagesSquare className="h-8 w-8" />
              </div>
              <h2 className="text-xl font-semibold tracking-tight text-slate-900">Ask a question</h2>
              <p className="mt-1 max-w-md text-sm text-slate-500">
                Answers are generated only from the documents of this project, with citations.
              </p>
              {ready.length > 0 && (
                <div className="mt-6 flex max-w-xl flex-wrap justify-center gap-2">
                  {SUGGESTIONS.map((s, i) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => {
                        setText(s);
                        textarea.current?.focus();
                      }}
                      style={{ animationDelay: `${150 + i * 70}ms` }}
                      className="rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-600 shadow-sm transition hover:-translate-y-0.5 hover:border-indigo-200 hover:text-indigo-700 hover:shadow motion-safe:animate-fade-up"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          {messages?.map((m) =>
            m.role === "user" ? (
              <div key={m.id} className="flex justify-end gap-3 motion-safe:animate-fade-up">
                <div className="max-w-[80%] whitespace-pre-wrap rounded-2xl rounded-tr-sm bg-gradient-to-br from-indigo-500 to-indigo-600 px-4 py-2.5 text-sm leading-relaxed text-white shadow-md shadow-indigo-500/20">
                  {m.content}
                </div>
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-800 text-xs font-semibold text-white ring-2 ring-white">
                  {userInitial}
                </div>
              </div>
            ) : (
              <div key={m.id} className="motion-safe:animate-fade-up">
                <AssistantMessage message={m} />
              </div>
            ),
          )}
          {send.isPending && <TypingIndicator />}
          <ErrorBox error={send.error} />
          <div ref={bottom} />
        </div>
      </div>

      <div className="px-4 pb-4 pt-2 lg:px-8">
        <form onSubmit={submit} className="mx-auto max-w-3xl">
          {ready.length === 0 && (
            <p className="mb-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 ring-1 ring-inset ring-amber-200">
              {processing > 0 ? `${processing} document(s) still processing. ` : "This project has no processed documents yet. "}
              Questions can only be answered from processed documents.
            </p>
          )}
          <div className="rounded-2xl border border-slate-200 bg-white p-2 shadow-lift transition focus-within:border-indigo-300 focus-within:ring-4 focus-within:ring-indigo-500/10">
            {filterOpen && ready.length > 0 && (
              <div className="mb-2 flex flex-wrap items-center gap-1.5 border-b border-slate-100 px-1 pb-2 motion-safe:animate-fade-in">
                {ready.map((d) => (
                  <label
                    key={d.id}
                    className={clsx(
                      "inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition",
                      docFilter.includes(d.id)
                        ? "border-indigo-300 bg-indigo-50 text-indigo-700"
                        : "border-slate-200 text-slate-600 hover:border-slate-300",
                    )}
                  >
                    <input
                      type="checkbox"
                      className="sr-only"
                      checked={docFilter.includes(d.id)}
                      onChange={() => setDocFilter((f) => (f.includes(d.id) ? f.filter((x) => x !== d.id) : [...f, d.id]))}
                    />
                    <FileText className="h-3 w-3" />
                    {d.filename}
                  </label>
                ))}
                <span className="text-xs text-slate-400">
                  {docFilter.length ? "only selected documents are searched" : "all documents are searched"}
                </span>
              </div>
            )}
            <div className="flex items-end gap-2">
              <button
                type="button"
                onClick={() => setFilterOpen(!filterOpen)}
                className={clsx(
                  "relative rounded-xl p-2.5 transition",
                  docFilter.length || filterOpen ? "bg-indigo-50 text-indigo-600" : "text-slate-400 hover:bg-slate-100 hover:text-slate-600",
                )}
                aria-label="Filter documents"
                title="Restrict to specific documents"
              >
                <Filter className="h-4 w-4" />
                {docFilter.length > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-indigo-600 px-1 text-[10px] font-semibold text-white">
                    {docFilter.length}
                  </span>
                )}
              </button>
              <textarea
                ref={textarea}
                className="max-h-[200px] min-h-[42px] flex-1 resize-none border-0 bg-transparent px-1 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-0"
                rows={1}
                maxLength={4000}
                placeholder="Ask a question about this project's documents…"
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={onKey}
                aria-label="Message"
              />
              <Button type="submit" disabled={!text.trim()} loading={send.isPending} aria-label="Send" className="h-[42px] w-[42px] px-0">
                {!send.isPending && <Send className="h-4 w-4" />}
              </Button>
            </div>
          </div>
          <p className="mt-2 text-center text-[11px] text-slate-400">
            Enter to send · Shift + Enter for a new line
          </p>
        </form>
      </div>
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

  if (isLoading)
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner className="h-6 w-6" />
      </div>
    );
  if (!projects?.length)
    return (
      <div className="page">
        <EmptyState icon={<MessagesSquare className="h-7 w-7" />} title="No projects">
          <Link to="/projects" className="link">Create a project</Link> first.
        </EmptyState>
      </div>
    );

  return (
    <div className="flex h-full min-h-0 flex-col md:flex-row">
      <aside className="flex max-h-72 shrink-0 flex-col border-b border-slate-200 bg-white p-4 md:max-h-none md:w-72 md:border-b-0 md:border-r">
        <label className="label" htmlFor="project-select">Project</label>
        <select
          id="project-select"
          className="input mb-4"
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
        <div className="flex flex-1 items-center justify-center bg-gradient-to-b from-slate-50 to-white p-8">
          <div className="w-full max-w-md">
            <EmptyState icon={<MessagesSquare className="h-7 w-7" />} title="Select or create a conversation">
              Each project can have several conversations.
            </EmptyState>
          </div>
        </div>
      )}
    </div>
  );
}
