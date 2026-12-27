import { createClient } from "@supabase/supabase-js";
import { toClientPost, validateAssistancePost } from "../src/backend/validation.js";

function createSupabaseClient() {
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
  if (request.method !== "GET" && request.method !== "POST") {
    response.setHeader("Allow", "GET, POST");
    return response.status(405).json({ message: "Method not allowed." });
  }

  let supabase;
  try {
    supabase = createSupabaseClient();
  } catch (error) {
    console.error("Supabase API configuration error:", error.message);
    return response.status(error.statusCode ?? 500).json({ message: error.message });
  }

  const table = process.env.SUPABASE_ASSISTANCE_TABLE || "assistance_posts";

  try {
    if (request.method === "GET") {
      const { data, error } = await supabase
        .from(table)
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return response.status(200).json(data.map(toClientPost));
    }

    const validationError = validateAssistancePost(request.body);
    if (validationError) {
      return response.status(400).json({ message: validationError });
    }

    const post = request.body;
    const isForSomeoneElse =
      post.kind === "request" && post.requestFor === "someone_else";
    const trimmedTravelerName =
      isForSomeoneElse && typeof post.travelerName === "string"
        ? post.travelerName.trim()
        : "";
    const { data, error } = await supabase
      .from(table)
      .insert({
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
    return response.status(201).json(toClientPost(data));
  } catch (error) {
    console.error("Assistance API request failed:", error.message);
    return response.status(500).json({ message: "Could not complete the assistance request." });
  }
}
