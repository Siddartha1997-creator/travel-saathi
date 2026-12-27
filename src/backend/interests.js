const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidPostId(value) {
  return typeof value === "string" && UUID_REGEX.test(value.trim());
}

export function extractBearerToken(authHeader) {
  if (typeof authHeader !== "string") return "";
  return authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
}
