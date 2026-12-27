import assert from "node:assert/strict";
import test from "node:test";
import { extractBearerToken, isValidPostId } from "./interests.js";

test("validates post UUIDs", () => {
  assert.equal(isValidPostId("c0bcd9b1-1944-415f-8ac0-d090dab75607"), true);
  assert.equal(isValidPostId(" C0BCD9B1-1944-415F-8AC0-D090DAB75607 "), true);
  assert.equal(isValidPostId("not-a-uuid"), false);
  assert.equal(isValidPostId(""), false);
  assert.equal(isValidPostId(null), false);
});

test("extracts Bearer tokens cleanly", () => {
  assert.equal(extractBearerToken("Bearer abc.def.ghi"), "abc.def.ghi");
  assert.equal(extractBearerToken("Bearer   token-123  "), "token-123");
  assert.equal(extractBearerToken("Basic abc"), "");
  assert.equal(extractBearerToken(""), "");
  assert.equal(extractBearerToken(undefined), "");
});
