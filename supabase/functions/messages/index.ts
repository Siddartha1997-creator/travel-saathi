import { createClient } from "npm:@supabase/supabase-js@2";
import { corsPreflightResponse, jsonResponse } from "../_shared/cors.ts";
import { sendPushToUser } from "../_shared/webpush.ts";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function createSupabaseAdminClient() {
  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) {
    throw new Error("The Edge Function is missing its Supabase configuration.");
  }
  return createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function formatError(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object" && "message" in error) {
    return String((error as { message: unknown }).message);
  }
  return JSON.stringify(error);
}

function initialsFromName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return (name.trim() || "TS").slice(0, 2).toUpperCase();
}

function displayNameFromUser(user: { email?: string | null; user_metadata?: Record<string, unknown> }): string {
  const metaName =
    typeof user.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name.trim()
      : "";
  if (metaName) return metaName.slice(0, 80);
  if (user.email) return user.email.split("@")[0].slice(0, 80);
  return "Traveller";
}

function mapMessage(row: Record<string, unknown>, callerUserId: string) {
  return {
    id: String(row.id),
    conversationId: String(row.conversation_id),
    senderName: String(row.sender_name ?? "Traveller"),
    body: String(row.body ?? ""),
    isMine: row.sender_user_id === callerUserId,
    readAt: row.read_at ? String(row.read_at) : null,
    createdAt: String(row.created_at),
  };
}

function mapNotification(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    type: row.type === "interest" ? "interest" : "message",
    conversationId: row.conversation_id ? String(row.conversation_id) : null,
    postId: row.post_id ? String(row.post_id) : null,
    title: String(row.title ?? ""),
    body: String(row.body ?? ""),
    readAt: row.read_at ? String(row.read_at) : null,
    createdAt: String(row.created_at),
  };
}

