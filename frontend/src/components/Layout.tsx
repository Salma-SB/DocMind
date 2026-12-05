import clsx from "clsx";
import { useQuery } from "@tanstack/react-query";
import { FolderKanban, LayoutDashboard, LogOut, Menu, MessagesSquare, X } from "lucide-react";
import { useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import ErrorBoundary from "./ErrorBoundary";
import { useAuth } from "../hooks/useAuth";
import { api } from "../services/api";

const NAV = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/projects", label: "Projects", icon: FolderKanban, end: false },
  { to: "/chat", label: "Chat", icon: MessagesSquare, end: false },
];

export function Logo({ size = "md" }: { size?: "md" | "lg" }) {
  return (
    <div
      className={clsx(
        "relative flex items-center justify-center rounded-xl bg-gradient-to-br from-indigo-400 via-indigo-500 to-violet-600 font-bold text-white shadow-lg shadow-indigo-500/30 ring-1 ring-inset ring-white/20",
        size === "lg" ? "h-12 w-12 text-xl" : "h-9 w-9 text-base",
      )}
    >
      D
    </div>
  );
}

function RagStatus() {
  const { data } = useQuery({ queryKey: ["rag-health"], queryFn: api.ragHealth, refetchInterval: 30_000 });
  if (!data) return null;
  return (
    <div
      className="flex items-center gap-2 rounded-lg bg-white/[0.03] px-2.5 py-2 text-xs text-slate-400 ring-1 ring-inset ring-white/5"
      title={data.error ?? data.llm_model}
    >
      <span className="relative flex h-2 w-2">
        {data.reachable && <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75 motion-safe:animate-ping" />}
        <span className={clsx("relative inline-flex h-2 w-2 rounded-full", data.reachable ? "bg-emerald-400" : "bg-rose-400")} />
      </span>
      RAG service {data.reachable ? "online" : "offline"}
    </div>
  );
}

function initials(name: string) {
  return (
    name
      .split(/[\s@._-]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]!.toUpperCase())
      .join("") || "?"
  );
}

export default function Layout() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const displayName = user?.full_name || user?.email || "";

  const sidebar = (
    <div className="relative flex h-full flex-col overflow-hidden bg-slate-950 px-3 py-5 text-slate-200">
      <div className="pointer-events-none absolute -left-20 -top-24 h-64 w-64 rounded-full bg-indigo-600/20 blur-3xl" />
      <div className="relative mb-8 flex items-center gap-2.5 px-2">
        <Logo />
        <div>
          <div className="text-[15px] font-semibold leading-tight text-white">DocMind</div>
          <div className="text-[11px] text-slate-500">Multimodal RAG</div>
        </div>
      </div>
      <div className="relative mb-2 px-3 text-[11px] font-medium uppercase tracking-wider text-slate-500">Workspace</div>
      <nav className="relative flex-1 space-y-1">
        {NAV.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={() => setOpen(false)}
            className={({ isActive }) =>
              clsx(
                "group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition duration-200",
                isActive
                  ? "bg-gradient-to-r from-indigo-500/20 to-indigo-500/5 text-white ring-1 ring-inset ring-indigo-400/20"
                  : "text-slate-400 hover:bg-white/5 hover:text-white",
              )
            }
          >
            {({ isActive }) => (
              <>
                <span
                  className={clsx(
                    "absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-indigo-400 transition-all duration-300",
                    isActive ? "opacity-100" : "h-0 opacity-0",
                  )}
                />
                <Icon
                  className={clsx(
                    "h-[18px] w-[18px] transition-transform duration-200 group-hover:scale-110",
                    isActive ? "text-indigo-300" : "text-slate-500 group-hover:text-slate-300",
                  )}
                />
                {label}
              </>
            )}
          </NavLink>
        ))}
      </nav>
      <div className="relative space-y-3 border-t border-white/5 pt-4">
        <RagStatus />
        <div className="flex items-center gap-3 rounded-xl px-2 py-1.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-slate-700 to-slate-800 text-xs font-semibold text-slate-200 ring-1 ring-inset ring-white/10">
            {initials(displayName)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium text-slate-200" title={user?.email}>
              {displayName}
            </div>
            {user?.full_name && <div className="truncate text-xs text-slate-500">{user.email}</div>}
          </div>
          <button
            onClick={logout}
            className="rounded-lg p-2 text-slate-500 transition hover:bg-white/5 hover:text-white"
            aria-label="Sign out"
            title="Sign out"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex h-screen overflow-hidden bg-slate-50">
      <aside className="hidden w-64 shrink-0 lg:block">{sidebar}</aside>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm motion-safe:animate-fade-in" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-64 shadow-2xl motion-safe:animate-fade-in">{sidebar}</aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b border-slate-200 bg-white/80 px-4 py-3 backdrop-blur lg:hidden">
          <button onClick={() => setOpen(!open)} aria-label="Toggle menu" className="icon-btn">
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
          <Logo />
          <span className="font-semibold">DocMind</span>
        </header>
        <main className="min-h-0 flex-1 overflow-y-auto">
          <ErrorBoundary resetKey={location.pathname}>
            <Outlet />
          </ErrorBoundary>
        </main>
      </div>
    </div>
  );
}
