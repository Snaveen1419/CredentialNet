import { useState } from "react";
import { api } from "./api";
import { ShieldCheck, LockKeyhole, Mail, ArrowRight, LoaderCircle } from "lucide-react";
import "./Login.css";

export default function Login({ onLogin }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setLoading(true);

    try {
      const result = await api.login(email.trim(), password);
      onLogin(result.user);
    } catch (err) {
      setError(err.message || "Unable to sign in. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="login-screen">
      <div className="login-glow login-glow-one" />
      <div className="login-glow login-glow-two" />

      <section className="login-card">
        <div className="login-brand">
          <div className="login-brand-icon">
            <ShieldCheck size={29} />
          </div>
          <div>
            <h1>Credential<span>Net</span></h1>
            <p>Academic Credential Verification Network</p>
          </div>
        </div>

        <div className="login-heading">
          <span className="login-eyebrow">SECURE ACCESS PORTAL</span>
          <h2>Welcome back</h2>
          <p>Sign in to access your CredentialNet workspace.</p>
        </div>

        <form onSubmit={handleSubmit} className="login-form">
          <label htmlFor="login-email">Email address</label>
          <div className="login-input-wrap">
            <Mail size={18} />
            <input
              id="login-email"
              type="email"
              placeholder="Enter your registered email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="username"
              required
            />
          </div>

          <label htmlFor="login-password">Password</label>
          <div className="login-input-wrap">
            <LockKeyhole size={18} />
            <input
              id="login-password"
              type="password"
              placeholder="Enter your password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
              required
            />
          </div>

          {error && (
            <div className="login-error" role="alert">
              {error}
            </div>
          )}

          <button className="login-submit" type="submit" disabled={loading}>
            {loading ? (
              <>
                <LoaderCircle size={18} className="login-spinner" />
                Signing in...
              </>
            ) : (
              <>
                Sign in securely
                <ArrowRight size={18} />
              </>
            )}
          </button>
        </form>

        <div className="login-security">
          <LockKeyhole size={15} />
          <span>Protected access · Blockchain-backed credential network</span>
        </div>
      </section>

      <p className="login-footer">
        CREDENTIALNET · ACADEMIC TRUST INFRASTRUCTURE
      </p>
    </main>
  );
}
