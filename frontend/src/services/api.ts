import type {
  Conversation,
  Dashboard,
  DocumentItem,
  EmbeddingInfo,
  Message,
  PipelineRun,
  PipelineRunSummary,
  Project,
  StoredChunk,
  TokenResponse,
  UploadResult,
  User,
} from "./types";

const BASE = "/api";
const TOKEN_KEY = "docmind.token";

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export const tokenStore = {
  get: () => {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },
  set: (t: string | null) => {
    try {
      if (t) localStorage.setItem(TOKEN_KEY, t);
      else localStorage.removeItem(TOKEN_KEY);
    } catch {
      /* storage unavailable */
    }
  },
};

let onUnauthorized: (() => void) | null = null;
export const setUnauthorizedHandler = (fn: () => void) => {
  onUnauthorized = fn;
};

function errorMessage(body: any, fallback: string): string {
  const d = body?.detail;
  if (typeof d === "string") return d;
  if (Array.isArray(d)) return d.map((e) => `${(e.loc || []).slice(1).join(".")}: ${e.msg}`).join("; ");
  return fallback;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const token = tokenStore.get();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (init.body && !(init.body instanceof FormData)) headers.set("Content-Type", "application/json");

  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, { ...init, headers });
  } catch {
    throw new ApiError(0, "Cannot reach the DocMind backend. Is it running?");
  }
  if (res.status === 401 && token) onUnauthorized?.();
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => null);
  if (!res.ok && body === null && res.status >= 500)
    // The Vite proxy answers with an empty 5xx when the backend is down or on another port.
    throw new ApiError(res.status, "Cannot reach the DocMind backend. Is it running, on the port set in VITE_BACKEND_URL (default 8000)?");
  if (!res.ok) throw new ApiError(res.status, errorMessage(body, res.statusText));
  return body as T;
}

const json = (method: string, data?: unknown): RequestInit => ({
  method,
  body: data === undefined ? undefined : JSON.stringify(data),
});

export const api = {
  // auth
  register: (email: string, password: string, full_name: string) =>
    request<TokenResponse>("/auth/register", json("POST", { email, password, full_name })),
  login: (email: string, password: string) => request<TokenResponse>("/auth/login", json("POST", { email, password })),
  logout: () => request<void>("/auth/logout", { method: "POST" }),
  me: () => request<User>("/auth/me"),

  dashboard: () => request<Dashboard>("/dashboard"),

  // projects
  projects: () => request<Project[]>("/projects"),
  project: (id: number) => request<Project>(`/projects/${id}`),
  createProject: (name: string, description: string) =>
    request<Project>("/projects", json("POST", { name, description })),
  updateProject: (id: number, data: Partial<Pick<Project, "name" | "description">>) =>
    request<Project>(`/projects/${id}`, json("PATCH", data)),
  deleteProject: (id: number) => request<void>(`/projects/${id}`, { method: "DELETE" }),

  // documents
  documents: (projectId: number) => request<DocumentItem[]>(`/projects/${projectId}/documents`),
  document: (id: number) => request<DocumentItem>(`/documents/${id}`),
  uploadDocuments: (projectId: number, files: File[]) => {
    const fd = new FormData();
    files.forEach((f) => fd.append("files", f));
    return request<UploadResult>(`/projects/${projectId}/documents`, { method: "POST", body: fd });
  },
  reprocessDocument: (id: number) => request<DocumentItem>(`/documents/${id}/reprocess`, { method: "POST" }),
  deleteDocument: (id: number) => request<void>(`/documents/${id}`, { method: "DELETE" }),
  documentRuns: (id: number) => request<PipelineRunSummary[]>(`/documents/${id}/runs`),
  documentChunks: (id: number) => request<{ chunks: StoredChunk[] }>(`/documents/${id}/chunks`),
  chunkEmbedding: (docId: number, chunkId: string, full = false) =>
    request<EmbeddingInfo>(`/documents/${docId}/chunks/${chunkId}/embedding?full=${full}`),

  // conversations
  conversations: (projectId: number) => request<Conversation[]>(`/projects/${projectId}/conversations`),
  createConversation: (projectId: number, title?: string) =>
    request<Conversation>(`/projects/${projectId}/conversations`, json("POST", title ? { title } : {})),
  renameConversation: (id: number, title: string) =>
    request<Conversation>(`/conversations/${id}`, json("PATCH", { title })),
  deleteConversation: (id: number) => request<void>(`/conversations/${id}`, { method: "DELETE" }),
  messages: (conversationId: number) => request<Message[]>(`/conversations/${conversationId}/messages`),
  sendMessage: (conversationId: number, content: string, documentIds?: number[]) =>
    request<{ user_message: Message; assistant_message: Message }>(
      `/conversations/${conversationId}/messages`,
      json("POST", { content, document_ids: documentIds?.length ? documentIds : undefined }),
    ),

  // pipeline
  run: (id: number) => request<PipelineRun>(`/pipeline-runs/${id}`),
  projectRuns: (projectId: number, kind?: "ingestion" | "query") =>
    request<PipelineRunSummary[]>(`/projects/${projectId}/pipeline-runs${kind ? `?kind=${kind}` : ""}`),
  ragHealth: () => request<Record<string, any>>("/rag/health"),
  ragConfig: () => request<Record<string, any>>("/rag/config"),
};
