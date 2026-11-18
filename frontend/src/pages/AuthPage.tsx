import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { Button, ErrorBox } from "../components/ui";
import { useAuth } from "../hooks/useAuth";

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
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-500 text-xl font-bold text-white">
            D
          </div>
          <h1 className="text-2xl font-semibold text-white">DocMind</h1>
          <p className="mt-1 text-sm text-slate-400">Ask your documents. See exactly how the answer was built.</p>
        </div>
        <form onSubmit={submit} className="card space-y-4 p-6">
          <h2 className="text-lg font-semibold">{isLogin ? "Sign in" : "Create your account"}</h2>
          {!isLogin && (
            <div>
              <label className="label" htmlFor="name">Full name</label>
              <input id="name" className="input" value={fullName} onChange={(e) => setFullName(e.target.value)} />
            </div>
          )}
          <div>
            <label className="label" htmlFor="email">Email</label>
            <input id="email" type="email" required className="input" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              required
              minLength={isLogin ? 1 : 8}
              maxLength={72}
              className="input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            {!isLogin && <p className="mt-1 text-xs text-slate-500">At least 8 characters.</p>}
          </div>
          <ErrorBox error={error} />
          <Button type="submit" loading={busy} className="w-full">
            {isLogin ? "Sign in" : "Create account"}
          </Button>
          <p className="text-center text-sm text-slate-500">
            {isLogin ? "No account yet? " : "Already registered? "}
            <Link to={isLogin ? "/register" : "/login"} className="font-medium text-indigo-600 hover:underline">
              {isLogin ? "Create one" : "Sign in"}
            </Link>
          </p>
        </form>
      </div>
    </div>
  );
}
