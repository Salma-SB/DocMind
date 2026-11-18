import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import App from "../App";
import { AuthProvider } from "../hooks/useAuth";

// In-memory backend for the endpoints used by the chat flow.
function installBackend({ failCreate = false } = {}) {
  const now = "2026-01-01T00:00:00";
  const conversations: any[] = [];
  const json = (body: unknown, status = 200) =>
    Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));
  globalThis.fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    if (url.endsWith("/api/auth/me")) return json({ id: 1, email: "a@b.c", full_name: "A", created_at: now });
    if (url.endsWith("/api/rag/health")) return json({ reachable: true });
    if (url.endsWith("/api/projects")) return json([{ id: 1, name: "P", description: "", created_at: now, updated_at: now, document_count: 0, conversation_count: conversations.length }]);
    if (url.endsWith("/api/projects/1")) return json({ id: 1, name: "P", description: "", created_at: now, updated_at: now, document_count: 0, conversation_count: 0 });
    if (url.endsWith("/api/projects/1/documents")) return json([]);
    if (url.endsWith("/api/projects/1/conversations") && method === "POST") {
      if (failCreate) return json({ detail: "Project not found" }, 404);
      const c = { id: conversations.length + 1, project_id: 1, title: "New conversation", created_at: now, updated_at: now, message_count: 0 };
      conversations.push(c);
      return json(c, 201);
    }
    if (url.endsWith("/api/projects/1/conversations")) return json(conversations);
    if (/\/api\/conversations\/\d+\/messages$/.test(url)) return json([]);
    return json({ detail: `unmocked ${method} ${url}` }, 404);
  }) as any;
}

const renderAt = (path: string) => {
  localStorage.setItem("docmind.token", "t");
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

describe("new conversation flow", () => {
  beforeAll(() => {
    // Recent Chrome returns a Promise from scrollIntoView; effects must not return it.
    Element.prototype.scrollIntoView = vi.fn(() => Promise.resolve()) as any;
  });

  it("from the project page opens the chat interface", async () => {
    installBackend();
    renderAt("/projects/1?tab=conversations");
    fireEvent.click(await screen.findByRole("button", { name: /New conversation/ }));
    expect(await screen.findByLabelText("Message")).toBeInTheDocument();
  });

  it("from the chat page opens the chat interface", async () => {
    installBackend();
    renderAt("/chat/1");
    fireEvent.click(await screen.findByRole("button", { name: /New conversation/ }));
    expect(await screen.findByLabelText("Message")).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByText("New conversation").length).toBeGreaterThan(0));
  });

  it("shows an error instead of doing nothing when creation fails", async () => {
    installBackend({ failCreate: true });
    renderAt("/chat/1");
    fireEvent.click(await screen.findByRole("button", { name: /New conversation/ }));
    expect(await screen.findByText("Project not found")).toBeInTheDocument();
  });
});
