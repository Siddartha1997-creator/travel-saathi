import { backendApiUrl } from "./api";
import { getAccessToken } from "./auth";
import type {
  AssistancePost,
  FlightLookupResult,
  NewAssistancePost,
} from "./types";

const LOCAL_STORAGE_KEY = "travel-saathi-posts";
const LOCAL_INTERESTS_PREFIX = "travel-saathi-interests:";

function readLocalInterests(userId: string): string[] {
  try {
    const raw = localStorage.getItem(`${LOCAL_INTERESTS_PREFIX}${userId}`);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

function writeLocalInterests(userId: string, postIds: string[]) {
  try {
    localStorage.setItem(`${LOCAL_INTERESTS_PREFIX}${userId}`, JSON.stringify(postIds));
  } catch {
    // Ignore storage errors.
  }
}

export async function listUserInterests(userId: string): Promise<string[]> {
  if (!userId) return [];
  if (backendApiUrl) {
    const data = await requestJson<{ postIds: string[] }>("/interests");
    return Array.isArray(data.postIds) ? data.postIds : [];
  }
  return readLocalInterests(userId);
}

export async function addPostInterest(userId: string, postId: string): Promise<void> {
  if (backendApiUrl) {
    await requestJson<{ postId: string; interested: boolean }>("/interests", {
      method: "POST",
      body: JSON.stringify({ postId }),
    });
    return;
  }
  const existing = readLocalInterests(userId);
  if (!existing.includes(postId)) {
    writeLocalInterests(userId, [postId, ...existing]);
  }
}

export async function removePostInterest(userId: string, postId: string): Promise<void> {
  if (backendApiUrl) {
    const params = new URLSearchParams({ postId });
    await requestJson<{ postId: string; interested: boolean }>(`/interests?${params.toString()}`, {
      method: "DELETE",
    });
    return;
  }
  const existing = readLocalInterests(userId);
  writeLocalInterests(
    userId,
    existing.filter((id) => id !== postId),
  );
}

function readLocalPosts(): AssistancePost[] {
  try {
    const stored = localStorage.getItem(LOCAL_STORAGE_KEY);
    return stored ? (JSON.parse(stored) as AssistancePost[]) : [];
  } catch (error) {
    console.error("Could not read locally saved Travel Saathi posts.", error);
    return [];
  }
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const accessToken = await getAccessToken();
  const response = await fetch(`${backendApiUrl}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...init?.headers,
    },
  });
  if (!response.ok) {
    const responseText = await response.text();
    let message = responseText || `Backend request failed (${response.status}).`;
    if (responseText) {
      try {
        const body = JSON.parse(responseText) as { detail?: unknown; message?: unknown };
        if (typeof body.message === "string") message = body.message;
        else if (typeof body.detail === "string") message = body.detail;
        else if (body.detail !== undefined) message = JSON.stringify(body.detail);
      } catch (error) {
        if (!(error instanceof SyntaxError)) throw error;
      }
    }
    throw new Error(message);
  }
  return (await response.json()) as T;
}

export async function listAssistancePosts(): Promise<AssistancePost[]> {
  if (backendApiUrl) {
    return requestJson<AssistancePost[]>("/assistance");
  }
  return readLocalPosts();
}

export async function createAssistancePost(
  post: NewAssistancePost,
): Promise<AssistancePost> {
  if (backendApiUrl) {
    return requestJson<AssistancePost>("/assistance", {
      method: "POST",
      body: JSON.stringify(post),
    });
  }

  const saved: AssistancePost = {
    ...post,
    id: `local-${crypto.randomUUID()}`,
    createdAt: new Date().toISOString(),
  };
  const existing = readLocalPosts();
  localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify([saved, ...existing]));
  return saved;
}

export async function lookupFlight(
  flight: string,
  date: string,
): Promise<FlightLookupResult> {
  const params = new URLSearchParams({ flight, date });
  const base = backendApiUrl || "/api";
  const response = await fetch(`${base}/flight-lookup?${params.toString()}`);
  if (!response.ok) {
    const responseText = await response.text();
    let message = `Could not look up flight (${response.status}).`;
    if (responseText) {
      try {
        const body = JSON.parse(responseText) as { message?: unknown };
        if (typeof body.message === "string") message = body.message;
      } catch (error) {
        if (!(error instanceof SyntaxError)) throw error;
      }
    }
    throw new Error(message);
  }
  return (await response.json()) as FlightLookupResult;
}
