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

function RagStatus() {
  const { data } = useQuery({ queryKey: ["rag-health"], queryFn: api.ragHealth, refetchInterval: 30_000 });
  if (!data) return null;
  return (
    <div className="flex items-center gap-2 text-xs text-slate-400" title={data.error ?? data.llm_model}>
      <span className={clsx("h-2 w-2 rounded-full", data.reachable ? "bg-emerald-400" : "bg-rose-400")} />
      RAG service {data.reachable ? "online" : "offline"}
    </div>
  );
}

export default function Layout() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const location = useLocation();

  const sidebar = (
    <div className="flex h-full flex-col bg-slate-900 px-3 py-5 text-slate-200">
      <div className="mb-8 flex items-center gap-2 px-2">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-500 font-bold text-white">D</div>
        <span className="text-lg font-semibold text-white">DocMind</span>
      </div>
      <nav className="flex-1 space-y-1">
        {NAV.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={() => setOpen(false)}
            className={({ isActive }) =>
              clsx(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition",
                isActive ? "bg-slate-800 text-white" : "text-slate-400 hover:bg-slate-800/60 hover:text-white",
              )
            }
          >
            <Icon className="h-4 w-4" />
            {label}
          </NavLink>
        ))}
      </nav>
      <div className="space-y-3 border-t border-slate-800 px-2 pt-4">
        <RagStatus />
        <div className="truncate text-sm text-slate-300" title={user?.email}>
          {user?.full_name || user?.email}
        </div>
        <button onClick={logout} className="flex items-center gap-2 text-sm text-slate-400 hover:text-white">
          <LogOut className="h-4 w-4" /> Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex h-screen overflow-hidden">
      <aside className="hidden w-60 shrink-0 lg:block">{sidebar}</aside>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-64">{sidebar}</aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-3 lg:hidden">
          <button onClick={() => setOpen(!open)} aria-label="Toggle menu">
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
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
