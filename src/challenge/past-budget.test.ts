import { shake256 } from "@noble/hashes/sha3.js";
import { describe, expect, it } from "vitest";

import fixture from "../../python/fixtures/past-budget.json";
import { GF } from "../ff";
import { commit, derivePositions } from "../hash";
import { evalPoly, keyGen, Ledger, psi, type JevilKey } from "../jevil";
import { interpolateCoeffs, type Point } from "../lagrange";
import {
  BUDGET,
  FREE_CALL_LIMIT,
  MAX_MESSAGE_LENGTH,
  POSITIONS_PER_SIGNATURE,
  SIGN_LIMIT,
  createPastBudgetChallenge,
  evaluateForgery,
  explainForgery,
  newKey,
  pickTarget,
  signInto,
  type Pair,
} from "./past-budget";

type Row = [number, string];
type Info = { root_hint: string; public_point: [string, string] };

const fixtureKey = (): JevilKey<bigint> => keyGen(GF, BUDGET, POSITIONS_PER_SIGNATURE, fixture.seed);
const toPairs = (rows: readonly unknown[]): Pair[] =>
  (rows as Row[]).map(([position, value]) => ({ position, value }));
const toRows = (pairs: readonly Pair[]): Row[] => pairs.map(({ position, value }) => [position, value]);
const fixtureCase = (name: string) => {
  const found = fixture.cases.find((item) => item.name === name)!;
  const key = fixtureKey();
  const ledger = new Ledger(key);
  for (const { message } of found.signed) signInto(key, ledger, message);
  return { key, ledger, target: found.target, signature: toPairs(found.target_signature) };
};
const TWELVE = "12 different positions";
const ELEVEN = "11 different positions";
const TEN = "10 different positions";
/** Another value in the same field, so that exactly one value is wrong. */
const next = (value: string): string => String((BigInt(value) + 1n) % GF.size);

/** The worked attack, written with nothing but what the program receives. */
async function attack(game: ReturnType<typeof createPastBudgetChallenge>, signatures: number, choose = true) {
  const info = (await game.oracles.info([])) as Info;
  const T = 24;
  const points: Point<bigint>[] = [{ x: BigInt(info.public_point[0]), y: BigInt(info.public_point[1]) }];
  const seen = new Set<number>();
  let number = 0;
  for (let count = 0; count < signatures; count++) {
    const positions = () => derivePositions(info.root_hint, `message ${number}`, POSITIONS_PER_SIGNATURE, T);
    while (choose && positions().some((position) => seen.has(position))) number++;
    for (const [position, value] of (await game.oracles.sign(`message ${number}`)) as Row[]) {
      seen.add(position);
      points.push({ x: psi(GF, position), y: BigInt(value) });
    }
    number++;
  }
  const target = (await game.oracles.target([])) as string;
  const polynomial = interpolateCoeffs(GF, points);
  return derivePositions(info.root_hint, target, POSITIONS_PER_SIGNATURE, T)
    .map((position) => [position, String(evalPoly(GF, polynomial, psi(GF, position)))]);
}

