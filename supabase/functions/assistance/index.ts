import { createClient } from "npm:@supabase/supabase-js@2";
import { corsPreflightResponse, jsonResponse } from "../_shared/cors.ts";
import {
  type AssistancePostInput,
  normalizeFlightKey,
  oppositeKindErrorMessage,
  toClientPost,
  validateAssistancePost,
} from "../_shared/validation.ts";

function extractBearerToken(authHeader: string | null): string {
  if (!authHeader) return "";
  return authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
}

function createSupabaseClient() {
  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) {
    throw new Error("The Edge Function is missing its Supabase configuration.");
  }
  return createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return corsPreflightResponse();
  }

  if (request.method !== "GET" && request.method !== "POST") {
    return jsonResponse({ message: "Method not allowed." }, 405, { Allow: "GET, POST, OPTIONS" });
  }

  let supabase;
  try {
    supabase = createSupabaseClient();
  } catch (error) {
    const message = error instanceof Error ? error.message : "Supabase configuration error.";
    console.error("Supabase Edge Function configuration error:", message);
    return jsonResponse({ message }, 503);
  }

  const table = Deno.env.get("SUPABASE_ASSISTANCE_TABLE") || "assistance_posts";
  const token = extractBearerToken(request.headers.get("Authorization"));
  let callerUserId: string | null = null;
  if (token) {
    try {
      const { data: userData } = await supabase.auth.getUser(token);
      callerUserId = userData?.user?.id ?? null;
    } catch {
      callerUserId = null;
    }
  }

  try {
    if (request.method === "GET") {
      const { data, error } = await supabase
        .from(table)
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return jsonResponse(
        (data ?? []).map((row) => toClientPost(row as Record<string, unknown>, callerUserId)),
        200,
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ message: "A valid JSON post is required." }, 400);
    }

    const validationError = validateAssistancePost(body);
    if (validationError) {
      return jsonResponse({ message: validationError }, 400);
    }

    const post = body as AssistancePostInput;
    const isForSomeoneElse =
      post.kind === "request" && post.requestFor === "someone_else";
    const trimmedTravelerName =
      isForSomeoneElse && typeof post.travelerName === "string"
        ? post.travelerName.trim()
        : "";

    if (callerUserId) {
      const oppositeKind = post.kind === "request" ? "offer" : "request";
      const targetFlightKey = normalizeFlightKey(post.flight);
      const { data: existingPosts, error: conflictError } = await supabase
        .from(table)
        .select("flight, kind, travel_date")
        .eq("user_id", callerUserId)
        .eq("travel_date", post.date)
        .eq("kind", oppositeKind);
      if (conflictError) throw conflictError;
      const hasConflict = (existingPosts ?? []).some(
        (row) => normalizeFlightKey(String((row as { flight?: unknown }).flight ?? "")) === targetFlightKey,
      );
      if (hasConflict) {
        return jsonResponse(
          { message: oppositeKindErrorMessage(post.kind, post.flight, post.date) },
          409,
        );
      }
    }

    const { data, error } = await supabase
      .from(table)
      .insert({
        user_id: callerUserId,
        kind: post.kind,
        name: post.name.trim(),
        initials: post.initials.trim(),
        verified: false,
        title: post.title.trim(),
        flight: post.flight.trim(),
        origin: post.from.trim(),
        destination: post.to.trim(),
        travel_date: post.date,
        departure_time: post.time.trim(),
        amount: post.amount,
        currency: post.currency,
        negotiable: post.negotiable,
        details: post.details.trim(),
        request_for: post.kind === "request" ? (post.requestFor ?? "self") : null,
        traveler_relation: isForSomeoneElse ? post.travelerRelation : null,
        traveler_name: trimmedTravelerName || null,
        gender: post.gender || null,
        preferred_gender: post.kind === "request" ? (post.preferredGender || null) : null,
        languages: Array.isArray(post.languages) ? [...new Set(post.languages)] : [],
        assistance_tags: Array.isArray(post.assistanceTags) ? [...new Set(post.assistanceTags)] : [],
      })
      .select("*")
      .single();

    if (error) throw error;
    return jsonResponse(toClientPost(data as Record<string, unknown>, callerUserId), 201);
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : error && typeof error === "object" && "message" in error
          ? String((error as { message: unknown }).message)
          : JSON.stringify(error);
    console.error("Assistance Edge Function failed:", message);
    return jsonResponse({ message: "Could not complete the assistance request." }, 500);
  }
});
