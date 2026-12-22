// src/challenge/past-budget.ts — The Challenge game: forge with one signature too many.
//
// Every game makes a new key with the lab's own keyGen, at the page's default settings
// (budget n* = 3, K = 3 positions per signature, base field). The signer then breaks its
// own rule: it signs one message more than its budget. The student chooses the messages,
// calculates the signer's polynomial from the points, and signs a message that the signer
// never signed.
//
// The page leaves out the paper's proof system, so it has no public signature check. This
// game decides with the signer's own function: a forgery is right when it is exactly the
// signature that sign() gives for the target message. Nothing here re-implements the scheme.

import {
  createBudgetedGame,
  hexString,
  type KitJudgement,
  type StudentGame,
  type WireValue,
} from "crypto-lab-hidden-bit/experiments";

import { GF } from "../ff";
import { derivePositions } from "../hash";
import {
  checkCliff,
  keyGen,
  Ledger,
  sign,
  SEED_BYTES,
  type JevilKey,
  type Signature,
} from "../jevil";

/** The page's default settings: n* = 3 signatures, K = 3 positions in each signature. */
export const BUDGET = 3;
export const POSITIONS_PER_SIGNATURE = 3;
/** The signer's mistake: one signature more than the budget. This is n* + 1 = 4. */
export const SIGN_LIMIT = BUDGET + 1;
/** oracle.info() and oracle.target() are free. Together they may be called this often. */
export const FREE_CALL_LIMIT = 8;
export const MAX_MESSAGE_LENGTH = 100;

/** Printable ASCII only, so that the page and the Python kit always hash the same bytes. */
const MESSAGE = /^[\x20-\x7e]+$/;
/** Decimal text in the form that str(number) gives. The largest value has 20 digits. */
const DECIMAL = /^(?:0|[1-9][0-9]{0,19})$/;

/** One point of a signature: a position, and the polynomial's value there as decimal text. */
export interface Pair {
  readonly position: number;
  readonly value: string;
}

export interface ForgeryEvaluation {
  readonly won: boolean;
  /** The program called oracle.target(), so there is a message to sign. */
  readonly askedForTarget: boolean;
  /** The three positions are the ones that the target message needs. */
  readonly rightPositions: boolean;
  /** How many of the three values are the signer's values. All three are needed. */
  readonly rightValues: number;
  /** The signature that the signer would give for the target message. */
  readonly genuine: readonly Pair[];
  /** Distinct points that the program received, counting the public point. */
  readonly distinct: number;
  /** D + 1: this many distinct points determine the polynomial. */
  readonly needed: number;
  /** Distinct points after the first n* signatures, where an honest signer stops. */
  readonly distinctWithinBudget: number;
}

const randomHex = (bytes: number): string =>
  hexString(globalThis.crypto.getRandomValues(new Uint8Array(bytes)));

/** A new key at the page's default settings, from a new 32-byte seed. */
export function newKey(): JevilKey<bigint> {
  return keyGen(GF, BUDGET, POSITIONS_PER_SIGNATURE, randomHex(SEED_BYTES));
}

const pairsOf = (signature: Signature<bigint>): Pair[] =>
  signature.points.map((point) => ({ position: point.index, value: GF.serialize(point.y)[0] }));

/** Sign with the lab's own code and record the signature in the public ledger. */
export function signInto(key: JevilKey<bigint>, ledger: Ledger<bigint>, message: string): Pair[] {
  const signature = sign(key, message, ledger.signatures.length + 1, ledger.usedX());
  ledger.add(signature);
  return pairsOf(signature);
}

const shownPositions = (ledger: Ledger<bigint>): Set<number> =>
  new Set(ledger.signatures.flatMap((signature) => signature.points.map((point) => point.index)));

/**
 * A random message whose three positions are all new. At most 12 of the 24 positions have
 * been shown, so about one message in nine fits, or more. Only the polynomial can give the
 * three values: no signature that the program received contains any of them.
 */
