import { createClient } from "@supabase/supabase-js";
import { extractBearerToken, isValidPostId } from "../src/backend/interests.js";

function createSupabaseAdminClient() {
  const url = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    const error = new Error("The API is missing its Supabase configuration.");
    error.statusCode = 503;
    throw error;
  }
  return createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function initialsFromName(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return (String(name || "").trim() || "TS").slice(0, 2).toUpperCase();
}

function displayNameFromUser(user) {
  const metaName =
    typeof user?.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name.trim()
      : "";
  if (metaName) return metaName.slice(0, 80);
  if (user?.email) return user.email.split("@")[0].slice(0, 80);
  return "Traveller";
}

function mapMessage(row, callerUserId) {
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

function mapNotification(row) {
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

function mapConversationSummary(row, post, callerUserId, lastMessageText, unreadCount) {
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

export default async function handler(request, response) {
  if (request.method !== "GET" && request.method !== "POST") {
    response.setHeader("Allow", "GET, POST");
    return response.status(405).json({ message: "Method not allowed." });
  }

  const token = extractBearerToken(request.headers?.authorization);
  if (!token) {
    return response
      .status(401)
      .json({ message: "Please sign in to use messages and notifications." });
  }

  let supabase;
  try {
    supabase = createSupabaseAdminClient();
  } catch (error) {
    return response.status(error.statusCode ?? 500).json({ message: error.message });
  }

  const { data: userData, error: userError } = await supabase.auth.getUser(token);
  if (userError || !userData?.user) {
    return response
      .status(401)
      .json({ message: "Your session has expired. Please sign in again." });
  }

  const userId = userData.user.id;
  const userName = displayNameFromUser(userData.user);
  const postsTable = process.env.SUPABASE_ASSISTANCE_TABLE || "assistance_posts";

  try {
    if (request.method === "GET") {
      const action = typeof request.query?.action === "string" ? request.query.action : "";
      const conversationId =
        typeof request.query?.conversationId === "string"
          ? request.query.conversationId.trim()
          : "";

      if (action === "notifications") {
        const { data, error } = await supabase
          .from("notifications")
          .select("*")
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(30);
        if (error) throw error;
        const notifications = (data ?? []).map(mapNotification);
        const unreadCount = notifications.filter((item) => !item.readAt).length;
        return response.status(200).json({ notifications, unreadCount });
      }

      if (conversationId) {
        if (!isValidPostId(conversationId)) {
          return response.status(400).json({ message: "A valid conversationId is required." });
        }
        const { data: convRow, error: convError } = await supabase
          .from("conversations")
          .select("*")
          .eq("id", conversationId)
          .maybeSingle();
        if (convError) throw convError;
        if (!convRow) return response.status(404).json({ message: "Conversation not found." });
        if (convRow.starter_user_id !== userId && convRow.owner_user_id !== userId) {
          return response.status(403).json({ message: "You do not have access to this conversation." });
        }

        const nowIso = new Date().toISOString();
        await Promise.all([
          supabase
            .from("messages")
            .update({ read_at: nowIso })
            .eq("conversation_id", conversationId)
            .neq("sender_user_id", userId)
            .is("read_at", null),
          supabase
            .from("notifications")
            .update({ read_at: nowIso })
            .eq("user_id", userId)
            .eq("conversation_id", conversationId)
            .is("read_at", null),
        ]);

        const [{ data: msgRows, error: msgError }, { data: postRow }] = await Promise.all([
          supabase
            .from("messages")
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
        const messages = (msgRows ?? []).map((row) => mapMessage(row, userId));
        return response.status(200).json({
          conversation: mapConversationSummary(
            convRow,
            postRow ?? undefined,
            userId,
            messages.length > 0 ? messages[messages.length - 1].body : "",
            0,
          ),
          messages,
        });
      }

      const { data: convRows, error: convListError } = await supabase
        .from("conversations")
        .select("*")
        .or(`starter_user_id.eq.${userId},owner_user_id.eq.${userId}`)
        .order("last_message_at", { ascending: false })
        .limit(100);
      if (convListError) throw convListError;

      const list = convRows ?? [];
      if (list.length === 0) {
        return response.status(200).json({ conversations: [], totalUnread: 0 });
      }

      const postIds = [...new Set(list.map((c) => String(c.post_id)))];
      const convIds = list.map((c) => String(c.id));

      const [{ data: postRows }, { data: msgRows }] = await Promise.all([
        supabase
          .from(postsTable)
          .select("id, flight, origin, destination, travel_date, kind, title")
          .in("id", postIds),
        supabase
          .from("messages")
          .select("conversation_id, body, sender_user_id, read_at, created_at")
          .in("conversation_id", convIds)
          .order("created_at", { ascending: false })
          .limit(500),
      ]);

      const postMap = new Map((postRows ?? []).map((p) => [String(p.id), p]));
      const lastTextMap = new Map();
      const unreadMap = new Map();
      for (const m of msgRows ?? []) {
        const cid = String(m.conversation_id);
        if (!lastTextMap.has(cid)) lastTextMap.set(cid, String(m.body ?? ""));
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
      return response.status(200).json({
        conversations,
        totalUnread: conversations.reduce((sum, item) => sum + item.unreadCount, 0),
      });
    }

    const body = request.body ?? {};
    const action = typeof body.action === "string" ? body.action : "";

    if (action === "start") {
      const postId = typeof body.postId === "string" ? body.postId.trim() : "";
      if (!isValidPostId(postId)) {
        return response.status(400).json({ message: "A valid postId is required." });
      }
      const { data: postRow, error: postError } = await supabase
        .from(postsTable)
        .select("id, user_id, name, flight, origin, destination, travel_date, kind, title")
        .eq("id", postId)
        .maybeSingle();
      if (postError) throw postError;
      if (!postRow) return response.status(404).json({ message: "This journey post could not be found." });
      if (!postRow.user_id) {
        return response.status(400).json({
          message:
            "This older post isn’t linked to a user account yet, so messaging isn’t available for it.",
        });
      }
      if (postRow.user_id === userId) {
        return response.status(400).json({ message: "You cannot message yourself on your own post." });
      }

      const { data: existingConv } = await supabase
        .from("conversations")
        .select("*")
        .eq("post_id", postId)
        .eq("starter_user_id", userId)
        .maybeSingle();

      let convRow = existingConv;
      let created = false;
      if (!convRow) {
        const { data: inserted, error: insertError } = await supabase
          .from("conversations")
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
        convRow = inserted;
        created = true;
        await supabase.from("notifications").insert({
          user_id: postRow.user_id,
          type: "interest",
          conversation_id: convRow.id,
          post_id: postId,
          title: `${userName} is interested in ${postRow.flight}`,
          body:
            postRow.kind === "request"
              ? `${userName} offered to help with your journey on ${postRow.flight}.`
              : `${userName} asked about your trip on ${postRow.flight}.`,
        });
      }

      const { data: msgRows } = await supabase
        .from("messages")
        .select("*")
        .eq("conversation_id", convRow.id)
        .order("created_at", { ascending: true })
        .limit(200);
      const messages = (msgRows ?? []).map((row) => mapMessage(row, userId));
      return response.status(created ? 201 : 200).json({
        conversation: mapConversationSummary(
          convRow,
          postRow,
          userId,
          messages.length > 0 ? messages[messages.length - 1].body : "",
          0,
        ),
        messages,
        created,
      });
    }

    if (action === "send") {
      const conversationId =
        typeof body.conversationId === "string" ? body.conversationId.trim() : "";
      const text = typeof body.body === "string" ? body.body.trim() : "";
      if (!isValidPostId(conversationId)) {
        return response.status(400).json({ message: "A valid conversationId is required." });
      }
      if (!text || text.length > 2000) {
        return response.status(400).json({ message: "Message must be between 1 and 2000 characters." });
      }
      const { data: convRow, error: convError } = await supabase
        .from("conversations")
        .select("*")
        .eq("id", conversationId)
        .maybeSingle();
      if (convError) throw convError;
      if (!convRow) return response.status(404).json({ message: "Conversation not found." });
      if (convRow.starter_user_id !== userId && convRow.owner_user_id !== userId) {
        return response.status(403).json({ message: "You do not have access to this conversation." });
      }

      const recipientUserId =
        convRow.starter_user_id === userId ? convRow.owner_user_id : convRow.starter_user_id;
      const nowIso = new Date().toISOString();
      const { data: insertedMessage, error: insertError } = await supabase
        .from("messages")
        .insert({
          conversation_id: conversationId,
          sender_user_id: userId,
          sender_name: userName,
          body: text,
        })
        .select("*")
        .single();
      if (insertError) throw insertError;
      await Promise.all([
        supabase
          .from("conversations")
          .update({ last_message_at: nowIso })
          .eq("id", conversationId),
        supabase.from("notifications").insert({
          user_id: recipientUserId,
          type: "message",
          conversation_id: conversationId,
          post_id: convRow.post_id,
          title: `New message from ${userName}`,
          body: text.slice(0, 140),
        }),
      ]);
      return response.status(201).json({ message: mapMessage(insertedMessage, userId) });
    }

    if (action === "markRead") {
      const nowIso = new Date().toISOString();
      const conversationId =
        typeof body.conversationId === "string" ? body.conversationId.trim() : "";
      if (conversationId && isValidPostId(conversationId)) {
        await Promise.all([
          supabase
            .from("notifications")
            .update({ read_at: nowIso })
            .eq("user_id", userId)
            .eq("conversation_id", conversationId)
            .is("read_at", null),
          supabase
            .from("messages")
            .update({ read_at: nowIso })
            .eq("conversation_id", conversationId)
            .neq("sender_user_id", userId)
            .is("read_at", null),
        ]);
      } else {
        await supabase
          .from("notifications")
          .update({ read_at: nowIso })
          .eq("user_id", userId)
          .is("read_at", null);
      }
      return response.status(200).json({ ok: true });
    }

    return response.status(400).json({ message: "Unsupported action." });
  } catch (error) {
    console.error("Messages API request failed:", error.message ?? error);
    return response.status(500).json({ message: "Could not complete the messaging request." });
  }
}
