import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const CONTRACT_PATH = new URL("../src/guestbook.js", import.meta.url);
const SUBMISSION_PATH = new URL("../artifacts/contract_submission.json", import.meta.url);

test("guestbook contract exposes required methods", () => {
  const source = readFileSync(CONTRACT_PATH, "utf8");

  assert.match(source, /@call\(\{\}\)\s*\n\s*sign\(/);
  assert.match(source, /@view\(\{\}\)\s*\n\s*get_signatures\(/);
  assert.match(source, /@view\(\{\}\)\s*\n\s*get_signature_count\(/);
});

test("submission artifact has required schema when present", () => {
  if (!existsSync(SUBMISSION_PATH)) {
    return;
  }

  const submission = JSON.parse(readFileSync(SUBMISSION_PATH, "utf8"));
  const required = [
    "contract_account_id",
    "deploy_transaction",
    "your_signature_transaction",
    "source_code",
    "language",
    "total_signatures",
  ];

  for (const key of required) {
    assert.ok(key in submission, `missing key: ${key}`);
  }

  assert.equal(typeof submission.contract_account_id, "string");
  assert.equal(typeof submission.deploy_transaction, "string");
  assert.equal(typeof submission.your_signature_transaction, "string");
  assert.equal(typeof submission.source_code, "string");
  assert.equal(typeof submission.language, "string");
  assert.equal(typeof submission.total_signatures, "number");
});
