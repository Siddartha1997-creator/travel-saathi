import { backendApiUrl } from "./api";
import { getAccessToken } from "./auth";
import type {
  AssistancePost,
  FlightLookupResult,
  NewAssistancePost,
} from "./types";

const LOCAL_STORAGE_KEY = "travel-saathi-posts";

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