function mapConversationSummary(
  row: Record<string, unknown>,
  post: Record<string, unknown> | undefined,
  callerUserId: string,
  lastMessageText: string,
  unreadCount: number,
) {
  const isStarter = row.starter_user_id === callerUserId;
  const counterpartName = String(isStarter ? row.owner_name : row.starter_name) || "Traveller";
  return {
    id: String(row.id),
    postId: String(row.post_id),
    counterpartName,
    counterpartInitials: initialsFromName(counterpartName),
    flight: String(post?.flight ?? ""),
    from: String(post?.origin ?? ""),
    to: String(post?.destination ?? ""),
    date: String(post?.travel_date ?? ""),
    postKind: post?.kind === "offer" ? "offer" : "request",
    postTitle: String(post?.title ?? "Journey"),
    lastMessageText,
    lastMessageAt: String(row.last_message_at ?? row.created_at),
    unreadCount,
    createdAt: String(row.created_at),
  };
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return corsPreflightResponse();
  }

  if (request.method !== "GET" && request.method !== "POST") {
    return jsonResponse({ message: "Method not allowed." }, 405, { Allow: "GET, POST, OPTIONS" });
  }

  const authHeader = request.headers.get("Authorization") ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) {
    return jsonResponse({ message: "Please sign in to use messages and notifications." }, 401);
  }

  let supabase;
  try {
    supabase = createSupabaseAdminClient();
  } catch (error) {
    console.error("Supabase Edge Function configuration error:", formatError(error));
    return jsonResponse({ message: formatError(error) }, 503);
  }

  const { data: userData, error: userError } = await supabase.auth.getUser(token);
  if (userError || !userData?.user) {
    return jsonResponse({ message: "Your session has expired. Please sign in again." }, 401);
  }

  const userId = userData.user.id;
  const userName = displayNameFromUser(userData.user);
  const postsTable = Deno.env.get("SUPABASE_ASSISTANCE_TABLE") || "assistance_posts";
  const conversationsTable = "conversations";
  const messagesTable = "messages";
  const notificationsTable = "notifications";

  try {
    if (request.method === "GET") {
      const url = new URL(request.url);
      const action = url.searchParams.get("action") ?? "";
      const conversationId = url.searchParams.get("conversationId")?.trim() ?? "";

      if (action === "notifications") {
        const { data, error } = await supabase
          .from(notificationsTable)
          .select("*")
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(30);
        if (error) throw error;
        const notifications = (data ?? []).map((row) => mapNotification(row as Record<string, unknown>));
        const unreadCount = notifications.filter((item) => !item.readAt).length;
        return jsonResponse({ notifications, unreadCount });
      }

      if (conversationId) {
        if (!UUID_REGEX.test(conversationId)) {
          return jsonResponse({ message: "A valid conversationId is required." }, 400);
        }
        const { data: convRow, error: convError } = await supabase
          .from(conversationsTable)
          .select("*")
          .eq("id", conversationId)
          .maybeSingle();
        if (convError) throw convError;
        if (!convRow) {
          return jsonResponse({ message: "Conversation not found." }, 404);
        }
        if (convRow.starter_user_id !== userId && convRow.owner_user_id !== userId) {
          return jsonResponse({ message: "You do not have access to this conversation." }, 403);
        }

        const nowIso = new Date().toISOString();
        await Promise.all([
          supabase
            .from(messagesTable)
            .update({ read_at: nowIso })
            .eq("conversation_id", conversationId)
            .neq("sender_user_id", userId)
            .is("read_at", null),
          supabase
            .from(notificationsTable)
            .update({ read_at: nowIso })
            .eq("user_id", userId)
            .eq("conversation_id", conversationId)
            .is("read_at", null),
        ]);

        const [{ data: msgRows, error: msgError }, { data: postRow }] = await Promise.all([
          supabase
            .from(messagesTable)
            .select("*")
            .eq("conversation_id", conversationId)
            .order("created_at", { ascending: true })
            .limit(200),
          supabase
            .from(postsTable)
            .select("id, flight, origin, destination, travel_date, kind, title")
            .eq("id", convRow.post_id)
            .maybeSingle(),
        ]);
        if (msgError) throw msgError;
        const messages = (msgRows ?? []).map((row) =>
          mapMessage(row as Record<string, unknown>, userId),
        );
        const lastText = messages.length > 0 ? messages[messages.length - 1].body : "";
        return jsonResponse({
          conversation: mapConversationSummary(
            convRow as Record<string, unknown>,
            (postRow ?? undefined) as Record<string, unknown> | undefined,
            userId,
            lastText,
            0,
          ),
          messages,
        });
      }

      const { data: convRows, error: convListError } = await supabase
        .from(conversationsTable)
        .select("*")
        .or(`starter_user_id.eq.${userId},owner_user_id.eq.${userId}`)
        .order("last_message_at", { ascending: false })
        .limit(100);
      if (convListError) throw convListError;

      const list = (convRows ?? []) as Record<string, unknown>[];
      if (list.length === 0) {
        return jsonResponse({ conversations: [], totalUnread: 0 });
      }

      const postIds = [...new Set(list.map((c) => String(c.post_id)))];
      const convIds = list.map((c) => String(c.id));

      const [{ data: postRows }, { data: msgRows }] = await Promise.all([
        supabase
          .from(postsTable)
          .select("id, flight, origin, destination, travel_date, kind, title")
          .in("id", postIds),
        supabase
          .from(messagesTable)
          .select("conversation_id, body, sender_user_id, read_at, created_at")
          .in("conversation_id", convIds)
          .order("created_at", { ascending: false })
          .limit(500),
      ]);

      const postMap = new Map<string, Record<string, unknown>>();
      for (const p of (postRows ?? []) as Record<string, unknown>[]) {
        postMap.set(String(p.id), p);
      }

      const lastTextMap = new Map<string, string>();
      const unreadMap = new Map<string, number>();
      for (const m of (msgRows ?? []) as Record<string, unknown>[]) {
        const cid = String(m.conversation_id);
        if (!lastTextMap.has(cid)) {
          lastTextMap.set(cid, String(m.body ?? ""));
        }
        if (m.sender_user_id !== userId && !m.read_at) {
          unreadMap.set(cid, (unreadMap.get(cid) ?? 0) + 1);
        }
      }

      const conversations = list.map((c) => {
        const cid = String(c.id);
        return mapConversationSummary(
          c,
          postMap.get(String(c.post_id)),
          userId,
          lastTextMap.get(cid) ?? "",
          unreadMap.get(cid) ?? 0,
        );
      });
      const totalUnread = conversations.reduce((sum, item) => sum + item.unreadCount, 0);
      return jsonResponse({ conversations, totalUnread });
    }

    // POST actions
    let body: Record<string, unknown>;
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      return jsonResponse({ message: "A valid JSON body is required." }, 400);
    }

    const action = typeof body?.action === "string" ? body.action : "";

    if (action === "start") {
      const postId = typeof body?.postId === "string" ? body.postId.trim() : "";
      if (!UUID_REGEX.test(postId)) {
        return jsonResponse({ message: "A valid postId is required." }, 400);
      }

      const { data: postRow, error: postError } = await supabase
        .from(postsTable)
        .select("id, user_id, name, flight, origin, destination, travel_date, kind, title")
        .eq("id", postId)
        .maybeSingle();
      if (postError) throw postError;
      if (!postRow) {
        return jsonResponse({ message: "This journey post could not be found." }, 404);
      }
      if (!postRow.user_id) {
        return jsonResponse(
          {
            message:
              "This older post isn’t linked to a user account yet, so messaging isn’t available for it.",
          },
          400,
        );
      }
      if (postRow.user_id === userId) {
        return jsonResponse({ message: "You cannot message yourself on your own post." }, 400);
      }

      const { data: existingConv } = await supabase
        .from(conversationsTable)
        .select("*")
        .eq("post_id", postId)
        .eq("starter_user_id", userId)
        .maybeSingle();

      let convRow = existingConv as Record<string, unknown> | null;
      let created = false;
      if (!convRow) {
        const { data: inserted, error: insertError } = await supabase
          .from(conversationsTable)
          .insert({
            post_id: postId,
            starter_user_id: userId,
            owner_user_id: postRow.user_id,
            starter_name: userName,
            owner_name: String(postRow.name ?? "Traveller"),
          })
          .select("*")
          .single();
        if (insertError) throw insertError;
        convRow = inserted as Record<string, unknown>;
        created = true;

        const interestTitle = `${userName} is interested in ${postRow.flight}`;
        const interestBody =
          postRow.kind === "request"
            ? `${userName} offered to help with your journey on ${postRow.flight}.`
            : `${userName} asked about your trip on ${postRow.flight}.`;

        await supabase.from(notificationsTable).insert({
          user_id: postRow.user_id,
          type: "interest",
          conversation_id: convRow.id,
          post_id: postId,
          title: interestTitle,
          body: interestBody,
        });
        await sendPushToUser(supabase, String(postRow.user_id), {
          title: interestTitle,
          body: interestBody,
          url: `/?view=messages&conversation=${convRow.id}`,
          tag: `interest-${convRow.id}`,
        });
      }

      const initialMessage =
        typeof body?.initialMessage === "string" ? body.initialMessage.trim() : "";
      if (created && initialMessage.length > 0 && initialMessage.length <= 2000) {
        const nowIso = new Date().toISOString();
        const messageTitle = `New message from ${userName}`;
        const messagePreview = initialMessage.slice(0, 140);
        await Promise.all([
          supabase.from(messagesTable).insert({
            conversation_id: convRow.id,
            sender_user_id: userId,
            sender_name: userName,
            body: initialMessage,
          }),
          supabase
            .from(conversationsTable)
            .update({ last_message_at: nowIso })
            .eq("id", convRow.id),
          supabase.from(notificationsTable).insert({
            user_id: postRow.user_id,
            type: "message",
            conversation_id: convRow.id,
            post_id: postId,
            title: messageTitle,
            body: messagePreview,
          }),
        ]);
        await sendPushToUser(supabase, String(postRow.user_id), {
          title: messageTitle,
          body: messagePreview,
          url: `/?view=messages&conversation=${convRow.id}`,
          tag: `conv-${convRow.id}`,
        });
      }

      const { data: msgRows } = await supabase
        .from(messagesTable)
        .select("*")
        .eq("conversation_id", convRow.id)
        .order("created_at", { ascending: true })
        .limit(200);
      const messages = (msgRows ?? []).map((row) =>
        mapMessage(row as Record<string, unknown>, userId),
      );
      const lastText = messages.length > 0 ? messages[messages.length - 1].body : "";

      return jsonResponse(
        {
          conversation: mapConversationSummary(
            convRow,
            postRow as Record<string, unknown>,
            userId,
            lastText,
            0,
          ),
          messages,
          created,
        },
        created ? 201 : 200,
      );
    }

    if (action === "send") {
      const conversationId =
        typeof body?.conversationId === "string" ? body.conversationId.trim() : "";
      const text = typeof body?.body === "string" ? body.body.trim() : "";
      if (!UUID_REGEX.test(conversationId)) {
        return jsonResponse({ message: "A valid conversationId is required." }, 400);
      }
      if (!text || text.length > 2000) {
        return jsonResponse({ message: "Message must be between 1 and 2000 characters." }, 400);
      }

      const { data: convRow, error: convError } = await supabase
        .from(conversationsTable)
        .select("*")
        .eq("id", conversationId)
        .maybeSingle();
      if (convError) throw convError;
      if (!convRow) {
        return jsonResponse({ message: "Conversation not found." }, 404);
      }
      if (convRow.starter_user_id !== userId && convRow.owner_user_id !== userId) {
        return jsonResponse({ message: "You do not have access to this conversation." }, 403);
      }

      const recipientUserId =
        convRow.starter_user_id === userId ? convRow.owner_user_id : convRow.starter_user_id;
      const nowIso = new Date().toISOString();

      const { data: insertedMessage, error: insertError } = await supabase
        .from(messagesTable)
        .insert({
          conversation_id: conversationId,
          sender_user_id: userId,
          sender_name: userName,
          body: text,
        })
        .select("*")
        .single();
      if (insertError) throw insertError;

      const msgTitle = `New message from ${userName}`;
      const msgPreview = text.slice(0, 140);
      await Promise.all([
        supabase
          .from(conversationsTable)
          .update({ last_message_at: nowIso })
          .eq("id", conversationId),
        supabase.from(notificationsTable).insert({
          user_id: recipientUserId,
          type: "message",
          conversation_id: conversationId,
          post_id: convRow.post_id,
          title: msgTitle,
          body: msgPreview,
        }),
      ]);
      await sendPushToUser(supabase, String(recipientUserId), {
        title: msgTitle,
        body: msgPreview,
        url: `/?view=messages&conversation=${conversationId}`,
        tag: `conv-${conversationId}`,
      });

      return jsonResponse(
        { message: mapMessage(insertedMessage as Record<string, unknown>, userId) },
        201,
      );
    }

    if (action === "markRead") {
      const nowIso = new Date().toISOString();
      const conversationId =
        typeof body?.conversationId === "string" ? body.conversationId.trim() : "";

      if (conversationId && UUID_REGEX.test(conversationId)) {
        await Promise.all([
          supabase
            .from(notificationsTable)
            .update({ read_at: nowIso })
            .eq("user_id", userId)
            .eq("conversation_id", conversationId)
            .is("read_at", null),
          supabase
            .from(messagesTable)
            .update({ read_at: nowIso })
            .eq("conversation_id", conversationId)
            .neq("sender_user_id", userId)
            .is("read_at", null),
        ]);
      } else {
        await supabase
          .from(notificationsTable)
          .update({ read_at: nowIso })
          .eq("user_id", userId)
          .is("read_at", null);
      }
      return jsonResponse({ ok: true });
    }

    return jsonResponse({ message: "Unsupported action." }, 400);
  } catch (error) {
    console.error("Messages Edge Function failed:", formatError(error));
    return jsonResponse({ message: "Could not complete the messaging request." }, 500);
  }
});