describe("Past-budget Challenge", () => {
  it("pins the page's default settings, the limits and what each call discloses", async () => {
    expect([BUDGET, POSITIONS_PER_SIGNATURE, SIGN_LIMIT, FREE_CALL_LIMIT, MAX_MESSAGE_LENGTH]).toEqual([3, 3, 4, 8, 100]);
    expect(newKey().params).toEqual({ nStar: 3, K: 3, M: 12, D: 11, T: 24, nCliff: 4 });
    expect(newKey().degreeBoost).toBe(0);

    const game = createPastBudgetChallenge({ key: fixtureKey() });
    expect(Object.keys(game.oracles)).toEqual(["info", "sign", "target"]);
    expect(await game.oracles.info([])).toEqual({
      root_hint: fixture.root_hint,
      public_point: fixture.public_point,
    });
    const signed = fixture.cases[0].signed[0];
    expect(await game.oracles.sign(signed.message)).toEqual(signed.signature);
    // A message always gets the same signature.
    expect(await game.oracles.sign(signed.message)).toEqual(signed.signature);
  });

  it("gives the values that OpenSSL and bc calculated for the fixed seed", () => {
    for (const { message_hex, output_hex } of fixture.shake256) {
      const message = Uint8Array.from(message_hex.match(/../g) ?? [], (pair) => parseInt(pair, 16));
      const output = shake256(message, { dkLen: 32 });
      expect(Array.from(output, (byte) => byte.toString(16).padStart(2, "0")).join("")).toBe(output_hex);
    }
    expect(String(GF.size)).toBe(fixture.modulus);
    const key = fixtureKey();
    expect(key.rootHint).toBe(fixture.root_hint);
    expect(key.coeffs.map(String)).toEqual(fixture.coefficients);
    expect([String(key.ood.x), String(key.ood.y)]).toEqual(fixture.public_point);
    for (const item of fixture.cases) {
      const ledger = new Ledger(key);
      for (const { message, signature } of item.signed) {
        expect(toRows(signInto(key, ledger, message))).toEqual(signature);
      }
      const result = evaluateForgery(key, ledger, item.target, toPairs(item.target_signature));
      expect(result).toMatchObject({ won: true, rightValues: 3, distinct: item.distinct_points, needed: 12 });
      expect(toRows(result.genuine)).toEqual(item.target_signature);
    }
  });

  it("is won by four chosen signatures in every fresh game and never by three", async () => {
    for (let trial = 0; trial < 20; trial++) {
      const game = createPastBudgetChallenge();
      const outcome = await game.finish(game.parseResult(await attack(game, SIGN_LIMIT)));
      expect(outcome).toMatchObject({ won: true, title: "Forged signature is correct" });

      const control = createPastBudgetChallenge();
      const lost = await control.finish(control.parseResult(await attack(control, BUDGET)));
      expect(lost).toMatchObject({ won: false, title: "Too few distinct points" });
      expect(lost.detail).toContain("10 distinct points, counting the public point, but 12 are needed. Q^2 polynomials still fit");
    }
  });

  it("needs 12 distinct points: 11 positions and the public point are enough, 10 positions are not", async () => {
    for (const [name, title] of [[ELEVEN, "Forged signature is correct"], [TEN, "Too few distinct points"]]) {
      const { key, target } = fixtureCase(name);
      const game = createPastBudgetChallenge({ key, target });
      const info = (await game.oracles.info([])) as Info;
      const points = [{ x: BigInt(info.public_point[0]), y: BigInt(info.public_point[1]) }];
      for (const { message } of fixture.cases.find((item) => item.name === name)!.signed) {
        for (const [position, value] of (await game.oracles.sign(message)) as Row[]) {
          points.push({ x: psi(GF, position), y: BigInt(value) });
        }
      }
      await game.oracles.target([]);
      const polynomial = interpolateCoeffs(GF, points);
      const answer = derivePositions(info.root_hint, target, 3, 24)
        .map((position) => [position, String(evalPoly(GF, polynomial, psi(GF, position)))]);
      expect((await game.finish(game.parseResult(answer))).title).toBe(title);
    }
  });

  it("makes a new key and a new target message for every game", async () => {
    const keys = Array.from({ length: 5 }, newKey);
    expect(new Set(keys.map((key) => key.seed)).size).toBe(5);
    expect(new Set(keys.map((key) => key.rootHint)).size).toBe(5);
    expect(new Set(keys.map((key) => commit(GF, key.coeffs))).size).toBe(5);
    for (const key of keys) expect(key.seed).toMatch(/^[0-9a-f]{64}$/);

    const key = fixtureKey();
    const targets = await Promise.all(Array.from({ length: 5 }, () => createPastBudgetChallenge({ key }).oracles.target([])));
    expect(new Set(targets).size).toBe(5);
    for (const target of targets) expect(target).toMatch(/^update-[0-9a-f]{8}$/);
  });

  it("picks a target whose three positions no signature has shown", () => {
    const { key, ledger } = fixtureCase(TWELVE);
    const shown = new Set(ledger.signatures.flatMap((signature) => signature.points.map((point) => point.index)));
    expect(shown.size).toBe(12);
    for (let trial = 0; trial < 60; trial++) {
      const positions = derivePositions(key.rootHint, pickTarget(key, ledger), 3, 24);
      expect(positions.filter((position) => shown.has(position))).toEqual([]);
    }
  });

  it("keeps the same target within one game and signs nothing after it", async () => {
    const game = createPastBudgetChallenge();
    const target = await game.oracles.target([]);
    expect(await game.oracles.target([])).toBe(target);
    await expect(game.oracles.sign("hello")).rejects.toThrow(/The signer stops when you call oracle\.target\(\)/);
  });

  it("needs the target message, its positions and all three values, each on its own", () => {
    const { key, ledger, target, signature } = fixtureCase(TWELVE);
    const conditions = (answer: readonly Pair[], wanted: string | null = target) => {
      const { won, askedForTarget, rightPositions, rightValues } = evaluateForgery(key, ledger, wanted, answer);
      return { won, askedForTarget, rightPositions, rightValues };
    };
    const all = { won: true, askedForTarget: true, rightPositions: true, rightValues: 3 };
    expect(conditions(signature)).toEqual(all);
    expect(conditions([...signature].reverse())).toEqual(all);
    expect(conditions(signature, null)).toEqual({ won: false, askedForTarget: false, rightPositions: false, rightValues: 0 });

    // One wrong position, in each place, and one position used twice.
    for (const index of [0, 1, 2]) {
      const moved = signature.map((pair, i) => (i === index ? { ...pair, position: 0 } : pair));
      expect(conditions(moved)).toEqual({ ...all, won: false, rightPositions: false, rightValues: 0 });
    }
    expect(conditions([signature[0], signature[0], signature[2]])).toMatchObject({ won: false, rightPositions: false });
    // One, two and three wrong values.
    for (const wrong of [1, 2, 3]) {
      const changed = signature.map((pair, i) => (i < wrong ? { ...pair, value: next(pair.value) } : pair));
      expect(conditions(changed)).toEqual({ ...all, won: false, rightValues: 3 - wrong });
    }
    // The values of another position do not count.
    const swapped = [{ ...signature[0], value: signature[1].value }, { ...signature[1], value: signature[0].value }, signature[2]];
    expect(conditions(swapped)).toEqual({ ...all, won: false, rightValues: 1 });
    // A genuine signature on a different message is not a signature on the target.
    expect(conditions(signInto(key, ledger, "message 0"))).toEqual({ ...all, won: false, rightPositions: false, rightValues: 0 });
  });

  it("names the first thing that went wrong in plain words", () => {
    const { key, ledger, target, signature } = fixtureCase(TWELVE);
    const explain = (answer: readonly Pair[], wanted: string | null = target, seen = ledger): string => {
      const { title, detail } = explainForgery(evaluateForgery(key, seen, wanted, answer), wanted, answer);
      return `${title}: ${detail}`;
    };
    expect(explain(signature, null)).toMatch(/^No target message: Your program never called oracle\.target\(\)/);
    expect(explain([{ position: 9, value: "1" }, { position: 2, value: "1" }, { position: 5, value: "1" }]))
      .toBe(`Wrong positions: The message "${target}" needs the positions 6, 17 and 19. Your answer has the positions 2, 5 and 9.`);
    expect(explain(signature)).toBe(
      `Forged signature is correct: Your three values for "${target}" are exactly the values that the signer would give. `
      + "Your program had 13 distinct points, and 12 determine the polynomial. After 3 signatures, the signer’s budget, it had only 10.",
    );
    const twoRight = [{ ...signature[0], value: next(signature[0].value) }, signature[1], signature[2]];
    expect(explain(twoRight)).toBe(
      "Wrong values: Your program had 13 distinct points, and 12 are enough. Right values: 2 of 3. All 3 must be right, so check your calculation.",
    );
    const early = new Ledger(key);
    signInto(key, early, "message 0");
    expect(explain(twoRight, target, early)).toBe(
      `Too few distinct points: Your program had 4 distinct points, counting the public point, but 12 are needed. Q^8 polynomials still fit these points. Right values: 2 of 3.`,
    );
    expect(explain(twoRight, target, new Ledger(key))).toMatch(/^Too few distinct points: Your program had 1 distinct point, counting/);

    // Exactly 12 points are enough, so a wrong value is then a mistake in the calculation. With 11 it is not.
    for (const [name, title] of [[ELEVEN, "Wrong values"], [TEN, "Too few distinct points"]]) {
      const item = fixtureCase(name);
      const wrong = item.signature.map((pair) => ({ ...pair, value: next(pair.value) }));
      expect(explainForgery(evaluateForgery(item.key, item.ledger, item.target, wrong), item.target, wrong).title).toBe(title);
    }
  });

  it("stops the game on a wrong answer format and says what to change", () => {
    const { key, target, signature } = fixtureCase(TWELVE);
    const game = createPastBudgetChallenge({ key, target });
    const rows = toRows(signature);
    expect(game.parseResult(rows)).toEqual(signature);
    expect(game.parseResult([[0, "0"], [23, String(GF.size - 1n)], [1, "7"]])).toHaveLength(3);

    for (const wrong of [null, 7, "6", new Uint8Array(3), { message: "x", tag: "y" }]) {
      expect(() => game.parseResult(wrong)).toThrow(/must return a list of three pairs/);
    }
    for (const wrong of [[], rows.slice(1), [...rows, rows[0]]]) {
      expect(() => game.parseResult(wrong)).toThrow(/a signature is a list of three pairs/);
    }
    for (const pair of [7, "ab", [6], [6, "1", "2"], new Uint8Array(2)]) {
      expect(() => game.parseResult([pair, rows[1], rows[2]])).toThrow(/must be a pair \[position, value\]/);
    }
    for (const position of [-1, 24, 1.5, "6", true, null]) {
      expect(() => game.parseResult([rows[0], [position, "1"], rows[2]])).toThrow(/whole number \(int\) from 0 to 23/);
    }
    for (const value of [1, new Uint8Array(8), null, ["1"]]) {
      expect(() => game.parseResult([rows[0], rows[1], [19, value]])).toThrow(/must be decimal text \(str\).*str\(value\)/);
    }
    for (const value of ["", "-1", "+1", "01", " 1", "1\n", "0x1", "1.0", "\u0661", fixture.modulus, "99999999999999999999", "1".repeat(21)]) {
      expect(() => game.parseResult([rows[0], rows[1], [19, value]])).toThrow(/from 0 to Q - 1.*str\(value % Q\)/);
    }
  });

  it("stops the game on a wrong message, an argument to a free call or too many calls", async () => {
    const key = fixtureKey();
    const refuses = async (call: (game: ReturnType<typeof createPastBudgetChallenge>) => Promise<unknown>, says: RegExp) => {
      const game = createPastBudgetChallenge({ key });
      await expect(call(game)).rejects.toThrow(says);
      // The first broken rule ends the game.
      await expect(game.oracles.info([])).rejects.toThrow(/This game has ended/);
    };
    for (const good of ["a", "~ !", "x".repeat(100)]) {
      expect(await createPastBudgetChallenge({ key }).oracles.sign(good)).toHaveLength(3);
    }
    await refuses((game) => game.oracles.sign(new Uint8Array(2)), /you sent bytes.*\.decode\(\)/);
    for (const wrong of [[], null, 7, ["a", "b"]]) {
      await refuses((game) => game.oracles.sign(wrong), /needs one message as text \(str\)/);
    }
    for (const wrong of ["", "x".repeat(101), "caf\u00e9", "a\n", "a\u001fb", "\u007f"]) {
      await refuses((game) => game.oracles.sign(wrong), /1 to 100 characters.*printable ASCII/);
    }
    for (const wrong of ["x", 0, new Uint8Array(0), ["x"], [null, null]]) {
      await refuses((game) => game.oracles.info(wrong), /Call oracle\.info\(\) with nothing/);
      await refuses((game) => game.oracles.target(wrong), /Call oracle\.target\(\) with nothing/);
    }
    // info(None) and info([]) count as empty, here and in the Python kit.
    for (const nothing of [[], null]) {
      const game = createPastBudgetChallenge({ key });
      expect(await game.oracles.info(nothing)).toHaveProperty("root_hint");
      expect(await game.oracles.target(nothing)).toMatch(/^update-/);
    }

    await refuses(async (game) => {
      for (let call = 0; call <= SIGN_LIMIT; call++) await game.oracles.sign("same message");
    }, /allows 4 oracle calls, and your program made call number 5/);
    await refuses(async (game) => {
      for (let call = 0; call < 4; call++) await game.oracles.info([]);
      for (let call = 0; call < 5; call++) await game.oracles.target([]);
    }, /at most 8 calls/);
  });

  it("records the signed messages, the point counts and both signatures", async () => {
    const { key, target, signature } = fixtureCase(TWELVE);
    const game = createPastBudgetChallenge({ key, target });
    for (const { message } of fixture.cases[0].signed) await game.oracles.sign(message);
    await game.oracles.target([]);
    const answer = [{ ...signature[0], value: "0" }, signature[1], signature[2]];
    const outcome = await game.finish(answer);
    expect(outcome.record).toEqual({
      exercise: "past-budget",
      signed_messages: ["message 0", "message 1", "message 2", "message 3"],
      distinct_points: 13,
      points_needed: 12,
      distinct_points_within_budget: 10,
      target_message: target,
      returned_signature: toRows(answer),
      signer_signature: toRows(signature),
      right_positions: true,
      right_values: 2,
    });
    expect(outcome.queries).toHaveLength(5);

    const other = createPastBudgetChallenge({ key, target });
    await other.oracles.target([]);
    const elsewhere = [{ position: 0, value: "0" }, ...signature.slice(1)];
    expect((await other.finish(elsewhere)).record).toMatchObject({ signed_messages: [], distinct_points: 1, right_positions: false, right_values: 0 });
  });
});
