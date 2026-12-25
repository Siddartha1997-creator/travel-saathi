import { createClient } from "@supabase/supabase-js";
import {
  getFlightCacheTtlMs,
  isCacheEntryFresh,
  normalizeFlightNumber,
  parseAeroDataBoxFlights,
  validateFlightLookupQuery,
} from "../src/backend/flightLookup.js";

function createOptionalSupabaseClient() {
  const url = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export default async function handler(request, response) {
  if (request.method !== "GET") {
    response.setHeader("Allow", "GET");
    return response.status(405).json({ message: "Method not allowed." });
  }

  const flight = typeof request.query?.flight === "string" ? request.query.flight : "";
  const date = typeof request.query?.date === "string" ? request.query.date : "";
  const validationError = validateFlightLookupQuery(flight, date);
  if (validationError) {
    return response.status(400).json({ message: validationError });
  }

  const rapidApiKey = process.env.RAPIDAPI_KEY;
  const rapidApiHost = process.env.RAPIDAPI_HOST || "aerodatabox.p.rapidapi.com";
  if (!rapidApiKey) {
    return response.status(503).json({
      message: "Flight lookup is not configured yet. Set RAPIDAPI_KEY on the server.",
    });
  }

  const normalizedFlight = normalizeFlightNumber(flight);
  const cacheTable = process.env.SUPABASE_FLIGHT_CACHE_TABLE || "flight_lookup_cache";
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
        const cachedPayload = cached.payload;
        return response.status(200).json({
          ...cachedPayload,
          matches: Array.isArray(cachedPayload.matches) ? cachedPayload.matches : [cachedPayload],
          cached: true,
        });
      }
    } catch (error) {
      console.warn("Flight cache read skipped:", error.message);
    }
  }

  try {
    const url = `https://${rapidApiHost}/flights/number/${encodeURIComponent(normalizedFlight)}/${encodeURIComponent(date)}?dateLocalRole=Departure`;
    const apiResponse = await fetch(url, {
      headers: {
        "X-RapidAPI-Host": rapidApiHost,
        "X-RapidAPI-Key": rapidApiKey,
      },
    });

    if (apiResponse.status === 204 || apiResponse.status === 404) {
      return response.status(404).json({
        message: "No flight details found for that number and date. You can still enter the trip manually.",
      });
    }
    if (apiResponse.status === 429) {
      return response.status(429).json({
        message: "Flight lookup limit reached right now. Please enter the trip manually.",
      });
    }
    if (!apiResponse.ok) {
      console.error("AeroDataBox lookup failed:", apiResponse.status);
      return response.status(502).json({
        message: "Could not fetch flight details right now. Please enter the trip manually.",
      });
    }

    const raw = await apiResponse.json();
    const matches = parseAeroDataBoxFlights(raw, normalizedFlight, date);
    if (matches.length === 0) {
      return response.status(404).json({
        message: "No flight details found for that number and date. You can still enter the trip manually.",
      });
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
        console.warn("Flight cache write skipped:", error.message);
      }
    }

    return response.status(200).json({
      ...parsed,
      cached: false,
    });
  } catch (error) {
    console.error("Flight lookup request failed:", error.message);
    return response.status(500).json({
      message: "Could not complete flight lookup. Please enter the trip manually.",
    });
  }
}
