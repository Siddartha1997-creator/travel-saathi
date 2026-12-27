export function getCorsHeaders(): Record<string, string> {
  const configured = (Deno.env.get("ALLOWED_ORIGIN") || "*").trim().replace(/\/+$/, "");
  return {
    "Access-Control-Allow-Origin": configured || "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  };
}

export function jsonResponse(
  body: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...getCorsHeaders(),
      ...extraHeaders,
    },
  });
}

export function corsPreflightResponse(): Response {
  return new Response("ok", { headers: getCorsHeaders() });
}
