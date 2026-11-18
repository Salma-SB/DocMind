import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import type { Message } from "../../services/types";
import AssistantMessage from "./AssistantMessage";

const base: Message = {
  id: 1, conversation_id: 1, role: "assistant", content: "Both have **6 layers** [Document 1].", status: "completed",
  pipeline_run_id: 9, created_at: "2026-01-01T00:00:00",
  citations: [
    { label: "Document 1", index: 1, chunk_id: "3-0003", document_id: "3", filename: "paper.pdf", pages: [3], similarity: 0.7, cited_in_answer: true, excerpt: "N = 6" },
    { label: "Document 2", index: 2, chunk_id: "3-0009", document_id: "3", filename: "paper.pdf", pages: [7], similarity: 0.5, cited_in_answer: false, excerpt: "..." },
  ],
};
const wrap = (m: Message) => render(<QueryClientProvider client={new QueryClient()}><AssistantMessage message={m} /></QueryClientProvider>);

describe("AssistantMessage", () => {
  it("renders markdown answer and only the cited sources", () => {
    wrap(base);
    expect(screen.getByText("6 layers").tagName).toBe("STRONG");
    expect(screen.getByText(/\[1\] paper.pdf p. 3/)).toBeInTheDocument();
    expect(screen.queryByText(/\[2\] paper.pdf/)).not.toBeInTheDocument();
    expect(screen.getByText("Inspect RAG trace")).toBeInTheDocument();
  });
  it("marks failed answers", () => {
    wrap({ ...base, status: "failed", content: "The answer could not be generated", citations: [], pipeline_run_id: null });
    expect(screen.getByText("The answer could not be generated")).toBeInTheDocument();
    expect(screen.queryByText("Inspect RAG trace")).not.toBeInTheDocument();
  });
});
