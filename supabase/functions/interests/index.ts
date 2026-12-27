import { createClient } from "npm:@supabase/supabase-js@2";
import { corsPreflightResponse, jsonResponse } from "../_shared/cors.ts";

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

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return corsPreflightResponse();
  }

  if (request.method !== "GET" && request.method !== "POST" && request.method !== "DELETE") {
    return jsonResponse(
      { message: "Method not allowed." },
      405,
      { Allow: "GET, POST, DELETE, OPTIONS" },
    );
  }

  const authHeader = request.headers.get("Authorization") ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) {
    return jsonResponse({ message: "Please sign in to save or view your trip connections." }, 401);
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
  const interestsTable = Deno.env.get("SUPABASE_INTERESTS_TABLE") || "post_interests";
  const postsTable = Deno.env.get("SUPABASE_ASSISTANCE_TABLE") || "assistance_posts";

  try {
    if (request.method === "GET") {
      const { data, error } = await supabase
        .from(interestsTable)
        .select("post_id")
        .eq("user_id", userId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return jsonResponse({
        postIds: (data ?? []).map((row) => String((row as { post_id: unknown }).post_id)),
      });
    }

    let postId = "";
    if (request.method === "DELETE") {
      postId = new URL(request.url).searchParams.get("postId")?.trim() ?? "";
    }
    if (!postId) {
      try {
        const body = (await request.json()) as { postId?: unknown };
        if (typeof body?.postId === "string") {
          postId = body.postId.trim();
        }
      } catch {
        // Ignore empty or non-JSON body if query param was missing.
      }
    }

    if (!UUID_REGEX.test(postId)) {
      return jsonResponse({ message: "A valid postId is required." }, 400);
    }

    if (request.method === "POST") {
      const { data: postRow, error: postError } = await supabase
        .from(postsTable)
        .select("id, user_id")
        .eq("id", postId)
        .maybeSingle();
      if (postError) throw postError;
      if (!postRow) {
        return jsonResponse({ message: "This journey post could not be found." }, 404);
      }
      if ((postRow as { user_id?: string | null }).user_id === userId) {
        return jsonResponse(
          { message: "You cannot offer help or ask about your own post." },
          400,
        );
      }

      const { error: upsertError } = await supabase
        .from(interestsTable)
        .upsert(
          { post_id: postId, user_id: userId },
          { onConflict: "post_id,user_id" },
        );
      if (upsertError) throw upsertError;
      return jsonResponse({ postId, interested: true }, 201);
    }

    const { error: deleteError } = await supabase
      .from(interestsTable)
      .delete()
      .eq("post_id", postId)
      .eq("user_id", userId);
    if (deleteError) throw deleteError;
    return jsonResponse({ postId, interested: false }, 200);
  } catch (error) {
    console.error("Interests Edge Function failed:", formatError(error));
    return jsonResponse({ message: "Could not update your trip connection." }, 500);
  }
});
