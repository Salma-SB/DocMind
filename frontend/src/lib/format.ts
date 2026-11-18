export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function formatDuration(ms: number | null | undefined): string {
  if (ms == null) return "—";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`;
  return `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s`;
}

// Backend timestamps from SQLite may lack a timezone; they are UTC.
export function parseDate(s: string): Date {
  return new Date(/[zZ]|[+-]\d\d:\d\d$/.test(s) ? s : `${s}Z`);
}

export function timeAgo(s: string): string {
  const diff = (Date.now() - parseDate(s).getTime()) / 1000;
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)} min ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} h ago`;
  return parseDate(s).toLocaleDateString();
}

export function formatDate(s: string): string {
  return parseDate(s).toLocaleString();
}

export function pagesLabel(pages: number[] | undefined | null): string {
  if (!pages || pages.length === 0) return "";
  if (pages.length === 1) return `p. ${pages[0]}`;
  return `pp. ${pages[0]}–${pages[pages.length - 1]}`;
}

export const STAGE_LABELS: Record<string, string> = {
  ingestion: "Ingestion",
  chunking: "Chunking",
  summarization: "Summarization",
  embeddings: "Embeddings",
  vector_storage: "Vector Storage",
  retrieval: "Retrieval",
  augmentation: "Augmentation",
  generation: "Generation",
};
