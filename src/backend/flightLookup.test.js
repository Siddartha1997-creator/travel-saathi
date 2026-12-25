import assert from "node:assert/strict";
import test from "node:test";
import {
  extractLocalTime,
  getFlightCacheTtlMs,
  isCacheEntryFresh,
  normalizeFlightNumber,
  parseAeroDataBoxFlight,
  parseAeroDataBoxFlights,
  validateFlightLookupQuery,
} from "./flightLookup.js";

test("normalizes and validates flight lookup queries", () => {
  assert.equal(normalizeFlightNumber(" ai 101 "), "AI101");
  assert.equal(normalizeFlightNumber("6e-204"), "6E204");
  assert.equal(validateFlightLookupQuery("AI 101", "2027-01-18"), null);
  assert.equal(validateFlightLookupQuery("6E 204", "2026-12-24"), null);
  assert.match(validateFlightLookupQuery("invalid!", "2027-01-18"), /flight number/);
  assert.match(validateFlightLookupQuery("AI 101", "2027-02-31"), /travel date/);
});

test("extracts local time from space- and T-separated timestamps", () => {
  assert.equal(extractLocalTime("2026-12-24 02:36+05:30"), "02:36");
  assert.equal(extractLocalTime("2026-06-06T10:15:00+02:00"), "10:15");
  assert.equal(extractLocalTime(""), "");
});

test("parses AeroDataBox response preferring the operating non-cargo flight", () => {
  const sample = [
    {
      number: "UA 7101",
      codeshareStatus: "IsCodeshared",
      isCargo: false,
      departure: { airport: { iata: "DEL", municipalityName: "New Delhi" } },
      arrival: { airport: { iata: "JFK", municipalityName: "New York" } },
    },
    {
      number: "AI 101",
      status: "Departed",
      codeshareStatus: "IsOperator",
      isCargo: false,
      airline: { name: "Air India", iata: "AI" },
      aircraft: { model: "Airbus A350-900" },
      departure: {
        airport: { iata: "DEL", municipalityName: "New Delhi", name: "New Delhi Indira Gandhi" },
        scheduledTime: { local: "2026-12-24 02:36+05:30" },
        terminal: "3",
        gate: "26",
      },
      arrival: {
        airport: { iata: "JFK", municipalityName: "New York", name: "New York John F Kennedy" },
        scheduledTime: { local: "2026-12-24 09:30-05:00" },
        terminal: "4",
      },
    },
  ];

  const parsed = parseAeroDataBoxFlight(sample, "AI101", "2026-12-24");
  assert.equal(parsed.flight, "AI 101");
  assert.equal(parsed.airline, "Air India");
  assert.equal(parsed.from, "New Delhi (DEL)");
  assert.equal(parsed.to, "New York (JFK)");
  assert.equal(parsed.departureTime, "02:36");
  assert.equal(parsed.arrivalTime, "09:30");
  assert.equal(parsed.departureTerminal, "3");
  assert.equal(parsed.departureGate, "26");
  assert.equal(parsed.arrivalTerminal, "4");
  assert.equal(parsed.aircraft, "Airbus A350-900");
  assert.equal(parsed.status, "Departed");
});

test("computes cache TTL and freshness correctly", () => {
  const now = new Date("2026-12-24T12:00:00Z").getTime();
  assert.equal(getFlightCacheTtlMs("2026-12-24", now), 3 * 60 * 60 * 1000);
  assert.equal(getFlightCacheTtlMs("2027-01-18", now), 7 * 24 * 60 * 60 * 1000);
  assert.equal(getFlightCacheTtlMs("2026-12-01", now), 30 * 24 * 60 * 60 * 1000);
  assert.equal(isCacheEntryFresh("2026-12-24T13:00:00Z", now), true);
  assert.equal(isCacheEntryFresh("2026-12-24T11:00:00Z", now), false);
});

test("returns deduplicated multiple flight legs sorted with operator first", () => {
  const sample = [
    {
      number: "AI 101",
      codeshareStatus: "IsCodeshared",
      isCargo: false,
      departure: { airport: { iata: "DEL", municipalityName: "New Delhi" }, scheduledTime: { local: "2026-12-24 02:36+05:30" } },
      arrival: { airport: { iata: "JFK", municipalityName: "New York" } },
    },
    {
      number: "AI 101",
      codeshareStatus: "IsOperator",
      isCargo: false,
      departure: { airport: { iata: "DEL", municipalityName: "New Delhi" }, scheduledTime: { local: "2026-12-24 02:36+05:30" } },
      arrival: { airport: { iata: "JFK", municipalityName: "New York" } },
    },
    {
      number: "AI 101",
      codeshareStatus: "IsOperator",
      isCargo: false,
      departure: { airport: { iata: "BOM", municipalityName: "Mumbai" }, scheduledTime: { local: "2026-12-24 05:10+05:30" } },
      arrival: { airport: { iata: "DEL", municipalityName: "New Delhi" } },
    },
  ];
  const matches = parseAeroDataBoxFlights(sample, "AI101", "2026-12-24");
  assert.equal(matches.length, 2);
  assert.equal(matches[0].fromCode, "DEL");
  assert.equal(matches[1].fromCode, "BOM");
});
