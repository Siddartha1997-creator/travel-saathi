export const travelerRelations = [
  "parent",
  "parents",
  "grandparent",
  "relative",
  "spouse",
  "sibling",
  "child",
  "friend",
  "other",
];

export const genderOptions = [
  "female",
  "male",
  "non_binary",
  "prefer_not_to_say",
];

export const preferredGenderOptions = ["any", "female", "male"];

export const supportedLanguages = [
  "English",
  "Hindi",
  "Marathi",
  "Gujarati",
  "Tamil",
  "Telugu",
  "Malayalam",
  "Kannada",
  "Bengali",
  "Punjabi",
  "Urdu",
  "Other",
];

export const assistanceTagOptions = [
  "Wheelchair",
  "First-time flyer",
  "Language help",
  "Layover & transit",
  "Immigration & forms",
  "Boarding & gate",
];

const textLimits = {
  name: 80,
  initials: 2,
  title: 140,
  flight: 30,
  from: 100,
  to: 100,
  time: 30,
  details: 1000,
};

export function validateAssistancePost(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return "A valid JSON post is required.";
  }
  if (value.kind !== "request" && value.kind !== "offer") {
    return "kind must be request or offer.";
  }
  if (value.requestFor !== undefined && value.requestFor !== null) {
    if (value.kind !== "request") {
      return "requestFor is only valid for request posts.";
    }
    if (value.requestFor !== "self" && value.requestFor !== "someone_else") {
      return "requestFor must be self or someone_else.";
    }
  }
  const hasTravelerRelation =
    value.travelerRelation !== undefined &&
    value.travelerRelation !== null &&
    value.travelerRelation !== "";
  if (hasTravelerRelation) {
    if (value.kind !== "request" || value.requestFor !== "someone_else") {
      return "travelerRelation is only valid when requesting help for someone else.";
    }
    if (!travelerRelations.includes(value.travelerRelation)) {
      return `travelerRelation must be one of: ${travelerRelations.join(", ")}.`;
    }
  }
  if (value.kind === "request" && value.requestFor === "someone_else" && !hasTravelerRelation) {
    return "travelerRelation is required when requesting help for someone else.";
  }
  const hasTravelerName =
    value.travelerName !== undefined &&
    value.travelerName !== null &&
    value.travelerName !== "";
  if (hasTravelerName) {
    if (value.kind !== "request" || value.requestFor !== "someone_else") {
      return "travelerName is only valid when requesting help for someone else.";
    }
    if (typeof value.travelerName !== "string" || value.travelerName.trim().length > 80) {
      return "travelerName must be a string of at most 80 characters.";
    }
  }
  for (const [field, maximum] of Object.entries(textLimits)) {
    if (
      typeof value[field] !== "string" ||
      value[field].trim().length === 0 ||
      value[field].trim().length > maximum
    ) {
      return `${field} must be a non-empty string of at most ${maximum} characters.`;
    }
  }
  const parsedDate =
    typeof value.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.date)
      ? new Date(`${value.date}T00:00:00Z`)
      : null;
  if (
    !parsedDate ||
    Number.isNaN(parsedDate.getTime()) ||
    parsedDate.toISOString().slice(0, 10) !== value.date
  ) {
    return "date must be a valid YYYY-MM-DD date.";
  }
  if (typeof value.amount !== "number" || !Number.isFinite(value.amount) || value.amount < 0 || value.amount > 1_000_000) {
    return "amount must be a number between 0 and 1000000.";
  }
  if (typeof value.currency !== "string" || !/^[A-Z]{3}$/.test(value.currency)) {
    return "currency must be a three-letter uppercase currency code.";
  }
  if (typeof value.negotiable !== "boolean") {
    return "negotiable must be a boolean.";
  }
  if (value.languages !== undefined && value.languages !== null) {
    if (
      !Array.isArray(value.languages) ||
      value.languages.length > supportedLanguages.length ||
      value.languages.some((item) => !supportedLanguages.includes(item))
    ) {
      return `languages must be a list chosen from: ${supportedLanguages.join(", ")}.`;
    }
  }
  if (value.assistanceTags !== undefined && value.assistanceTags !== null) {
    if (
      !Array.isArray(value.assistanceTags) ||
      value.assistanceTags.length > assistanceTagOptions.length ||
      value.assistanceTags.some((item) => !assistanceTagOptions.includes(item))
    ) {
      return `assistanceTags must be a list chosen from: ${assistanceTagOptions.join(", ")}.`;
    }
  }
  if (value.gender !== undefined && value.gender !== null && value.gender !== "") {
    if (!genderOptions.includes(value.gender)) {
      return `gender must be one of: ${genderOptions.join(", ")}.`;
    }
  }
  if (
    value.preferredGender !== undefined &&
    value.preferredGender !== null &&
    value.preferredGender !== ""
  ) {
    if (value.kind !== "request") {
      return "preferredGender is only valid for request posts.";
    }
    if (!preferredGenderOptions.includes(value.preferredGender)) {
      return `preferredGender must be one of: ${preferredGenderOptions.join(", ")}.`;
    }
  }
  return null;
}

export function normalizeFlightKey(flight) {
  return typeof flight === "string" ? flight.toUpperCase().replace(/[^A-Z0-9]/g, "") : "";
}

export function findOppositeKindConflict(existingPosts, candidate) {
  const targetFlight = normalizeFlightKey(candidate.flight);
  const targetDate = candidate.date;
  const oppositeKind = candidate.kind === "request" ? "offer" : "request";
  if (!targetFlight || !targetDate) return null;

  return (
    existingPosts.find(
      (post) =>
        post.kind === oppositeKind &&
        post.date === targetDate &&
        normalizeFlightKey(post.flight) === targetFlight,
    ) ?? null
  );
}

export function oppositeKindErrorMessage(candidate) {
  const flightLabel = String(candidate.flight || "").trim().toUpperCase();
  const dateLabel = String(candidate.date || "").trim();
  if (candidate.kind === "offer") {
    return `You already asked for help on ${flightLabel} (${dateLabel}). You can’t both ask for help and offer help on the same flight.`;
  }
  return `You already offered to help on ${flightLabel} (${dateLabel}). You can’t both offer help and ask for help on the same flight.`;
}

export function toClientPost(row, callerUserId = null) {
  const isOwner = Boolean(callerUserId && row.user_id && row.user_id === callerUserId);
  return {
    id: String(row.id),
    kind: row.kind,
    name: row.name,
    initials: row.initials,
    verified: row.verified,
    title: row.title,
    flight: row.flight,
    from: row.origin,
    to: row.destination,
    date: row.travel_date,
    time: row.departure_time,
    amount: Number(row.amount),
    currency: row.currency,
    negotiable: row.negotiable,
    details: row.details,
    ...(row.request_for ? { requestFor: row.request_for } : {}),
    ...(row.traveler_relation ? { travelerRelation: row.traveler_relation } : {}),
    ...(row.traveler_name ? { travelerName: row.traveler_name } : {}),
    ...(row.gender ? { gender: row.gender } : {}),
    ...(row.preferred_gender ? { preferredGender: row.preferred_gender } : {}),
    ...(Array.isArray(row.languages) && row.languages.length > 0 ? { languages: row.languages } : {}),
    ...(Array.isArray(row.assistance_tags) && row.assistance_tags.length > 0
      ? { assistanceTags: row.assistance_tags }
      : {}),
    ...(isOwner ? { isOwner: true } : {}),
    createdAt: row.created_at,
  };
}
