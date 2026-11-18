import { Component, type ErrorInfo, type ReactNode } from "react";

interface State {
  error: Error | null;
  componentStack: string | null;
}

/** Shows a render error instead of a blank page (React unmounts the whole tree otherwise). */
export default class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, State> {
  state: State = { error: null, componentStack: null };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("DocMind UI error:", error, info.componentStack);
    this.setState({ componentStack: info.componentStack ?? null });
  }

  componentDidUpdate(prev: { resetKey?: string }) {
    // Navigating to another page clears the error.
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null, componentStack: null });
  }

  render() {
    const { error, componentStack } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="mx-auto max-w-3xl p-8">
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800">
          <h2 className="mb-2 text-base font-semibold">This page crashed</h2>
          <p className="mb-3 font-mono">{error.name}: {error.message}</p>
          {componentStack && (
            <details className="mb-3">
              <summary className="cursor-pointer">Component stack</summary>
              <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap text-xs">{componentStack}</pre>
            </details>
          )}
          {error.stack && (
            <details className="mb-3">
              <summary className="cursor-pointer">JavaScript stack</summary>
              <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap text-xs">{error.stack}</pre>
            </details>
          )}
          <button className="rounded-lg bg-rose-600 px-3 py-1.5 text-white hover:bg-rose-500" onClick={() => window.location.reload()}>
            Reload
          </button>
        </div>
      </div>
    );
  }
}
