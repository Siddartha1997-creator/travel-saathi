import { useEffect, useState, type FormEvent } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  UserRound,
  X,
} from "lucide-react";
import {
  isSupabaseAuthConfigured,
  sendPasswordReset,
  signInWithEmail,
  signUpWithEmail,
  updatePassword,
  type AuthUser,
} from "../backend/auth";

export type AuthMode = "signin" | "signup" | "reset" | "update-password" | "verify-email";

export function AuthModal({
  initialMode = "signin",
  promptMessage,
  onClose,
  onAuthenticated,
}: {
  initialMode?: AuthMode;
  promptMessage?: string;
  onClose: () => void;
  onAuthenticated: (user: AuthUser, message?: string) => void;
}) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError("");
    setNotice("");
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setNotice("");

    if ((mode === "signup" || mode === "update-password") && password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setLoading(true);
    try {
      if (mode === "update-password") {
        const message = await updatePassword(password);
        setNotice(message);
        setPassword("");
        setConfirmPassword("");
        window.setTimeout(() => onClose(), 1200);
        return;
      }

      if (mode === "reset") {
        const message = await sendPasswordReset(email);
        setNotice(message);
        return;
      }

      if (mode === "signin") {
        const result = await signInWithEmail(email, password);
        if (result.user) {
          onAuthenticated(result.user, result.message);
        } else if (result.message) {
          setNotice(result.message);
        }
        return;
      }

      const result = await signUpWithEmail({ name, email, password });
      if (result.needsEmailConfirmation) {
        setNotice(
          result.message ?? "Check your email to confirm your account before signing in.",
        );
        setPassword("");
        setConfirmPassword("");
        setMode("verify-email");
        return;
      }
      if (result.user) {
        onAuthenticated(result.user, result.message);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not complete authentication.");
    } finally {
      setLoading(false);
    }
  };

  const title =
    mode === "signup"
      ? "Create your account"
      : mode === "verify-email"
        ? "Verify your email"
        : mode === "reset"
          ? "Reset your password"
          : mode === "update-password"
            ? "Set a new password"
            : "Welcome back";
  const subtitle =
    mode === "signup"
      ? "Join Travel Saathi to post journeys and connect with co-passengers."
      : mode === "verify-email"
        ? "One last step before you start connecting with co-passengers."
        : mode === "reset"
          ? "Enter your email and we’ll send you a link to choose a new password."
          : mode === "update-password"
            ? "Choose a new password for your Travel Saathi account."
            : "Sign in with your email to manage your journeys and profile.";

  return (
    <div
      className="modal-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className="post-modal auth-modal" role="dialog" aria-modal="true" aria-labelledby="auth-modal-title">
        <div className="modal-header">
          <div>
            <p className="eyebrow"><ShieldCheck size={14} /> TRAVEL SAATHI ACCOUNT</p>
            <h2 id="auth-modal-title">{title}</h2>
            <p>{subtitle}</p>
          </div>
          <button className="icon-button close-modal" aria-label="Close dialog" onClick={onClose}>
            <X size={20} />
          </button>
        </div>

        {mode !== "reset" && mode !== "update-password" && mode !== "verify-email" && (
          <div className="kind-toggle" role="tablist" aria-label="Authentication mode">
            <button
              type="button"
              role="tab"
              aria-selected={mode === "signin"}
              className={mode === "signin" ? "active" : ""}
              onClick={() => switchMode("signin")}
            >
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "signup"}
              className={mode === "signup" ? "active" : ""}
              onClick={() => switchMode("signup")}
            >
              Create account
            </button>
          </div>
        )}

        {promptMessage && mode !== "verify-email" && (
          <div className="auth-notice" role="status" style={{ marginBottom: 14 }}>
            <ShieldCheck size={15} />
            <span>{promptMessage}</span>
          </div>
        )}

        {!isSupabaseAuthConfigured && (
          <div className="auth-preview-note">
            Preview mode: add <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> to enable live email verification and accounts.
          </div>
        )}

        {mode === "verify-email" ? (
          <div className="verify-email-card" role="status">
            <div className="verify-email-icon" aria-hidden="true">
              <Mail size={26} />
            </div>
            <h3>Check your inbox</h3>
            <p>
              We created your account and sent a verification link to{" "}
              <strong>{email.trim().toLowerCase()}</strong>. Click the link in that email to
              verify your account, then sign in.
            </p>
            <p className="verify-email-tip">
              Don’t see it? Check your spam or promotions folder.
            </p>
            <div className="modal-actions auth-actions">
              <button type="button" className="cancel-button" onClick={() => switchMode("signin")}>
                Back to sign in
              </button>
              <button type="button" className="primary-button" onClick={onClose}>
                Got it
              </button>
            </div>
          </div>
        ) : (
        <form className="post-form auth-form" onSubmit={handleSubmit}>
          {mode === "signup" && (
            <div className="field-group">
              <label htmlFor="auth-name">Full name</label>
              <div className="auth-input-wrap">
                <UserRound size={15} />
                <input
                  id="auth-name"
                  type="text"
                  autoComplete="name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="e.g. Shreya Kapoor"
                  required
                />
              </div>
            </div>
          )}

          {mode !== "update-password" && (
            <div className="field-group">
              <label htmlFor="auth-email">Email address</label>
              <div className="auth-input-wrap">
                <Mail size={15} />
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@example.com"
                  required
                />
              </div>
            </div>
          )}

          {mode !== "reset" && (
            <div className="field-group">
              <div className="auth-label-row">
                <label htmlFor="auth-password">Password</label>
                {mode === "signin" && (
                  <button
                    type="button"
                    className="auth-text-link"
                    onClick={() => switchMode("reset")}
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <div className="auth-input-wrap">
                <Lock size={15} />
                <input
                  id="auth-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete={mode === "signup" ? "new-password" : "current-password"}
                  minLength={6}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder={mode === "signup" ? "At least 6 characters" : "Enter your password"}
                  required
                />
                <button
                  type="button"
                  className="password-toggle"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  onClick={() => setShowPassword((visible) => !visible)}
                >
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>
          )}

          {(mode === "signup" || mode === "update-password") && (
            <div className="field-group">
              <label htmlFor="auth-confirm-password">Confirm password</label>
              <div className="auth-input-wrap">
                <Lock size={15} />
                <input
                  id="auth-confirm-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  minLength={6}
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  placeholder="Re-enter your password"
                  required
                />
              </div>
            </div>
          )}

          {error && <div className="form-error" role="alert">{error}</div>}
          {notice && (
            <div className="auth-notice" role="status">
              <CheckCircle2 size={15} />
              <span>{notice}</span>
            </div>
          )}

          <div className="modal-actions auth-actions">
            {mode === "reset" ? (
              <button type="button" className="cancel-button" onClick={() => switchMode("signin")}>
                Back to sign in
              </button>
            ) : (
              <button type="button" className="cancel-button" onClick={onClose}>
                Cancel
              </button>
            )}
            <button type="submit" className="primary-button" disabled={loading}>
                  {loading ? (
                <>
                  <Loader2 size={14} className="spin" />
                  {mode === "signup"
                    ? "Creating…"
                    : mode === "reset"
                      ? "Sending…"
                      : mode === "update-password"
                        ? "Updating…"
                        : "Signing in…"}
                </>
              ) : (
                <>
                  {mode === "signup"
                    ? "Create account"
                    : mode === "reset"
                      ? "Send reset link"
                      : mode === "update-password"
                        ? "Update password"
                        : "Sign in"}
                  <ArrowRight size={15} />
                </>
              )}
            </button>
          </div>
        </form>
        )}
      </section>
    </div>
  );
}
