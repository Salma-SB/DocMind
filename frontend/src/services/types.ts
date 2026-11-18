// Mirrors backend/app/schemas and the RAG trace format (rag-service/README.md).

export interface User {
  id: number;
  email: string;
  full_name: string;
  created_at: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  expires_at: string;
  user: User;
}

export interface Project {
  id: number;
  name: string;
  description: string;
  created_at: string;
  updated_at: string;
  document_count: number;
  conversation_count: number;
}

export type DocumentStatus = "uploaded" | "queued" | "processing" | "completed" | "failed";

export interface DocumentItem {
  id: number;
  project_id: number;
  filename: string;
  content_type: string;
  size_bytes: number;
  status: DocumentStatus;
  current_stage: string | null;
  error: string | null;
  page_count: number | null;
  chunk_count: number | null;
  summary: string | null;
  created_at: string;
  updated_at: string;
  processed_at: string | null;
  latest_run_id: number | null;
  progress: {
    stages_done: number;
    stages_total: number;
    stage_progress: { current: number; total: number; label?: string | null } | null;
  } | null;
}

export interface UploadResult {
  accepted: DocumentItem[];
  rejected: { filename: string; reason: string }[];
}

export interface Conversation {
  id: number;
  project_id: number;
  title: string;
  created_at: string;
  updated_at: string;
  message_count: number;
}

export interface Citation {
  label: string;
  index: number;
  chunk_id: string;
  document_id: string;
  filename: string;
  pages: number[];
  similarity: number | null;
  cited_in_answer: boolean;
  excerpt: string;
}

export interface Message {
  id: number;
  conversation_id: number;
  role: "user" | "assistant";
  content: string;
  status: "completed" | "failed";
  citations: Citation[];
  pipeline_run_id: number | null;
  created_at: string;
}

export type StageStatus = "pending" | "running" | "completed" | "failed" | "skipped";

export interface StageRecord {
  name: string;
  status: StageStatus;
  started_at: string | null;
  finished_at: string | null;
  duration_ms: number | null;
  input: Record<string, any>;
  output: Record<string, any>;
  metadata: Record<string, any>;
  warnings: string[];
  errors: string[];
  progress: { current: number; total: number; label?: string | null } | null;
}

export interface Trace {
  run_id: string;
  kind: "ingestion" | "query";
  status: "pending" | "running" | "completed" | "failed";
  context: Record<string, any>;
  started_at: string | null;
  finished_at: string | null;
  duration_ms: number | null;
  current_stage: string | null;
  error: string | null;
  stages: StageRecord[];
}

export interface PipelineRunSummary {
  id: number;
  project_id: number;
  document_id: number | null;
  kind: "ingestion" | "query";
  status: string;
  duration_ms: number | null;
  error: string | null;
  created_at: string;
  updated_at: string;
}

export interface PipelineRun extends PipelineRunSummary {
  trace: Trace;
}

export interface ActivityItem {
  type: "document" | "conversation";
  id: number;
  project_id: number;
  project_name: string | null;
  title: string;
  status: string | null;
  at: string;
}

export interface Dashboard {
  totals: { projects: number; documents: number; conversations: number; messages: number };
  documents_by_status: Record<string, number>;
  recent_activity: ActivityItem[];
}

export interface StoredChunk {
  id: string;
  metadata: Record<string, any>;
  content: string;
}

export interface EmbeddingInfo {
  chunk_id: string;
  model: string;
  dimensions: number;
  head: number[];
  l2_norm: number;
  min: number;
  max: number;
  vector?: number[];
}