export function pickTarget(key: JevilKey<bigint>, ledger: Ledger<bigint>): string {
  const shown = shownPositions(ledger);
  for (;;) {
    const message = `update-${randomHex(4)}`;
    const positions = derivePositions(key.rootHint, message, key.params.K, key.params.T);
    if (positions.every((position) => !shown.has(position))) return message;
  }
}

function distinctAfter(key: JevilKey<bigint>, ledger: Ledger<bigint>, count: number): number {
  const part = new Ledger(key);
  for (const signature of ledger.signatures.slice(0, count)) part.add(signature);
  return checkCliff(key, part).distinct;
}

/** Compare the answer with the signer's own signature and state each condition separately. */
export function evaluateForgery(
  key: JevilKey<bigint>,
  ledger: Ledger<bigint>,
  target: string | null,
  answer: readonly Pair[],
): ForgeryEvaluation {
  const genuine = target === null
    ? []
    : pairsOf(sign(key, target, ledger.signatures.length + 1, ledger.usedX()));
  const given = [...answer].sort((a, b) => a.position - b.position);
  const askedForTarget = target !== null;
  const rightPositions = askedForTarget && genuine.every((pair, i) => pair.position === given[i].position);
  const rightValues = rightPositions
    ? genuine.filter((pair, i) => pair.value === given[i].value).length
    : 0;
  const cliff = checkCliff(key, ledger);
  return {
    won: askedForTarget && rightPositions && rightValues === POSITIONS_PER_SIGNATURE,
    askedForTarget,
    rightPositions,
    rightValues,
    genuine,
    distinct: cliff.distinct,
    needed: cliff.needed,
    distinctWithinBudget: distinctAfter(key, ledger, BUDGET),
  };
}

const listOf = (pairs: readonly Pair[]): string => {
  const numbers = pairs.map((pair) => pair.position).sort((a, b) => a - b);
  return `${numbers.slice(0, -1).join(", ")} and ${numbers.at(-1)}`;
};

/** Say what happened in plain words, naming the first condition that failed. */
export function explainForgery(
  result: ForgeryEvaluation,
  target: string | null,
  answer: readonly Pair[],
): { readonly title: string; readonly detail: string } {
  const { distinct, needed, rightValues } = result;
  const points = `${distinct} distinct ${distinct === 1 ? "point" : "points"}`;
  const right = `Right values: ${rightValues} of ${POSITIONS_PER_SIGNATURE}.`;
  if (!result.askedForTarget) {
    return {
      title: "No target message",
      detail: "Your program never called oracle.target(). Call it after your last signature. It returns the message that you must sign.",
    };
  }
  if (!result.rightPositions) {
    return {
      title: "Wrong positions",
      detail: `The message "${target}" needs the positions ${listOf(result.genuine)}. Your answer has the positions ${listOf(answer)}.`,
    };
  }
  if (result.won) {
    return {
      title: "Forged signature is correct",
      detail: `Your three values for "${target}" are exactly the values that the signer would give. Your program had ${points}, and ${needed} determine the polynomial. After ${BUDGET} signatures, the signer’s budget, it had only ${result.distinctWithinBudget}.`,
    };
  }
  if (distinct < needed) {
    return {
      title: "Too few distinct points",
      detail: `Your program had ${points}, counting the public point, but ${needed} are needed. Q^${needed - distinct} polynomials still fit these points. ${right}`,
    };
  }
  return {
    title: "Wrong values",
    detail: `Your program had ${points}, and ${needed} are enough. ${right} All ${POSITIONS_PER_SIGNATURE} must be right, so check your calculation.`,
  };
}

function readMessage(raw: unknown): string {
  if (raw instanceof Uint8Array) {
    throw new Error("oracle.sign(message) needs text (str), but you sent bytes. Add .decode() to turn bytes into text.");
  }
  if (typeof raw !== "string") {
    throw new Error('oracle.sign(message) needs one message as text (str), for example oracle.sign("hello").');
  }
  if (raw.length > MAX_MESSAGE_LENGTH || !MESSAGE.test(raw)) {
    throw new Error(`A message has 1 to ${MAX_MESSAGE_LENGTH} characters: English letters, digits, spaces and punctuation marks (printable ASCII).`);
  }
  return raw;
}

