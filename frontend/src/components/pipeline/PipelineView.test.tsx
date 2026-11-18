import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import type { StageRecord, Trace } from "../../services/types";
import PipelineView from "./PipelineView";

const stage = (name: string, status: StageRecord["status"], extra: Partial<StageRecord> = {}): StageRecord => ({
  name, status, started_at: null, finished_at: null, duration_ms: status === "completed" ? 1234 : null,
  input: {}, output: {}, metadata: {}, warnings: [], errors: [], progress: null, ...extra,
});

const trace: Trace = {
  run_id: "abc123def456", kind: "query", status: "completed", context: {}, started_at: null, finished_at: null,
  duration_ms: 2000, current_stage: null, error: null,
  stages: [
    stage("retrieval", "completed", {
      input: { query: "How many layers?" },
      metadata: { search_type: "mmr", k: 3 },
      output: { result_count: 1, collection: "project_1", results: [
        { rank: 1, chunk_id: "7-0003", filename: "paper.pdf", pages: [3], similarity: 0.71, distance: 0.29,
          content: "N = 6", raw_text: "The encoder is composed of N = 6 layers", tables_html: [], content_types: ["text"], image_count: 0, summarized: false },
      ] },
    }),
    stage("augmentation", "completed", { output: { prompt_text: "Based on the following documents, please answer", context_documents: [], images_attached: 0 } }),
    stage("generation", "failed", { errors: ["ConnectionError: LLM unreachable"] }),
  ],
};

const renderView = () =>
  render(<QueryClientProvider client={new QueryClient()}><PipelineView trace={trace} /></QueryClientProvider>);

describe("PipelineView", () => {
  it("opens the failed stage first and shows its error", () => {
    renderView();
    expect(screen.getByText("ConnectionError: LLM unreachable")).toBeInTheDocument();
  });

  it("shows real retrieval results with scores when the stage is clicked", () => {
    renderView();
    fireEvent.click(screen.getByRole("button", { name: /Retrieval/ }));
    expect(screen.getByText("How many layers?")).toBeInTheDocument();
    expect(screen.getByText("paper.pdf")).toBeInTheDocument();
    expect(screen.getByText("0.7100")).toBeInTheDocument();
    expect(screen.getByText("mmr")).toBeInTheDocument();
  });

  it("shows the exact prompt in augmentation", () => {
    renderView();
    fireEvent.click(screen.getByRole("button", { name: /Augmentation/ }));
    expect(screen.getByText(/Based on the following documents/)).toBeInTheDocument();
  });
});
