/**
 * Stage-specific renderers. Each one only displays fields that the RAG
 * service actually put in the stage output – nothing is computed or invented here.
 */
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import ReactMarkdown from "react-markdown";
import { pagesLabel } from "../../lib/format";
import { api } from "../../services/api";
import type { StageRecord } from "../../services/types";
import { Button } from "../ui";
import { Base64Image, Chip, Collapsible, HtmlTable, JsonView, KV, ScoreBar, TextBlock } from "./common";

type Props = { stage: StageRecord; documentId?: number };

function Ingestion({ stage }: Props) {
  const o = stage.output;
  return (
    <div className="space-y-4">
      <KV
        items={[
          ["File", stage.input.filename],
          ["Type", stage.input.file_type],
          ["Size", stage.input.size_bytes != null ? `${(stage.input.size_bytes / 1024).toFixed(1)} KB` : undefined],
          ["Pages", o.page_count],
          ["Elements", o.element_count],
          ["Tables", o.table_count],
          ["Images", o.image_count],
          ["Characters", o.total_characters?.toLocaleString()],
        ]}
      />
      {o.categories && (
        <div className="flex flex-wrap gap-1.5">
          {Object.entries(o.categories as Record<string, number>).map(([k, v]) => (
            <Chip key={k}>{k}: {v}</Chip>
          ))}
        </div>
      )}
      {o.extracted_text != null && (
        <Collapsible title={<span className="font-medium">Extracted text{o.extracted_text_truncated && " (truncated)"}</span>} defaultOpen>
          <TextBlock text={o.extracted_text} />
        </Collapsible>
      )}
      {o.elements && (
        <Collapsible title={<span className="font-medium">Elements ({o.elements.length})</span>}>
          <div className="max-h-96 overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-white text-slate-500">
                <tr><th className="p-1">#</th><th className="p-1">Category</th><th className="p-1">Page</th><th className="p-1">Chars</th><th className="p-1">Preview</th></tr>
              </thead>
              <tbody>
                {o.elements.map((e: any) => (
                  <tr key={e.index} className="border-t border-slate-100 align-top">
                    <td className="p-1 font-mono">{e.index}</td>
                    <td className="p-1"><Chip tone={e.category === "Table" ? "amber" : e.category === "Image" ? "emerald" : "slate"}>{e.category}</Chip></td>
                    <td className="p-1">{e.page ?? ""}</td>
                    <td className="p-1 tabular-nums">{e.chars}</td>
                    <td className="p-1 text-slate-600">{e.text_preview}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Collapsible>
      )}
    </div>
  );
}

function Chunking({ stage }: Props) {
  const o = stage.output;
  return (
    <div className="space-y-4">
      <KV
        items={[
          ["Strategy", stage.input.strategy],
          ["Total chunks", o.total_chunks],
          ["Avg size", o.avg_chars != null ? `${o.avg_chars} chars` : undefined],
          ["Min / max", o.min_chars != null ? `${o.min_chars} / ${o.max_chars}` : undefined],
          ["With tables", o.chunks_with_tables],
          ["With images", o.chunks_with_images],
          ["max_characters", stage.input.max_characters],
          ["new_after_n_chars", stage.input.new_after_n_chars],
        ]}
      />
      <div className="space-y-2">
        {(o.chunks ?? []).map((c: any) => (
          <Collapsible
            key={c.chunk_id}
            title={
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs">{c.chunk_id}</span>
                <span className="text-xs text-slate-500">{c.char_count} chars</span>
                {c.pages?.length > 0 && <span className="text-xs text-slate-500">{pagesLabel(c.pages)}</span>}
                {c.content_types?.map((t: string) => <Chip key={t} tone={t === "table" ? "amber" : t === "image" ? "emerald" : "slate"}>{t}</Chip>)}
              </span>
            }
          >
            <div className="space-y-3">
              {c.element_types && (
                <div className="flex flex-wrap gap-1">
                  {Object.entries(c.element_types as Record<string, number>).map(([k, v]) => <Chip key={k}>{k}: {v}</Chip>)}
                </div>
              )}
              <TextBlock text={c.text} maxHeight="max-h-72" />
              {c.tables_html?.map((t: string, i: number) => <HtmlTable key={i} html={t} />)}
              {c.images_base64?.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {c.images_base64.map((b: string, i: number) => <Base64Image key={i} data={b} alt={`${c.chunk_id} image ${i + 1}`} />)}
                </div>
              )}
            </div>
          </Collapsible>
        ))}
      </div>
    </div>
  );
}

const METHOD_TONE: Record<string, "indigo" | "slate" | "rose"> = { ai_summary: "indigo", raw_text: "slate", fallback_raw_text: "rose" };

function Summarization({ stage }: Props) {
  const o = stage.output;
  return (
    <div className="space-y-4">
      <KV
        items={[
          ["Model", stage.metadata.model],
          ["Provider", stage.metadata.provider],
          ["AI summaries", o.ai_summaries],
          ["Raw-text chunks", o.raw_text_chunks],
          ["Fallbacks", o.fallbacks],
        ]}
      />
      <p className="text-xs text-slate-500">{stage.input.rule}</p>
      {o.document_summary ? (
        <div className="rounded-lg border border-indigo-100 bg-indigo-50/50 p-3">
          <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-indigo-700">Document summary</div>
          <p className="whitespace-pre-wrap text-sm">{o.document_summary.summary}</p>
          <p className="mt-2 text-xs text-slate-500">
            Input: {o.document_summary.input_characters?.toLocaleString()} of {o.document_summary.source_characters?.toLocaleString()} characters
            {o.document_summary.input_truncated && " (truncated)"}
          </p>
        </div>
      ) : (
        o.ai_summaries !== undefined && <p className="text-sm text-slate-500">No document summary was produced.</p>
      )}
      <div className="space-y-2">
        {(o.chunk_summaries ?? []).map((c: any) => (
          <Collapsible
            key={c.chunk_id}
            title={
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs">{c.chunk_id}</span>
                <Chip tone={METHOD_TONE[c.method]}>{c.method}</Chip>
                {c.duration_ms != null && <span className="text-xs text-slate-500">{(c.duration_ms / 1000).toFixed(1)} s</span>}
              </span>
            }
          >
            {c.error && <p className="mb-2 text-xs text-rose-600">{c.error}</p>}
            <TextBlock text={c.enhanced_content} maxHeight="max-h-72" />
          </Collapsible>
        ))}
      </div>
    </div>
  );
}

function FullVector({ documentId, chunkId }: { documentId: number; chunkId: string }) {
  const { data, isFetching, error, refetch } = useQuery({
    queryKey: ["embedding", documentId, chunkId],
    queryFn: () => api.chunkEmbedding(documentId, chunkId, true),
    enabled: false,
  });
  if (!data)
    return (
      <Button variant="secondary" className="px-2 py-1 text-xs" loading={isFetching} onClick={() => refetch()}>
        Inspect full vector
      </Button>
    );
  return (
    <div className="space-y-1">
      {error && <p className="text-xs text-rose-600">{String(error)}</p>}
      <p className="text-xs text-slate-500">{data.dimensions} dimensions · L2 norm {data.l2_norm} · read from ChromaDB</p>
      <TextBlock text={`[${(data.vector ?? []).map((v) => v.toFixed(6)).join(", ")}]`} maxHeight="max-h-48" />
    </div>
  );
}

function Embeddings({ stage, documentId }: Props) {
  const o = stage.output;
  return (
    <div className="space-y-4">
      <KV items={[["Model", o.model], ["Dimensions", o.dimensions], ["Vectors", o.count], ["Device", stage.metadata.device], ["Input", stage.input.input]]} />
      <div className="space-y-2">
        {(o.vectors ?? []).map((v: any) => (
          <Collapsible
            key={v.chunk_id}
            title={
              <span className="flex flex-wrap items-center gap-3">
                <span className="font-mono text-xs">{v.chunk_id}</span>
                <span className="font-mono text-xs text-slate-500">[{v.head.map((x: number) => x.toFixed(3)).join(", ")}, …]</span>
              </span>
            }
          >
            <div className="space-y-2">
              <KV items={[["Dimensions", v.dimensions], ["L2 norm", v.l2_norm], ["Min", v.min], ["Max", v.max]]} />
              {documentId && <FullVector documentId={documentId} chunkId={v.chunk_id} />}
            </div>
          </Collapsible>
        ))}
      </div>
    </div>
  );
}

function LiveIndex({ documentId }: { documentId: number }) {
  const [on, setOn] = useState(false);
  const { data, isLoading, error } = useQuery({ queryKey: ["chunks", documentId], queryFn: () => api.documentChunks(documentId), enabled: on });
  if (!on) return <Button variant="secondary" onClick={() => setOn(true)}>Show what is currently stored in ChromaDB</Button>;
  if (isLoading) return <p className="text-sm text-slate-500">Loading…</p>;
  if (error) return <p className="text-sm text-rose-600">{String(error)}</p>;
  return (
    <Collapsible title={<span className="font-medium">Live index: {data?.chunks.length ?? 0} vectors for this document</span>} defaultOpen>
      <JsonView value={data?.chunks.map((c) => ({ id: c.id, metadata: c.metadata }))} />
    </Collapsible>
  );
}

function VectorStorage({ stage, documentId }: Props) {
  const o = stage.output;
  return (
    <div className="space-y-4">
      <KV
        items={[
          ["Database", o.database],
          ["Collection", o.collection],
          ["Indexing status", o.indexing_status],
          ["Stored now", o.stored_ids?.length],
          ["Collection total", o.collection_count],
          ["Distance", o.distance_metric],
          ["Persist dir", stage.metadata.persist_directory],
        ]}
      />
      {o.stored_chunks && (
        <Collapsible title={<span className="font-medium">Stored chunk metadata ({o.stored_chunks.length})</span>}>
          <JsonView value={o.stored_chunks} />
        </Collapsible>
      )}
      {documentId && stage.status === "completed" && <LiveIndex documentId={documentId} />}
    </div>
  );
}

function Retrieval({ stage }: Props) {
  const o = stage.output;
  return (
    <div className="space-y-4">
      <div className="rounded-lg bg-slate-50 px-3 py-2 text-sm"><span className="text-slate-500">Query: </span>{stage.input.query}</div>
      <KV
        items={[
          ["Search type", stage.metadata.search_type],
          ["k", stage.metadata.k],
          ["fetch_k", stage.metadata.fetch_k],
          ["λ (lambda_mult)", stage.metadata.lambda_mult],
          ["Collection", o.collection],
          ["Vectors in project", o.collection_count],
          ["Results", o.result_count],
          ["Embedding model", stage.metadata.embedding_model],
        ]}
      />
      {(o.results ?? []).length === 0 && stage.status === "completed" && (
        <p className="text-sm text-amber-700">No chunks were retrieved for this project.</p>
      )}
      <div className="space-y-2">
        {(o.results ?? []).map((r: any) => (
          <Collapsible
            key={r.chunk_id}
            title={
              <span className="flex flex-wrap items-center gap-3">
                <Chip tone="indigo">#{r.rank}</Chip>
                <span className="text-sm font-medium">{r.filename}</span>
                <span className="text-xs text-slate-500">{pagesLabel(r.pages)}</span>
                <span className="font-mono text-xs text-slate-400">{r.chunk_id}</span>
              </span>
            }
            right={<ScoreBar value={r.similarity} />}
          >
            <div className="space-y-2">
              <div className="flex flex-wrap gap-1">
                {r.content_types?.map((t: string) => <Chip key={t}>{t}</Chip>)}
                {r.summarized && <Chip tone="indigo">indexed via AI summary</Chip>}
                {r.image_count > 0 && <Chip tone="emerald">{r.image_count} image(s)</Chip>}
                <span className="text-xs text-slate-500">cosine distance {r.distance}</span>
              </div>
              <div className="text-xs font-semibold text-slate-500">Raw text</div>
              <TextBlock text={r.raw_text || r.content} maxHeight="max-h-60" />
              {r.summarized && (
                <>
                  <div className="text-xs font-semibold text-slate-500">Indexed (embedded) content</div>
                  <TextBlock text={r.content} maxHeight="max-h-60" />
                </>
              )}
              {r.tables_html?.map((t: string, i: number) => <HtmlTable key={i} html={t} />)}
            </div>
          </Collapsible>
        ))}
      </div>
    </div>
  );
}

function Augmentation({ stage }: Props) {
  const o = stage.output;
  return (
    <div className="space-y-4">
      <KV items={[["Context documents", o.context_documents?.length], ["Images attached", o.images_attached], ["Prompt length", o.prompt_characters ? `${o.prompt_characters.toLocaleString()} chars` : undefined]]} />
      {o.context_documents && (
        <table className="w-full text-left text-xs">
          <thead className="text-slate-500"><tr><th className="p-1">Label</th><th className="p-1">Source</th><th className="p-1">Pages</th><th className="p-1">Tables</th><th className="p-1">Images</th><th className="p-1">Chunk</th></tr></thead>
          <tbody>
            {o.context_documents.map((d: any) => (
              <tr key={d.label} className="border-t border-slate-100">
                <td className="p-1 font-medium">{d.label}</td><td className="p-1">{d.filename}</td><td className="p-1">{d.pages}</td>
                <td className="p-1">{d.tables}</td><td className="p-1">{d.images}</td><td className="p-1 font-mono">{d.chunk_id}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {o.prompt_text && (
        <Collapsible title={<span className="font-medium">Exact prompt sent to the LLM</span>} defaultOpen>
          <TextBlock text={o.prompt_text} maxHeight="max-h-[32rem]" />
        </Collapsible>
      )}
      {stage.metadata.template && (
        <Collapsible title={<span className="font-medium">Prompt template</span>}>
          <TextBlock text={stage.metadata.template} />
        </Collapsible>
      )}
    </div>
  );
}

function Generation({ stage }: Props) {
  const o = stage.output;
  const u = o.usage ?? {};
  return (
    <div className="space-y-4">
      <KV
        items={[
          ["Provider", stage.input.provider],
          ["Model", o.model ?? stage.input.model],
          ["Max tokens", stage.metadata.max_tokens],
          ["Input tokens", u.input_tokens],
          ["Output tokens", u.output_tokens],
          ["Total tokens", u.total_tokens],
          ["Finish reason", o.finish_reason],
          ["Images sent", stage.input.images],
        ]}
      />
      {o.answer && (
        <div className="markdown rounded-lg border border-slate-200 p-3 text-sm">
          <ReactMarkdown>{o.answer}</ReactMarkdown>
        </div>
      )}
      {o.citations?.length > 0 && (
        <div className="space-y-1">
          <div className="text-xs font-semibold text-slate-500">Citations</div>
          {o.citations.map((c: any) => (
            <div key={c.chunk_id} className="flex items-center gap-2 text-sm">
              <Chip tone={c.cited_in_answer ? "indigo" : "slate"}>[{c.label}]</Chip>
              <span>{c.filename}</span>
              <span className="text-xs text-slate-500">{pagesLabel(c.pages)}</span>
              {!c.cited_in_answer && <span className="text-xs text-slate-400">(provided, not cited)</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const RENDERERS: Record<string, (p: Props) => JSX.Element> = {
  ingestion: Ingestion,
  chunking: Chunking,
  summarization: Summarization,
  embeddings: Embeddings,
  vector_storage: VectorStorage,
  retrieval: Retrieval,
  augmentation: Augmentation,
  generation: Generation,
};

export default function StageOutput(props: Props) {
  const R = RENDERERS[props.stage.name];
  const hasOutput = Object.keys(props.stage.output).length > 0;
  if (!hasOutput) return null;
  return R ? <R {...props} /> : <JsonView value={props.stage.output} />;
}
