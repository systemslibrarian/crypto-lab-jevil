/**
 * One deliberate mistake per entry, in the code that decides who wins the Challenge.
 * check-challenge-mutations.mjs applies them one at a time and requires the named test to fail.
 */
export const sourceFile = 'src/challenge/past-budget.ts';
export const testFile = 'src/challenge/past-budget.test.ts';

const contract = "pins the page's default settings, the limits and what each call discloses";
const published = 'gives the values that OpenSSL and bc calculated for the fixed seed';
const threshold = 'needs 12 distinct points: 11 positions and the public point are enough, 10 positions are not';
const fresh = 'makes a new key and a new target message for every game';
const unseen = 'picks a target whose three positions no signature has shown';
const order = 'keeps the same target within one game and signs nothing after it';
const conditions = 'needs the target message, its positions and all three values, each on its own';
const words = 'names the first thing that went wrong in plain words';
const answers = 'stops the game on a wrong answer format and says what to change';
const calls = 'stops the game on a wrong message, an argument to a free call or too many calls';
const record = 'records the signed messages, the point counts and both signatures';

export const mutations = [
  // The settings and limits that the page states.
  { name: 'a larger budget for the signer', owner: contract,
    before: 'export const BUDGET = 3;', after: 'export const BUDGET = 4;' },
  { name: 'fewer positions in one signature', owner: contract,
    before: 'export const POSITIONS_PER_SIGNATURE = 3;', after: 'export const POSITIONS_PER_SIGNATURE = 2;' },
  { name: 'one more signature than the page says', owner: contract,
    before: 'export const SIGN_LIMIT = BUDGET + 1;', after: 'export const SIGN_LIMIT = BUDGET + 2;' },
  { name: 'one more free call than the page says', owner: contract,
    before: 'export const FREE_CALL_LIMIT = 8;', after: 'export const FREE_CALL_LIMIT = 9;' },
  { name: 'the signature limit is not applied', owner: calls,
    before: 'budget: SIGN_LIMIT,', after: 'budget: SIGN_LIMIT + 1,' },
  { name: 'the free-call limit is not applied', owner: calls,
    before: 'publicLimit: FREE_CALL_LIMIT,', after: 'publicLimit: FREE_CALL_LIMIT + 1,' },
  { name: 'longer messages are accepted', owner: calls,
    before: 'raw.length > MAX_MESSAGE_LENGTH || !MESSAGE.test(raw)', after: 'raw.length > MAX_MESSAGE_LENGTH + 1 || !MESSAGE.test(raw)' },

  // The win conditions, each removed or loosened on its own.
  { name: 'the target message need not be asked for', owner: words,
    before: 'if (!result.askedForTarget) {', after: 'if (false) {' },
  { name: 'the positions are dropped from the win', owner: conditions,
    before: 'const rightPositions = askedForTarget && genuine.every((pair, i) => pair.position === given[i].position);',
    after: 'const rightPositions = askedForTarget;' },
  { name: 'positions count as right without a target message', owner: conditions,
    before: 'const rightPositions = askedForTarget && genuine', after: 'const rightPositions = genuine' },
  { name: 'one right position is enough', owner: conditions,
    before: 'genuine.every((pair, i) => pair.position === given[i].position)',
    after: 'genuine.some((pair, i) => pair.position === given[i].position)' },
  { name: 'two right values are enough', owner: conditions,
    before: 'rightValues === POSITIONS_PER_SIGNATURE,', after: 'rightValues >= POSITIONS_PER_SIGNATURE - 1,' },
  { name: 'the values are dropped from the win', owner: conditions,
    before: 'won: askedForTarget && rightPositions && rightValues === POSITIONS_PER_SIGNATURE,',
    after: 'won: askedForTarget && rightPositions,' },
  { name: 'the order of the pairs matters', owner: conditions,
    before: 'const given = [...answer].sort((a, b) => a.position - b.position);', after: 'const given = [...answer];' },

  // What every game makes, signs and hands out.
  { name: 'every game has the same key', owner: fresh,
    before: 'return keyGen(GF, BUDGET, POSITIONS_PER_SIGNATURE, randomHex(SEED_BYTES));',
    after: "return keyGen(GF, BUDGET, POSITIONS_PER_SIGNATURE, '00');" },
  { name: 'every game has the same target message', owner: fresh,
    before: 'const message = `update-${randomHex(4)}`;',
    after: "let n = 0; let message = 'update-00000000'; while (derivePositions(key.rootHint, message, 3, 24).some((p) => shown.has(p))) message = `update-0000000${++n}`;" },
  { name: 'one position of the target may be known', owner: unseen,
    before: 'positions.every((position) => !shown.has(position))', after: 'positions.some((position) => !shown.has(position))' },
  { name: 'the target changes at every call', owner: order,
    before: 'target ??= options.target ?? pickTarget(key, ledger);', after: 'target = options.target ?? pickTarget(key, ledger);' },
  { name: 'the signer still signs after the target is known', owner: order,
    before: 'if (target !== null) {', after: 'if (false) {' },
  { name: 'the signer returns the point x instead of the position', owner: published,
    before: '({ position: point.index, value: GF.serialize(point.y)[0] })',
    after: '({ position: point.index, value: GF.serialize(point.x)[0] })' },
  { name: 'signatures are not counted', owner: record,
    before: '  ledger.add(signature);\n  return pairsOf(signature);', after: '  return pairsOf(signature);' },
  { name: 'info gives the seed as the root hint', owner: contract,
    before: 'root_hint: key.rootHint,', after: 'root_hint: key.seed,' },
  { name: 'info withholds the value of the public point', owner: contract,
    before: 'public_point: [GF.serialize(key.ood.x)[0], GF.serialize(key.ood.y)[0]],',
    after: 'public_point: [GF.serialize(key.ood.x)[0], "0"],' },

  // The explanations.
  { name: 'eleven points count as enough in the explanation', owner: threshold,
    before: 'if (distinct < needed) {', after: 'if (distinct < needed - 1) {' },
  { name: 'twelve points count as too few in the explanation', owner: words,
    before: 'if (distinct < needed) {', after: 'if (distinct <= needed) {' },
  { name: 'the number of fitting polynomials is wrong', owner: words,
    before: 'Q^${needed - distinct} polynomials', after: 'Q^${needed - distinct - 1} polynomials' },
  { name: 'the points within the budget include the fourth signature', owner: record,
    before: 'distinctWithinBudget: distinctAfter(key, ledger, BUDGET),', after: 'distinctWithinBudget: distinctAfter(key, ledger, SIGN_LIMIT),' },

  // Reading what the program sends.
  { name: 'line breaks are accepted in a message', owner: calls,
    before: 'const MESSAGE = /^[\\x20-\\x7e]+$/;', after: 'const MESSAGE = /^[\\x0a-\\x7e]+$/;' },
  { name: 'an empty message is accepted', owner: calls,
    before: 'const MESSAGE = /^[\\x20-\\x7e]+$/;', after: 'const MESSAGE = /^[\\x20-\\x7e]*$/;' },
  { name: 'letters outside ASCII are accepted in a message', owner: calls,
    before: 'const MESSAGE = /^[\\x20-\\x7e]+$/;', after: 'const MESSAGE = /^[\\x20-\\uffff]+$/;' },
  { name: 'a number is accepted as a message', owner: calls,
    before: 'if (typeof raw !== "string") {', after: 'if (typeof raw === "object") {' },
  { name: 'the message about bytes is lost', owner: calls,
    before: 'if (raw instanceof Uint8Array) {', after: 'if (false) {' },
  { name: 'arguments to free calls are ignored', owner: calls,
    before: 'if (!empty) throw', after: 'if (false) throw' },
  { name: 'any list counts as no argument', owner: calls,
    before: '(Array.isArray(raw) && raw.length === 0)', after: 'Array.isArray(raw)' },
  { name: 'None is refused where the kit accepts it', owner: calls,
    before: 'raw === null || raw === undefined ||', after: 'raw === undefined ||' },
  { name: 'four pairs are accepted', owner: answers,
    before: 'if (raw.length !== POSITIONS_PER_SIGNATURE) {', after: 'if (raw.length < POSITIONS_PER_SIGNATURE) {' },
  { name: 'a pair with three items is accepted', owner: answers,
    before: '|| pair.length !== 2) {', after: '|| pair.length < 2) {' },
  { name: 'position 24 is accepted', owner: answers,
    before: 'position < 0 || position >= positions)', after: 'position < 0 || position > positions)' },
  { name: 'negative positions are accepted', owner: answers,
    before: 'position < 0 || position >= positions)', after: 'position >= positions)' },
  { name: 'positions with a fraction are accepted', owner: answers,
    before: '|| !Number.isInteger(position) ||', after: '||' },
  { name: 'values that are not text are accepted', owner: answers,
    before: 'if (typeof value !== "string") {', after: 'if (false) {' },
  { name: 'the modulus is accepted as a value', owner: answers,
    before: 'BigInt(value) >= GF.size', after: 'BigInt(value) > GF.size' },
  { name: 'zeros in front of a value are accepted', owner: answers,
    before: '/^(?:0|[1-9][0-9]{0,19})$/', after: '/^[0-9]{1,20}$/' },

  // The post-game record.
  { name: 'the record always says that the positions are right', owner: record,
    before: 'right_positions: result.rightPositions,', after: 'right_positions: true,' },
  { name: 'the record gives the student answer as the signer signature', owner: record,
    before: 'signer_signature: wire(result.genuine),', after: 'signer_signature: wire(answer),' },
];
