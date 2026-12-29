import airportsRaw from "./airports.json";
import airlinesRaw from "./airlines.json";
import airlineIcaoRaw from "./airlineIcao.json";

interface CompactAirport {
  i: string; // IATA code
  c: string; // city
  n: string; // airport name
  k: string; // country code
}

export interface AirportOption {
  iata: string;
  city: string;
  name: string;
  country: string;
  label: string;
}

const airports: AirportOption[] = (airportsRaw as CompactAirport[]).map((entry) => ({
  iata: entry.i,
  city: entry.c,
  name: entry.n,
  country: entry.k,
  label: `${entry.c} (${entry.i})`,
}));

const airlines = airlinesRaw as Record<string, string>;
const airlineIcao = airlineIcaoRaw as Record<string, string>;

export function searchAirports(query: string, limit = 7): AirportOption[] {
  const normalized = query.trim().toLowerCase();
  if (normalized.length < 2) return [];

  const exactCode: AirportOption[] = [];
  const startsWithCodeOrCity: AirportOption[] = [];
  const includesMatch: AirportOption[] = [];

  for (const airport of airports) {
    const code = airport.iata.toLowerCase();
    const city = airport.city.toLowerCase();
    const name = airport.name.toLowerCase();
    if (code === normalized) {
      exactCode.push(airport);
    } else if (code.startsWith(normalized) || city.startsWith(normalized)) {
      startsWithCodeOrCity.push(airport);
    } else if (city.includes(normalized) || name.includes(normalized) || airport.label.toLowerCase().includes(normalized)) {
      includesMatch.push(airport);
    }
    if (
      exactCode.length + startsWithCodeOrCity.length >= limit &&
      normalized.length <= 3
    ) {
      continue;
    }
  }

  return [...exactCode, ...startsWithCodeOrCity, ...includesMatch].slice(0, limit);
}

export function getAirlineName(flightNumber: string): string {
  const match = flightNumber.trim().toUpperCase().match(/^([A-Z0-9]{2})\s*\d/);
  if (!match) return "";
  const raw = airlines[match[1]] ?? "";
  return raw.replace(/\s+(Limited|Airlines|Inc\.?)$/i, (suffix) =>
    suffix.toLowerCase().includes("airlines") ? suffix : "",
  ).trim();
}

export function buildFlightTrackerUrl(flightNumber: string): string {
  const cleaned = flightNumber.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const iataMatch = cleaned.match(/^([A-Z0-9]{2})(\d{1,4}[A-Z]?)$/);
  if (iataMatch) {
    const [, iata, number] = iataMatch;
    const icao = airlineIcao[iata];
    if (icao) {
      return `https://www.flightaware.com/live/flight/${encodeURIComponent(`${icao}${number}`)}`;
    }
    return `https://www.flightaware.com/live/flight/${encodeURIComponent(cleaned)}`;
  }
  if (/^[A-Z]{3}\d{1,4}[A-Z]?$/.test(cleaned)) {
    return `https://www.flightaware.com/live/flight/${encodeURIComponent(cleaned)}`;
  }
  return `https://www.google.com/search?q=${encodeURIComponent(`${flightNumber} flight status`)}`;
}