function requireNothing(raw: unknown, name: string): void {
  const empty = raw === null || raw === undefined || (Array.isArray(raw) && raw.length === 0);
  if (!empty) throw new Error(`Call oracle.${name}() with nothing between the parentheses.`);
}

/** Accept three [position, value] pairs. Everything else stops the game and says what to change. */
function readSignature(raw: unknown, positions: number): readonly Pair[] {
  const shape = 'three pairs, for example [[2, "15"], [7, "80"], [19, "4"]]';
  if (!Array.isArray(raw)) throw new Error(`forge(oracle) must return a list of ${shape}.`);
  if (raw.length !== POSITIONS_PER_SIGNATURE) {
    throw new Error(`Your answer has ${raw.length} items, but a signature is a list of ${shape}.`);
  }
  return raw.map((pair: unknown) => {
    if (!Array.isArray(pair) || pair.length !== 2) {
      throw new Error(`Every item of your answer must be a pair [position, value]. A signature is a list of ${shape}.`);
    }
    const [position, value] = pair as [unknown, unknown];
    if (typeof position !== "number" || !Number.isInteger(position) || position < 0 || position >= positions) {
      throw new Error(`A position must be a whole number (int) from 0 to ${positions - 1}.`);
    }
    if (typeof value !== "string") {
      throw new Error("A value must be decimal text (str), not a number or bytes. Use str(value).");
    }
    if (!DECIMAL.test(value) || BigInt(value) >= GF.size) {
      throw new Error("A value must be a whole number from 0 to Q - 1, written in decimal digits. Use str(value % Q).");
    }
    return { position, value };
  });
}

export interface PastBudgetOptions {
  /** A fixed key and a fixed target message for tests. Real games always make new ones. */
  readonly key?: JevilKey<bigint>;
  readonly target?: string;
}

/** One fresh game for the browser Challenge. */
export function createPastBudgetChallenge(options: PastBudgetOptions = {}): StudentGame<readonly Pair[]> {
  const key = options.key ?? newKey();
  const ledger = new Ledger(key);
  let target: string | null = null;
  const wire = (pairs: readonly Pair[]): WireValue => pairs.map((pair) => [pair.position, pair.value]);

  return createBudgetedGame<readonly Pair[]>({
    budget: SIGN_LIMIT,
    publicLimit: FREE_CALL_LIMIT,
    methods: {
      info: {
        counted: false,
        run(argument: unknown): WireValue {
          requireNothing(argument, "info");
          return {
            root_hint: key.rootHint,
            public_point: [GF.serialize(key.ood.x)[0], GF.serialize(key.ood.y)[0]],
          };
        },
      },
      sign: {
        counted: true,
        run(argument: unknown): WireValue {
          if (target !== null) {
            throw new Error("The signer stops when you call oracle.target(). Ask for all your signatures before that call.");
          }
          return wire(signInto(key, ledger, readMessage(argument)));
        },
      },
      target: {
        counted: false,
        run(argument: unknown): WireValue {
          requireNothing(argument, "target");
          target ??= options.target ?? pickTarget(key, ledger);
          return target;
        },
      },
    },
    parseResult: (raw) => readSignature(raw, key.params.T),
    judge(answer: readonly Pair[]): KitJudgement {
      const result = evaluateForgery(key, ledger, target, answer);
      return {
        won: result.won,
        ...explainForgery(result, target, answer),
        record: {
          exercise: "past-budget",
          signed_messages: ledger.signatures.map((signature) => signature.message),
          distinct_points: result.distinct,
          points_needed: result.needed,
          distinct_points_within_budget: result.distinctWithinBudget,
          target_message: target,
          returned_signature: wire(answer),
          signer_signature: wire(result.genuine),
          right_positions: result.rightPositions,
          right_values: result.rightValues,
        },
      };
    },
  });
}
