import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import {
  normalizeFlightNumber,
  parseAeroDataBoxFlights,
  validateFlightLookupQuery,
} from "./src/backend/flightLookup.js";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");

  return {
    plugins: [
      react(),
      {
        name: "dev-flight-lookup-api",
        apply: "serve",
        configureServer(server) {
          server.middlewares.use("/api/flight-lookup", async (req, res) => {
            if (req.method !== "GET") {
              res.statusCode = 405;
              res.setHeader("Content-Type", "application/json");
              res.end(JSON.stringify({ message: "Method not allowed." }));
              return;
            }
            const url = new URL(req.url ?? "", "http://localhost");
            const flight = url.searchParams.get("flight") ?? "";
            const date = url.searchParams.get("date") ?? "";
            const error = validateFlightLookupQuery(flight, date);
            res.setHeader("Content-Type", "application/json");
            if (error) {
              res.statusCode = 400;
              res.end(JSON.stringify({ message: error }));
              return;
            }
            const apiKey = env.RAPIDAPI_KEY;
            const apiHost = env.RAPIDAPI_HOST || "aerodatabox.p.rapidapi.com";
            if (!apiKey) {
              res.statusCode = 503;
              res.end(
                JSON.stringify({
                  message: "Set RAPIDAPI_KEY in .env.local to enable flight lookup.",
                }),
              );
              return;
            }
            const normalized = normalizeFlightNumber(flight);
            try {
              const apiRes = await fetch(
                `https://${apiHost}/flights/number/${encodeURIComponent(normalized)}/${encodeURIComponent(date)}?dateLocalRole=Departure`,
                {
                  headers: {
                    "X-RapidAPI-Host": apiHost,
                    "X-RapidAPI-Key": apiKey,
                  },
                },
              );
              if (apiRes.status === 204 || apiRes.status === 404) {
                res.statusCode = 404;
                res.end(
                  JSON.stringify({
                    message:
                      "No flight details found for that number and date. You can still enter the trip manually.",
                  }),
                );
                return;
              }
              if (apiRes.status === 429) {
                res.statusCode = 429;
                res.end(
                  JSON.stringify({
                    message: "Flight lookup limit reached right now. Please enter the trip manually.",
                  }),
                );
                return;
              }
              if (!apiRes.ok) {
                res.statusCode = 502;
                res.end(
                  JSON.stringify({
                    message: "Could not fetch flight details right now. Please enter the trip manually.",
                  }),
                );
                return;
              }
              const raw = await apiRes.json();
              const matches = parseAeroDataBoxFlights(raw, normalized, date);
              if (matches.length === 0) {
                res.statusCode = 404;
                res.end(
                  JSON.stringify({
                    message:
                      "No flight details found for that number and date. You can still enter the trip manually.",
                  }),
                );
                return;
              }
              res.statusCode = 200;
              res.end(JSON.stringify({ ...matches[0], matches, cached: false }));
            } catch {
              res.statusCode = 500;
              res.end(
                JSON.stringify({
                  message: "Could not complete flight lookup. Please enter the trip manually.",
                }),
              );
            }
          });
        },
      },
    ],
  };
});
