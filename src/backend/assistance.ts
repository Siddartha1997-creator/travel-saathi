import { backendApiUrl } from "./api";
import { getAccessToken } from "./auth";
import type {
  AssistancePost,
  FlightLookupResult,
  NewAssistancePost,
} from "./types";

const LOCAL_STORAGE_KEY = "travel-saathi-posts";

export const demoPosts: AssistancePost[] = [
  {
    id: "demo-1",
    kind: "offer",
    name: "Ananya R.",
    initials: "AR",
    verified: false,
    title: "Happy to help your parents on their journey",
    flight: "AI 101",
    from: "New Delhi (DEL)",
    to: "New York (JFK)",
    date: "2027-01-18",
    time: "2:15 AM",
    amount: 40,
    currency: "USD",
    negotiable: true,
    details:
      "I travel this route often and can help with check-in, finding the gate, and settling in onboard.",
    gender: "female",
    languages: ["English", "Hindi"],
    assistanceTags: ["Boarding & gate", "First-time flyer"],
    createdAt: "2026-12-12T09:00:00.000Z",
  },
  {
    id: "demo-2",
    kind: "request",
    name: "Rahul M.",
    initials: "RM",
    verified: false,
    title: "Looking for a kind co-passenger for my parents",
    flight: "AI 187",
    from: "Mumbai (BOM)",
    to: "New York (JFK)",
    date: "2027-01-21",
    time: "1:30 AM",
    amount: 60,
    currency: "USD",
    negotiable: true,
    details:
      "They speak Hindi and Marathi. Any help navigating the airport and getting comfortable on the flight means a lot.",
    requestFor: "someone_else",
    travelerRelation: "parents",
    gender: "prefer_not_to_say",
    preferredGender: "any",
    languages: ["Hindi", "Marathi"],
    assistanceTags: ["Wheelchair", "Language help", "Immigration & forms"],
    createdAt: "2026-12-11T09:00:00.000Z",
  },
  {
    id: "demo-3",
    kind: "offer",
    name: "Dev P.",
    initials: "DP",
    verified: false,
    title: "Can guide a first-time flyer from Mumbai",
    flight: "AI 119",
    from: "Mumbai (BOM)",
    to: "Newark (EWR)",
    date: "2027-01-24",
    time: "12:45 AM",
    amount: 35,
    currency: "USD",
    negotiable: true,
    details:
      "I'll be on the same flight and can be a friendly face through boarding and the long journey.",
    gender: "male",
    languages: ["English", "Gujarati", "Hindi"],
    assistanceTags: ["First-time flyer", "Layover & transit", "Boarding & gate"],
    createdAt: "2026-12-10T09:00:00.000Z",
  },
];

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
  return [...readLocalPosts(), ...demoPosts];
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
