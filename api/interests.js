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

export default async function handler(request, response) {
  if (request.method !== "GET" && request.method !== "POST" && request.method !== "DELETE") {
    response.setHeader("Allow", "GET, POST, DELETE");
    return response.status(405).json({ message: "Method not allowed." });
  }

  const token = extractBearerToken(request.headers?.authorization);
  if (!token) {
    return response
      .status(401)
      .json({ message: "Please sign in to save or view your trip connections." });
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
  const interestsTable = process.env.SUPABASE_INTERESTS_TABLE || "post_interests";
  const postsTable = process.env.SUPABASE_ASSISTANCE_TABLE || "assistance_posts";

  try {
    if (request.method === "GET") {
      const { data, error } = await supabase
        .from(interestsTable)
        .select("post_id")
        .eq("user_id", userId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return response.status(200).json({
        postIds: (data ?? []).map((row) => String(row.post_id)),
      });
    }

    const queryPostId = typeof request.query?.postId === "string" ? request.query.postId : "";
    const bodyPostId = typeof request.body?.postId === "string" ? request.body.postId : "";
    const postId = (queryPostId || bodyPostId).trim();

    if (!isValidPostId(postId)) {
      return response.status(400).json({ message: "A valid postId is required." });
    }

    if (request.method === "POST") {
      const { data: postRow, error: postError } = await supabase
        .from(postsTable)
        .select("id, user_id")
        .eq("id", postId)
        .maybeSingle();
      if (postError) throw postError;
      if (!postRow) {
        return response.status(404).json({ message: "This journey post could not be found." });
      }
      if (postRow.user_id && postRow.user_id === userId) {
        return response
          .status(400)
          .json({ message: "You cannot offer help or ask about your own post." });
      }

      const { error: upsertError } = await supabase
        .from(interestsTable)
        .upsert(
          { post_id: postId, user_id: userId },
          { onConflict: "post_id,user_id" },
        );
      if (upsertError) throw upsertError;
      return response.status(201).json({ postId, interested: true });
    }

    const { error: deleteError } = await supabase
      .from(interestsTable)
      .delete()
      .eq("post_id", postId)
      .eq("user_id", userId);
    if (deleteError) throw deleteError;
    return response.status(200).json({ postId, interested: false });
  } catch (error) {
    console.error("Interests API request failed:", error.message ?? error);
    return response.status(500).json({ message: "Could not update your trip connection." });
  }
}
