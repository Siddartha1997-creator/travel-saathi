import { backendApiUrl } from "./api";
import { getAccessToken } from "./auth";
import type {
  AppNotification,
  ChatMessage,
  ConversationSummary,
} from "./types";

async function messagesRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const token = await getAccessToken();
  const base = backendApiUrl || "/api";
  const response = await fetch(`${base}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init?.headers,
    },
  });
  if (!response.ok) {
    const text = await response.text();
    let message = `Could not complete request (${response.status}).`;
    if (text) {
      try {
        const body = JSON.parse(text) as { message?: unknown };
        if (typeof body.message === "string") message = body.message;
      } catch (error) {
        if (!(error instanceof SyntaxError)) throw error;
      }
    }
    throw new Error(message);
  }
  return (await response.json()) as T;
}

export async function listConversations(): Promise<{
  conversations: ConversationSummary[];
  totalUnread: number;
}> {
  if (!backendApiUrl) {
    return { conversations: [], totalUnread: 0 };
  }
  return messagesRequest<{ conversations: ConversationSummary[]; totalUnread: number }>(
    "/messages",
  );
}

export async function getConversationThread(conversationId: string): Promise<{
  conversation: ConversationSummary;
  messages: ChatMessage[];
}> {
  const params = new URLSearchParams({ conversationId });
  return messagesRequest<{ conversation: ConversationSummary; messages: ChatMessage[] }>(
    `/messages?${params.toString()}`,
  );
}

export async function startConversation(
  postId: string,
  initialMessage?: string,
): Promise<{
  conversation: ConversationSummary;
  messages: ChatMessage[];
  created: boolean;
}> {
  return messagesRequest<{
    conversation: ConversationSummary;
    messages: ChatMessage[];
    created: boolean;
  }>("/messages", {
    method: "POST",
    body: JSON.stringify({
      action: "start",
      postId,
      ...(initialMessage ? { initialMessage } : {}),
    }),
  });
}

export async function sendChatMessage(
  conversationId: string,
  body: string,
): Promise<ChatMessage> {
  const result = await messagesRequest<{ message: ChatMessage }>("/messages", {
    method: "POST",
    body: JSON.stringify({ action: "send", conversationId, body }),
  });
  return result.message;
}

export async function listNotifications(): Promise<{
  notifications: AppNotification[];
  unreadCount: number;
}> {
  if (!backendApiUrl) {
    return { notifications: [], unreadCount: 0 };
  }
  return messagesRequest<{ notifications: AppNotification[]; unreadCount: number }>(
    "/messages?action=notifications",
  );
}

export async function markRead(conversationId?: string): Promise<void> {
  if (!backendApiUrl) return;
  await messagesRequest<{ ok: boolean }>("/messages", {
    method: "POST",
    body: JSON.stringify({
      action: "markRead",
      ...(conversationId ? { conversationId } : {}),
    }),
  });
}
