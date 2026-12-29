import assert from "node:assert/strict";
import test from "node:test";
import {
  findOppositeKindConflict,
  normalizeFlightKey,
  oppositeKindErrorMessage,
  toClientPost,
  validateAssistancePost,
} from "./validation.js";

const validPost = {
  kind: "request",
  name: "Test Traveller",
  initials: "TT",
  title: "Looking for a travel saathi",
  flight: "AI 101",
  from: "Delhi (DEL)",
  to: "New York (JFK)",
  date: "2027-01-18",
  time: "02:15",
  amount: 40,
  currency: "USD",
  negotiable: true,
  details: "Help with boarding and finding the gate.",
};

test("validates assistance posts", () => {
  assert.equal(validateAssistancePost(validPost), null);
});

test("rejects negative amount and malformed date", () => {
  assert.match(validateAssistancePost({ ...validPost, amount: -1 }), /amount/);
  assert.match(validateAssistancePost({ ...validPost, date: "not-a-date" }), /date/);
  assert.match(validateAssistancePost({ ...validPost, date: "2027-02-31" }), /date/);
});

test("validates requests made for someone else", () => {
  assert.equal(
    validateAssistancePost({
      ...validPost,
      requestFor: "someone_else",
      travelerRelation: "parent",
      travelerName: "Sunita M.",
    }),
    null,
  );
  assert.equal(
    validateAssistancePost({
      ...validPost,
      requestFor: "someone_else",
      travelerRelation: "relative",
    }),
    null,
  );
  assert.equal(
    validateAssistancePost({
      ...validPost,
      requestFor: "self",
    }),
    null,
  );
});

test("rejects invalid request-for combinations", () => {
  assert.match(
    validateAssistancePost({
      ...validPost,
      kind: "offer",
      requestFor: "someone_else",
      travelerRelation: "parent",
    }),
    /requestFor/,
  );
  assert.match(
    validateAssistancePost({
      ...validPost,
      requestFor: "someone_else",
    }),
    /travelerRelation/,
  );
  assert.match(
    validateAssistancePost({
      ...validPost,
      requestFor: "someone_else",
      travelerRelation: "coworker",
    }),
    /travelerRelation/,
  );
  assert.match(
    validateAssistancePost({
      ...validPost,
      requestFor: "self",
      travelerRelation: "parent",
    }),
    /travelerRelation/,
  );
  assert.match(
    validateAssistancePost({
      ...validPost,
      requestFor: "someone_else",
      travelerRelation: "parent",
      travelerName: "x".repeat(81),
    }),
    /travelerName/,
  );
});

test("maps database column names into the frontend post shape", () => {
  const post = toClientPost({
    ...validPost,
    id: "post-id",
    origin: validPost.from,
    destination: validPost.to,
    travel_date: validPost.date,
    departure_time: validPost.time,
    verified: false,
    request_for: "someone_else",
    traveler_relation: "parents",
    traveler_name: "Meera & Raj",
    created_at: "2026-12-23T12:00:00Z",
  });
  assert.equal(post.id, "post-id");
  assert.equal(post.from, "Delhi (DEL)");
  assert.equal(post.to, "New York (JFK)");
  assert.equal(post.date, "2027-01-18");
  assert.equal(post.requestFor, "someone_else");
  assert.equal(post.travelerRelation, "parents");
  assert.equal(post.travelerName, "Meera & Raj");
});

test("validates and maps languages and assistance tags", () => {
  assert.equal(
    validateAssistancePost({
      ...validPost,
      languages: ["English", "Hindi", "Marathi"],
      assistanceTags: ["First-time flyer", "Language help"],
    }),
    null,
  );
  assert.match(
    validateAssistancePost({
      ...validPost,
      languages: ["Klingon"],
    }),
    /languages/,
  );
  assert.match(
    validateAssistancePost({
      ...validPost,
      assistanceTags: ["Carry parcels"],
    }),
    /assistanceTags/,
  );
  const mapped = toClientPost({
    ...validPost,
    id: "post-2",
    origin: validPost.from,
    destination: validPost.to,
    travel_date: validPost.date,
    departure_time: validPost.time,
    verified: false,
    languages: ["Hindi", "Marathi"],
    assistance_tags: ["First-time flyer"],
    created_at: "2026-12-24T12:00:00Z",
  });
  assert.deepEqual(mapped.languages, ["Hindi", "Marathi"]);
  assert.deepEqual(mapped.assistanceTags, ["First-time flyer"]);
});

test("validates and maps gender and preferredGender fields", () => {
  assert.equal(
    validateAssistancePost({
      ...validPost,
      gender: "female",
      preferredGender: "female",
    }),
    null,
  );
  assert.equal(
    validateAssistancePost({
      ...validPost,
      kind: "offer",
      gender: "male",
    }),
    null,
  );
  assert.match(
    validateAssistancePost({
      ...validPost,
      gender: "invalid_value",
    }),
    /gender/,
  );
  assert.match(
    validateAssistancePost({
      ...validPost,
      kind: "offer",
      preferredGender: "female",
    }),
    /preferredGender/,
  );
  const mapped = toClientPost({
    ...validPost,
    id: "post-3",
    origin: validPost.from,
    destination: validPost.to,
    travel_date: validPost.date,
    departure_time: validPost.time,
    verified: false,
    gender: "female",
    preferred_gender: "female",
    created_at: "2026-12-27T10:40:00Z",
  });
  assert.equal(mapped.gender, "female");
  assert.equal(mapped.preferredGender, "female");
});

test("detects opposite-kind conflicts on the same flight and date", () => {
  assert.equal(normalizeFlightKey(" ai 101 "), "AI101");
  const existing = [
    { kind: "request", flight: "AI 101", date: "2027-01-18" },
  ];
  assert.ok(
    findOppositeKindConflict(existing, {
      kind: "offer",
      flight: "ai101",
      date: "2027-01-18",
    }),
  );
  assert.equal(
    findOppositeKindConflict(existing, {
      kind: "request",
      flight: "AI 101",
      date: "2027-01-18",
    }),
    null,
  );
  assert.equal(
    findOppositeKindConflict(existing, {
      kind: "offer",
      flight: "AI 101",
      date: "2027-01-19",
    }),
    null,
  );
  assert.match(
    oppositeKindErrorMessage({ kind: "offer", flight: "AI 101", date: "2027-01-18" }),
    /already asked for help/,
  );
  assert.match(
    oppositeKindErrorMessage({ kind: "request", flight: "AI 101", date: "2027-01-18" }),
    /already offered to help/,
  );
});

test("computes isOwner without exposing user_id", () => {
  const row = {
    ...validPost,
    id: "post-4",
    user_id: "user-123",
    origin: validPost.from,
    destination: validPost.to,
    travel_date: validPost.date,
    departure_time: validPost.time,
    verified: false,
    created_at: "2026-12-27T23:20:00Z",
  };
  const ownerView = toClientPost(row, "user-123");
  const otherView = toClientPost(row, "user-999");
  assert.equal(ownerView.isOwner, true);
  assert.equal(otherView.isOwner, undefined);
  assert.equal("user_id" in ownerView, false);
  assert.equal("user_id" in otherView, false);
});
