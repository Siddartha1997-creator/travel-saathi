export function normalizeFlightNumber(value) {
  if (typeof value !== "string") return "";
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function validateFlightLookupQuery(flight, date) {
  const normalized = normalizeFlightNumber(flight);
  if (!/^[A-Z0-9]{2,3}\d{1,4}[A-Z]?$/.test(normalized)) {
    return "Please enter a valid flight number (for example, AI 101 or 6E 204).";
  }
  const parsedDate =
    typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)
      ? new Date(`${date}T00:00:00Z`)
      : null;
  if (
    !parsedDate ||
    Number.isNaN(parsedDate.getTime()) ||
    parsedDate.toISOString().slice(0, 10) !== date
  ) {
    return "Please choose a valid travel date (YYYY-MM-DD).";
  }
  return null;
}

export function extractLocalTime(value) {
  if (typeof value !== "string") return "";
  const match = value.match(/[T ](\d{2}:\d{2})/);
  return match?.[1] ?? "";
}

function formatAirportLabel(airport) {
  if (!airport || typeof airport !== "object") return "";
  const city = airport.municipalityName || airport.shortName || airport.name || "";
  const code = airport.iata || "";
  if (city && code) return `${city} (${code})`;
  return city || code || "";
}

function mapAeroDataBoxFlight(selected, requestedFlight, requestedDate) {
  const departure = selected.departure ?? {};
  const arrival = selected.arrival ?? {};
  const departureLocal = departure.revisedTime?.local ?? departure.scheduledTime?.local ?? "";
  const arrivalLocal = arrival.revisedTime?.local ?? arrival.scheduledTime?.local ?? "";

  return {
    flight: selected.number || normalizeFlightNumber(requestedFlight),
    airline: selected.airline?.name ?? "",
    airlineCode: selected.airline?.iata ?? "",
    status: selected.status ?? "",
    from: formatAirportLabel(departure.airport),
    to: formatAirportLabel(arrival.airport),
    fromCode: departure.airport?.iata ?? "",
    toCode: arrival.airport?.iata ?? "",
    date: requestedDate,
    departureTime: extractLocalTime(departureLocal),
    arrivalTime: extractLocalTime(arrivalLocal),
    departureTerminal: departure.terminal ?? "",
    departureGate: departure.gate ?? "",
    arrivalTerminal: arrival.terminal ?? "",
    arrivalGate: arrival.gate ?? "",
    aircraft: selected.aircraft?.model ?? "",
  };
}

export function parseAeroDataBoxFlights(payload, requestedFlight, requestedDate) {
  const flights = Array.isArray(payload) ? payload : payload ? [payload] : [];
  if (flights.length === 0) return [];

  const ranked = [...flights].sort((a, b) => {
    const score = (item) =>
      (item?.isCargo ? 4 : 0) + (item?.codeshareStatus === "IsOperator" ? 0 : 2);
    return score(a) - score(b);
  });

  const seen = new Set();
  const results = [];
  for (const item of ranked) {
    if (!item || typeof item !== "object") continue;
    const mapped = mapAeroDataBoxFlight(item, requestedFlight, requestedDate);
    const key = [mapped.flight, mapped.fromCode, mapped.toCode, mapped.departureTime].join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    results.push(mapped);
  }
  return results;
}

export function parseAeroDataBoxFlight(payload, requestedFlight, requestedDate) {
  const matches = parseAeroDataBoxFlights(payload, requestedFlight, requestedDate);
  return matches[0] ?? null;
}

export function getFlightCacheTtlMs(travelDate, nowMs = Date.now()) {
  const targetMs = new Date(`${travelDate}T12:00:00Z`).getTime();
  const diffHours = (targetMs - nowMs) / (1000 * 60 * 60);
  if (diffHours <= 48 && diffHours >= -24) {
    // Near-term or active flight: refresh every 3 hours for gate/delay updates.
    return 3 * 60 * 60 * 1000;
  }
  if (diffHours > 48) {
    // Future schedule: cache for 7 days to preserve free API quota.
    return 7 * 24 * 60 * 60 * 1000;
  }
  // Historical flight: cache for 30 days.
  return 30 * 24 * 60 * 60 * 1000;
}

export function isCacheEntryFresh(expiresAt, nowMs = Date.now()) {
  if (!expiresAt) return false;
  const expiryMs = new Date(expiresAt).getTime();
  return Number.isFinite(expiryMs) && expiryMs > nowMs;
}
