export interface ParsedFlight {
  flight: string;
  airline: string;
  airlineCode: string;
  status: string;
  from: string;
  to: string;
  fromCode: string;
  toCode: string;
  date: string;
  departureTime: string;
  arrivalTime: string;
  departureTerminal: string;
  departureGate: string;
  arrivalTerminal: string;
  arrivalGate: string;
  aircraft: string;
}

interface AeroAirport {
  iata?: string;
  name?: string;
  shortName?: string;
  municipalityName?: string;
}

interface AeroFlightItem {
  number?: string;
  status?: string;
  codeshareStatus?: string;
  isCargo?: boolean;
  airline?: { name?: string; iata?: string };
  aircraft?: { model?: string };
  departure?: {
    airport?: AeroAirport;
    scheduledTime?: { local?: string };
    revisedTime?: { local?: string };
    terminal?: string;
    gate?: string;
  };
  arrival?: {
    airport?: AeroAirport;
    scheduledTime?: { local?: string };
    revisedTime?: { local?: string };
    terminal?: string;
    gate?: string;
  };
}

export function normalizeFlightNumber(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function validateFlightLookupQuery(flight: string, date: string): string | null {
  const normalized = normalizeFlightNumber(flight);
  if (!/^[A-Z0-9]{2,3}\d{1,4}[A-Z]?$/.test(normalized)) {
    return "Please enter a valid flight number (for example, AI 101 or 6E 204).";
  }
  const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(date)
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

function extractLocalTime(value: string): string {
  const match = value.match(/[T ](\d{2}:\d{2})/);
  return match?.[1] ?? "";
}

function formatAirportLabel(airport?: AeroAirport): string {
  if (!airport) return "";
  const city = airport.municipalityName || airport.shortName || airport.name || "";
  const code = airport.iata || "";
  if (city && code) return `${city} (${code})`;
  return city || code || "";
}

function mapFlight(
  selected: AeroFlightItem,
  requestedFlight: string,
  requestedDate: string,
): ParsedFlight {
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

export function parseAeroDataBoxFlights(
  payload: unknown,
  requestedFlight: string,
  requestedDate: string,
): ParsedFlight[] {
  const flights = (Array.isArray(payload) ? payload : payload ? [payload] : []) as AeroFlightItem[];
  if (flights.length === 0) return [];

  const ranked = [...flights].sort((a, b) => {
    const score = (item: AeroFlightItem) =>
      (item?.isCargo ? 4 : 0) + (item?.codeshareStatus === "IsOperator" ? 0 : 2);
    return score(a) - score(b);
  });

  const seen = new Set<string>();
  const results: ParsedFlight[] = [];
  for (const item of ranked) {
    if (!item || typeof item !== "object") continue;
    const mapped = mapFlight(item, requestedFlight, requestedDate);
    const key = [mapped.flight, mapped.fromCode, mapped.toCode, mapped.departureTime].join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    results.push(mapped);
  }
  return results;
}

export function getFlightCacheTtlMs(travelDate: string, nowMs = Date.now()): number {
  const targetMs = new Date(`${travelDate}T12:00:00Z`).getTime();
  const diffHours = (targetMs - nowMs) / (1000 * 60 * 60);
  if (diffHours <= 48 && diffHours >= -24) {
    return 3 * 60 * 60 * 1000;
  }
  if (diffHours > 48) {
    return 7 * 24 * 60 * 60 * 1000;
  }
  return 30 * 24 * 60 * 60 * 1000;
}

export function isCacheEntryFresh(expiresAt: string | null | undefined, nowMs = Date.now()): boolean {
  if (!expiresAt) return false;
  const expiryMs = new Date(expiresAt).getTime();
  return Number.isFinite(expiryMs) && expiryMs > nowMs;
}
