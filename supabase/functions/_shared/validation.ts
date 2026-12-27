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
] as const;

export const genderOptions = [
  "female",
  "male",
  "non_binary",
  "prefer_not_to_say",
] as const;

export const preferredGenderOptions = ["any", "female", "male"] as const;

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
] as const;

export const assistanceTagOptions = [
  "Wheelchair",
  "First-time flyer",
  "Language help",
  "Layover & transit",
  "Immigration & forms",
  "Boarding & gate",
] as const;

const textLimits: Record<string, number> = {
  name: 80,
  initials: 2,
  title: 140,
  flight: 30,
  from: 100,
  to: 100,
  time: 30,
  details: 1000,
};

export interface AssistancePostInput {
  kind: "request" | "offer";
  name: string;
  initials: string;
  title: string;
  flight: string;
  from: string;
  to: string;
  date: string;
  time: string;
  amount: number;
  currency: string;
  negotiable: boolean;
  details: string;
  requestFor?: "self" | "someone_else" | null;
  travelerRelation?: string | null;
  travelerName?: string | null;
  gender?: string | null;
  preferredGender?: string | null;
  languages?: string[] | null;
  assistanceTags?: string[] | null;
}

export function validateAssistancePost(value: unknown): string | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return "A valid JSON post is required.";
  }
  const post = value as Record<string, unknown>;

  if (post.kind !== "request" && post.kind !== "offer") {
    return "kind must be request or offer.";
  }
  if (post.requestFor !== undefined && post.requestFor !== null) {
    if (post.kind !== "request") {
      return "requestFor is only valid for request posts.";
    }
    if (post.requestFor !== "self" && post.requestFor !== "someone_else") {
      return "requestFor must be self or someone_else.";
    }
  }
  const hasTravelerRelation =
    post.travelerRelation !== undefined &&
    post.travelerRelation !== null &&
    post.travelerRelation !== "";
  if (hasTravelerRelation) {
    if (post.kind !== "request" || post.requestFor !== "someone_else") {
      return "travelerRelation is only valid when requesting help for someone else.";
    }
    if (!travelerRelations.includes(post.travelerRelation as (typeof travelerRelations)[number])) {
      return `travelerRelation must be one of: ${travelerRelations.join(", ")}.`;
    }
  }
  if (post.kind === "request" && post.requestFor === "someone_else" && !hasTravelerRelation) {
    return "travelerRelation is required when requesting help for someone else.";
  }
  const hasTravelerName =
    post.travelerName !== undefined &&
    post.travelerName !== null &&
    post.travelerName !== "";
  if (hasTravelerName) {
    if (post.kind !== "request" || post.requestFor !== "someone_else") {
      return "travelerName is only valid when requesting help for someone else.";
    }
    if (typeof post.travelerName !== "string" || post.travelerName.trim().length > 80) {
      return "travelerName must be a string of at most 80 characters.";
    }
  }
  for (const [field, maximum] of Object.entries(textLimits)) {
    const fieldValue = post[field];
    if (
      typeof fieldValue !== "string" ||
      fieldValue.trim().length === 0 ||
      fieldValue.trim().length > maximum
    ) {
      return `${field} must be a non-empty string of at most ${maximum} characters.`;
    }
  }
  const dateValue = post.date;
  const parsedDate =
    typeof dateValue === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dateValue)
      ? new Date(`${dateValue}T00:00:00Z`)
      : null;
  if (
    !parsedDate ||
    Number.isNaN(parsedDate.getTime()) ||
    parsedDate.toISOString().slice(0, 10) !== dateValue
  ) {
    return "date must be a valid YYYY-MM-DD date.";
  }
  if (
    typeof post.amount !== "number" ||
    !Number.isFinite(post.amount) ||
    post.amount < 0 ||
    post.amount > 1_000_000
  ) {
    return "amount must be a number between 0 and 1000000.";
  }
  if (typeof post.currency !== "string" || !/^[A-Z]{3}$/.test(post.currency)) {
    return "currency must be a three-letter uppercase currency code.";
  }
  if (typeof post.negotiable !== "boolean") {
    return "negotiable must be a boolean.";
  }
  if (post.languages !== undefined && post.languages !== null) {
    if (
      !Array.isArray(post.languages) ||
      post.languages.length > supportedLanguages.length ||
      post.languages.some(
        (item) => !supportedLanguages.includes(item as (typeof supportedLanguages)[number]),
      )
    ) {
      return `languages must be a list chosen from: ${supportedLanguages.join(", ")}.`;
    }
  }
  if (post.assistanceTags !== undefined && post.assistanceTags !== null) {
    if (
      !Array.isArray(post.assistanceTags) ||
      post.assistanceTags.length > assistanceTagOptions.length ||
      post.assistanceTags.some(
        (item) => !assistanceTagOptions.includes(item as (typeof assistanceTagOptions)[number]),
      )
    ) {
      return `assistanceTags must be a list chosen from: ${assistanceTagOptions.join(", ")}.`;
    }
  }
  if (post.gender !== undefined && post.gender !== null && post.gender !== "") {
    if (!genderOptions.includes(post.gender as (typeof genderOptions)[number])) {
      return `gender must be one of: ${genderOptions.join(", ")}.`;
    }
  }
  if (
    post.preferredGender !== undefined &&
    post.preferredGender !== null &&
    post.preferredGender !== ""
  ) {
    if (post.kind !== "request") {
      return "preferredGender is only valid for request posts.";
    }
    if (
      !preferredGenderOptions.includes(
        post.preferredGender as (typeof preferredGenderOptions)[number],
      )
    ) {
      return `preferredGender must be one of: ${preferredGenderOptions.join(", ")}.`;
    }
  }
  return null;
}

export function normalizeFlightKey(flight: string): string {
  return flight.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function oppositeKindErrorMessage(kind: "request" | "offer", flight: string, date: string): string {
  const flightLabel = flight.trim().toUpperCase();
  const dateLabel = date.trim();
  if (kind === "offer") {
    return `You already asked for help on ${flightLabel} (${dateLabel}). You can’t both ask for help and offer help on the same flight.`;
  }
  return `You already offered to help on ${flightLabel} (${dateLabel}). You can’t both offer help and ask for help on the same flight.`;
}

export function toClientPost(row: Record<string, unknown>, callerUserId: string | null = null) {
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
