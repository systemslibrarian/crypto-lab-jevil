import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { verifyTranscript, type Transcript } from "../src/jevil";

test("every evaluation, including surplus points, must fit a public classroom polynomial", () => {
  const q = (1n << 64n) - (1n << 32n) + 1n;
  const rootHint = "jv-000000000001";
  const derive = createHash("shake256", { outputLength: 16 })
    .update(["JV-OOD", rootHint].join("\x1f")).digest("hex");
  const oodX = BigInt(`0x${derive}`) % q;
  const point = (x: bigint) => ({
    x: [String(x)],
    y: [String((3n + 2n * x + x ** 2n + x ** 3n) % q)],
  });
  const fingerprint = createHash("shake256", { outputLength: 32 })
    .update(["JV-COMMIT", "4", "3", "2", "1", "1"].join("\x1f")).digest("hex");
  const base: Transcript = {
    scheme: "crypto-lab-jevil",
    version: 1,
    field: "base",
    params: { nStar: 1, K: 2, M: 4, D: 3, T: 8, nCliff: 2 },
    rootHint,
    fingerprint,
    ood: point(oodX),
    points: [point(oodX), point(1n), point(7n), point(49n)],
  };
  assert.equal(verifyTranscript(base).code, "OK_INTERNALLY_CONSISTENT");
  const complete = { ...base, points: [...base.points, point(343n)] };
  assert.equal(verifyTranscript(complete, fingerprint).code, "OK_ANCHORED");
  const wrongReading = { ...point(343n), y: ["0"] };
  const inconsistent = { ...base, points: [...base.points, wrongReading] };
  assert.equal(verifyTranscript(inconsistent).code, "BAD_POINTS");
  assert.equal(verifyTranscript(inconsistent, fingerprint).code, "BAD_POINTS");
});
