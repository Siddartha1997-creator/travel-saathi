import type { User } from "@supabase/supabase-js";
import { isSupabaseAuthConfigured, supabase } from "./supabaseClient";

const PREVIEW_USER_KEY = "travel-saathi-preview-user";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  initials: string;
  isPreview?: boolean;
}

export interface AuthResult {
  user: AuthUser | null;
  needsEmailConfirmation?: boolean;
  message?: string;
}

export function deriveInitials(name: string, email: string): string {
  const source = name.trim() || email.split("@")[0] || "TS";
  const parts = source.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function mapSupabaseUser(user: User): AuthUser {
  const email = user.email ?? "";
  const rawName =
    typeof user.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name.trim()
      : "";
  const name = rawName || email.split("@")[0] || "Traveller";
  return {
    id: user.id,
    email,
    name,
    initials: deriveInitials(name, email),
    isPreview: false,
  };
}

function readPreviewUser(): AuthUser | null {
  try {
    const raw = localStorage.getItem(PREVIEW_USER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthUser;
    if (!parsed?.email || !parsed?.name) return null;
    return {
      ...parsed,
      initials: deriveInitials(parsed.name, parsed.email),
      isPreview: true,
    };
  } catch {
    return null;
  }
}

function savePreviewUser(user: AuthUser | null) {
  try {
    if (user) {
      localStorage.setItem(PREVIEW_USER_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(PREVIEW_USER_KEY);
    }
  } catch {
    // Ignore storage quota or private mode errors.
  }
}

export async function getCurrentAuthUser(): Promise<AuthUser | null> {
  if (supabase) {
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session?.user) return null;
    return mapSupabaseUser(data.session.user);
  }
  return readPreviewUser();
}

export async function getAccessToken(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

export function subscribeToAuthChanges(
  onChange: (user: AuthUser | null, event?: string) => void,
): () => void {
  if (!supabase) return () => {};
  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    onChange(session?.user ? mapSupabaseUser(session.user) : null, event);
  });
  return () => data.subscription.unsubscribe();
}

export async function signInWithEmail(email: string, password: string): Promise<AuthResult> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error("Please enter a valid email address.");
  }
  if (password.length < 6) {
    throw new Error("Password must be at least 6 characters.");
  }

  if (supabase) {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });
    if (error) throw new Error(error.message);
    return {
      user: data.user ? mapSupabaseUser(data.user) : null,
      message: "Signed in successfully.",
    };
  }

  const fallbackName = cleanEmail.split("@")[0].replace(/[._-]+/g, " ");
  const formattedName = fallbackName
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join(" ");
  const user: AuthUser = {
    id: `preview-${crypto.randomUUID()}`,
    email: cleanEmail,
    name: formattedName || "Traveller",
    initials: deriveInitials(formattedName, cleanEmail),
    isPreview: true,
  };
  savePreviewUser(user);
  return { user, message: "Signed in (preview mode)." };
}

export async function signUpWithEmail(params: {
  name: string;
  email: string;
  password: string;
}): Promise<AuthResult> {
  const cleanName = params.name.trim();
  const cleanEmail = params.email.trim().toLowerCase();
  if (!cleanName) {
    throw new Error("Please enter your full name.");
  }
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error("Please enter a valid email address.");
  }
  if (params.password.length < 6) {
    throw new Error("Password must be at least 6 characters.");
  }

  if (supabase) {
    const { data, error } = await supabase.auth.signUp({
      email: cleanEmail,
      password: params.password,
      options: {
        data: {
          full_name: cleanName,
        },
        emailRedirectTo: window.location.origin,
      },
    });
    if (error) throw new Error(error.message);
    if (data.user && !data.session) {
      return {
        user: null,
        needsEmailConfirmation: true,
        message: "Account created! Check your email to confirm your address before signing in.",
      };
    }
    return {
      user: data.user ? mapSupabaseUser(data.user) : null,
      message: "Welcome to Travel Saathi!",
    };
  }

  const user: AuthUser = {
    id: `preview-${crypto.randomUUID()}`,
    email: cleanEmail,
    name: cleanName,
    initials: deriveInitials(cleanName, cleanEmail),
    isPreview: true,
  };
  savePreviewUser(user);
  return { user, message: "Account created (preview mode)." };
}

export async function sendPasswordReset(email: string): Promise<string> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error("Please enter a valid email address.");
  }

  if (supabase) {
    const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
      redirectTo: window.location.origin,
    });
    if (error) throw new Error(error.message);
    return "Password reset link sent. Check your inbox.";
  }

  return "Preview mode: connect Supabase Auth to send real password reset emails.";
}

export async function updatePassword(newPassword: string): Promise<string> {
  if (newPassword.length < 6) {
    throw new Error("Password must be at least 6 characters.");
  }
  if (!supabase) {
    throw new Error("Connect Supabase Auth env vars to update your password.");
  }
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw new Error(error.message);
  return "Your password has been updated.";
}

export async function signOutUser(): Promise<void> {
  if (supabase) {
    const { error } = await supabase.auth.signOut();
    if (error) throw new Error(error.message);
    return;
  }
  savePreviewUser(null);
}

export { isSupabaseAuthConfigured };
