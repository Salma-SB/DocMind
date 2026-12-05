import { Brain, Database, FileSearch, Quote } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { Logo } from "../components/Layout";
import { Button, ErrorBox } from "../components/ui";
import { useAuth } from "../hooks/useAuth";

const FEATURES = [
  { icon: FileSearch, title: "Multimodal ingestion", text: "PDFs with tables and images, parsed and OCR'd." },
  { icon: Database, title: "Isolated per project", text: "Each project has its own vector index." },
  { icon: Brain, title: "Fully transparent", text: "Inspect every stage of every answer." },
];

export default function AuthPage({ mode }: { mode: "login" | "register" }) {
  const { user, login, register } = useAuth();
  const nav = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to="/" replace />;
  const isLogin = mode === "login";

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (isLogin) await login(email, password);
      else await register(email, password, fullName);
      nav("/");
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen bg-white">
      {/* Brand panel */}
      <div className="relative hidden w-1/2 flex-col justify-between overflow-hidden bg-slate-950 p-12 text-white lg:flex">
        <div className="pointer-events-none absolute -left-24 -top-24 h-96 w-96 rounded-full bg-indigo-600/30 blur-3xl motion-safe:animate-float" />
        <div
          className="pointer-events-none absolute -bottom-32 right-0 h-96 w-96 rounded-full bg-violet-600/25 blur-3xl motion-safe:animate-float"
          style={{ animationDelay: "-4.5s" }}
        />
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage: "linear-gradient(#fff 1px, transparent 1px), linear-gradient(90deg, #fff 1px, transparent 1px)",
            backgroundSize: "48px 48px",
            maskImage: "radial-gradient(ellipse at center, black 30%, transparent 75%)",
          }}
        />

        <div className="relative flex items-center gap-3 motion-safe:animate-fade-up">
          <Logo />
          <span className="text-lg font-semibold">DocMind</span>
        </div>

        <div className="relative max-w-md">
          <h2 className="text-4xl font-semibold leading-tight tracking-tight motion-safe:animate-fade-up" style={{ animationDelay: "80ms" }}>
            Ask your documents.
            <span className="block bg-gradient-to-r from-indigo-300 to-violet-300 bg-clip-text text-transparent">
              See how every answer is built.
            </span>
          </h2>
          <ul className="mt-10 space-y-5">
            {FEATURES.map(({ icon: Icon, title, text }, i) => (
              <li
                key={title}
                className="flex gap-4 motion-safe:animate-fade-up"
                style={{ animationDelay: `${180 + i * 90}ms` }}
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/5 ring-1 ring-inset ring-white/10">
                  <Icon className="h-5 w-5 text-indigo-300" />
                </div>
                <div>
                  <div className="text-sm font-medium text-white">{title}</div>
                  <div className="text-sm text-slate-400">{text}</div>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="relative flex items-start gap-3 rounded-2xl bg-white/5 p-5 ring-1 ring-inset ring-white/10 backdrop-blur motion-safe:animate-fade-up" style={{ animationDelay: "500ms" }}>
          <Quote className="h-5 w-5 shrink-0 text-indigo-300" />
          <p className="text-sm text-slate-300">
            Answers come only from your project's documents, with citations back to the exact pages.
          </p>
        </div>
      </div>

      {/* Form */}
      <div className="flex flex-1 items-center justify-center bg-slate-50 px-4 py-12 sm:px-8">
        <div className="w-full max-w-sm motion-safe:animate-scale-in">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <Logo />
            <span className="text-lg font-semibold">DocMind</span>
          </div>
          <div className="mb-6">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              {isLogin ? "Welcome back" : "Get started"}
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              {isLogin ? "Sign in to continue to your workspace." : "Create an account to start asking your documents."}
            </p>
          </div>
          <form onSubmit={submit} className="card space-y-4 p-6">
            <h2 className="text-base font-semibold">{isLogin ? "Sign in" : "Create your account"}</h2>
            {!isLogin && (
              <div>
                <label className="label" htmlFor="name">Full name</label>
                <input id="name" className="input" autoComplete="name" placeholder="Ada Lovelace" value={fullName} onChange={(e) => setFullName(e.target.value)} />
              </div>
            )}
            <div>
              <label className="label" htmlFor="email">Email</label>
              <input
                id="email"
                type="email"
                required
                autoComplete="email"
                placeholder="you@example.com"
                className="input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div>
              <label className="label" htmlFor="password">Password</label>
              <input
                id="password"
                type="password"
                required
                autoComplete={isLogin ? "current-password" : "new-password"}
                minLength={isLogin ? 1 : 8}
                maxLength={72}
                placeholder="••••••••"
                className="input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              {!isLogin && <p className="mt-1.5 text-xs text-slate-500">At least 8 characters.</p>}
            </div>
            <ErrorBox error={error} />
            <Button type="submit" loading={busy} className="w-full py-2.5">
              {isLogin ? "Sign in" : "Create account"}
            </Button>
          </form>
          <p className="mt-6 text-center text-sm text-slate-500">
            {isLogin ? "No account yet? " : "Already registered? "}
            <Link to={isLogin ? "/register" : "/login"} className="link">
              {isLogin ? "Create one" : "Sign in"}
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
