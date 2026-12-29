import { createClient } from "npm:@supabase/supabase-js@2";
import { corsPreflightResponse, jsonResponse } from "../_shared/cors.ts";
import { isVapidConfigured } from "../_shared/webpush.ts";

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
    return jsonResponse({ message: "Please sign in to manage push notifications." }, 401);
  }

  let supabase;
  try {
    supabase = createSupabaseAdminClient();
  } catch (error) {
    return jsonResponse({ message: formatError(error) }, 503);
  }

  const { data: userData, error: userError } = await supabase.auth.getUser(token);
  if (userError || !userData?.user) {
    return jsonResponse({ message: "Your session has expired. Please sign in again." }, 401);
  }

  const userId = userData.user.id;
  const table = "push_subscriptions";

  try {
    if (request.method === "GET") {
      const { count, error } = await supabase
        .from(table)
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId);
      if (error) throw error;
      return jsonResponse({
        enabled: isVapidConfigured(),
        subscribed: (count ?? 0) > 0,
        deviceCount: count ?? 0,
      });
    }

    if (request.method === "POST") {
      let body: { subscription?: { endpoint?: string; keys?: { p256dh?: string; auth?: string } } };
      try {
        body = await request.json();
      } catch {
        return jsonResponse({ message: "A valid JSON subscription is required." }, 400);
      }
      const sub = body?.subscription;
      const endpoint = typeof sub?.endpoint === "string" ? sub.endpoint.trim() : "";
      const p256dh = typeof sub?.keys?.p256dh === "string" ? sub.keys.p256dh.trim() : "";
      const auth = typeof sub?.keys?.auth === "string" ? sub.keys.auth.trim() : "";

      if (!endpoint || !endpoint.startsWith("https://") || !p256dh || !auth) {
        return jsonResponse({ message: "A valid Web Push subscription object is required." }, 400);
      }

      const { error } = await supabase.from(table).upsert(
        {
          user_id: userId,
          endpoint,
          p256dh,
          auth,
          user_agent: (request.headers.get("User-Agent") ?? "").slice(0, 300) || null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "endpoint" },
      );
      if (error) throw error;
      return jsonResponse({ ok: true, subscribed: true }, 201);
    }

    let endpoint = new URL(request.url).searchParams.get("endpoint")?.trim() ?? "";
    if (!endpoint) {
      try {
        const body = (await request.json()) as { endpoint?: string };
        if (typeof body?.endpoint === "string") endpoint = body.endpoint.trim();
      } catch {
        // Ignore empty body.
      }
    }
    if (!endpoint) {
      return jsonResponse({ message: "Subscription endpoint is required." }, 400);
    }

    const { error } = await supabase
      .from(table)
      .delete()
      .eq("user_id", userId)
      .eq("endpoint", endpoint);
    if (error) throw error;
    return jsonResponse({ ok: true, subscribed: false }, 200);
  } catch (error) {
    console.error("Push Edge Function failed:", formatError(error));
    return jsonResponse({ message: "Could not update push notification settings." }, 500);
  }
});
