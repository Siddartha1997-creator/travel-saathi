import { createClient } from "npm:@supabase/supabase-js@2";
import { corsPreflightResponse, jsonResponse } from "../_shared/cors.ts";
import {
  getFlightCacheTtlMs,
  isCacheEntryFresh,
  normalizeFlightNumber,
  parseAeroDataBoxFlights,
  validateFlightLookupQuery,
} from "../_shared/flightLookup.ts";

function createOptionalSupabaseClient() {
  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return corsPreflightResponse();
  }

  if (request.method !== "GET") {
    return jsonResponse({ message: "Method not allowed." }, 405, { Allow: "GET, OPTIONS" });
  }

  const requestUrl = new URL(request.url);
  const flight = requestUrl.searchParams.get("flight") ?? "";
  const date = requestUrl.searchParams.get("date") ?? "";
  const validationError = validateFlightLookupQuery(flight, date);
  if (validationError) {
    return jsonResponse({ message: validationError }, 400);
  }

  const rapidApiKey = Deno.env.get("RAPIDAPI_KEY");
  const rapidApiHost = Deno.env.get("RAPIDAPI_HOST") || "aerodatabox.p.rapidapi.com";
  if (!rapidApiKey) {
    return jsonResponse(
      { message: "Flight lookup is not configured yet. Set RAPIDAPI_KEY as an Edge Function secret." },
      503,
    );
  }

  const normalizedFlight = normalizeFlightNumber(flight);
  const cacheTable = Deno.env.get("SUPABASE_FLIGHT_CACHE_TABLE") || "flight_lookup_cache";
  const supabase = createOptionalSupabaseClient();

  if (supabase) {
    try {
      const { data: cached, error: cacheError } = await supabase
        .from(cacheTable)
        .select("payload, expires_at")
        .eq("flight_number", normalizedFlight)
        .eq("travel_date", date)
        .maybeSingle();

      if (!cacheError && cached && isCacheEntryFresh(cached.expires_at)) {
        const cachedPayload = cached.payload as Record<string, unknown>;
        return jsonResponse(
          {
            ...cachedPayload,
            matches: Array.isArray(cachedPayload.matches) ? cachedPayload.matches : [cachedPayload],
            cached: true,
          },
          200,
        );
      }
    } catch (error) {
      console.warn("Flight cache read skipped:", error instanceof Error ? error.message : String(error));
    }
  }

  try {
    const apiUrl = `https://${rapidApiHost}/flights/number/${encodeURIComponent(normalizedFlight)}/${encodeURIComponent(date)}?dateLocalRole=Departure`;
    const apiResponse = await fetch(apiUrl, {
      headers: {
        "X-RapidAPI-Host": rapidApiHost,
        "X-RapidAPI-Key": rapidApiKey,
      },
    });

    if (apiResponse.status === 204 || apiResponse.status === 404) {
      return jsonResponse(
        {
          message: "No flight details found for that number and date. You can still enter the trip manually.",
        },
        404,
      );
    }
    if (apiResponse.status === 429) {
      return jsonResponse(
        { message: "Flight lookup limit reached right now. Please enter the trip manually." },
        429,
      );
    }
    if (!apiResponse.ok) {
      console.error("AeroDataBox lookup failed:", apiResponse.status);
      return jsonResponse(
        { message: "Could not fetch flight details right now. Please enter the trip manually." },
        502,
      );
    }

    const raw = await apiResponse.json();
    const matches = parseAeroDataBoxFlights(raw, normalizedFlight, date);
    if (matches.length === 0) {
      return jsonResponse(
        {
          message: "No flight details found for that number and date. You can still enter the trip manually.",
        },
        404,
      );
    }

    const parsed = { ...matches[0], matches };

    if (supabase) {
      const now = new Date();
      const expiresAt = new Date(now.getTime() + getFlightCacheTtlMs(date, now.getTime()));
      try {
        await supabase.from(cacheTable).upsert(
          {
            flight_number: normalizedFlight,
            travel_date: date,
            payload: parsed,
            fetched_at: now.toISOString(),
            expires_at: expiresAt.toISOString(),
          },
          { onConflict: "flight_number,travel_date" },
        );
      } catch (error) {
        console.warn("Flight cache write skipped:", error instanceof Error ? error.message : String(error));
      }
    }

    return jsonResponse({ ...parsed, cached: false }, 200);
  } catch (error) {
    console.error("Flight lookup Edge Function failed:", error instanceof Error ? error.message : String(error));
    return jsonResponse(
      { message: "Could not complete flight lookup. Please enter the trip manually." },
      500,
    );
  }
});
