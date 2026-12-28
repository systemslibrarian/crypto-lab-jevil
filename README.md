# crypto-lab-jevil

## What It Is

This repository is a polynomial geometry demo for **Jevil**. The paper proposes
a *few-time signature* (FTS) scheme with a signing budget of `n*` per key.
[Definition 2](https://opencryptology.org/2026/1103.pdf#page=7) caps signing
queries at that budget and defines a forgery on a previously unqueried message. Its cliff target is the
coefficient vector of a random polynomial `f` of degree at most `D` over a
degree-four extension of the Goldilocks field. The browser also offers a
64-bit base-field mode. Each signature reveals `K` hash-derived evaluations of `f`
(the HORS "hash to obtain a random subset" idea), and the public key ships one
free out-of-domain evaluation. The paper makes a hard signing budget carry an
observable consequence. Once `D+1` distinct evaluations are known, they
uniquely determine the polynomial. The comparison chart shows gradual
reuse exposure under repeated use of one HORS key. The curve bounds the chance
that one fresh hash output selects only positions already revealed, using
independent uniform positions. HORS also relies on one-wayness for unrevealed
values ([Reyzin and Reyzin §3](https://www.cs.bu.edu/~reyzin/papers/one-time-sigs.pdf#page=5)).
SLH-DSA uses part of the
message digest to select a FORS key, so the chart does not estimate SLH-DSA
security across signatures ([FIPS 205 §9](https://doi.org/10.6028/NIST.FIPS.205)). The paper gives an `O(D²)` interpolation
bound. The demo uses a cubic-time implementation that expands each basis
polynomial separately.
In the full paper, `f` alone is not yet a signing key: Corollary 1 also invokes
the zk-WHIR knowledge extractor to recover the commitment randomness needed to
rebuild signing state. This repo omits that proof system and demonstrates the
polynomial cliff only.
The proposal targets **post-quantum** security and is **transparent** (no
trusted setup). [Section 6.4 of the Jevil preprint](https://opencryptology.org/2026/1103.pdf#page=25)
analyzes the quantum commitment and query assumptions separately from the
classical estimate. Its 128-bit quantum target uses different parameters and
depends on conjectural quantum soundness for zk-WHIR. The browser illustrates the
cliff geometry using its own point sets and encoding (see [`KNOWN-GAPS.md`](./KNOWN-GAPS.md)).

In the **Challenge**, students write the attack themselves in Python. They collect points from a
demo signer that signs one message too many, calculate its polynomial, and sign a new message.

## Research status

The December 2026 [Feussner preprint, §7.4](https://opencryptology.org/2026/3284.pdf#page=21), reports recovery of equivalent signing state within the stated query budget for the profile it studied. The paper reports no independent human technical verification. The original pre-cliff security claim is disputed for that profile. The classroom calculation still demonstrates the distinct-point interpolation threshold.

## Where the Idea Could Fit

Jevil is a **recent preprint**, not a standardized or broadly audited production
signature scheme, and this repo omits its load-bearing zk-WHIR commitment. Read
the following as *proposed* applications of the cliff idea, not as deployment
advice. As §8 of the paper explains, the signer still has to stop at the cap.

- **Firmware vendors capping signed releases per key** — the budget `n*` is the
  usage limit, and the cliff makes reaching the recovery threshold observable.
- **Per-tenure attestation budgets** — an authority allowed to attest exactly
  `n*` times must stop at that cap. An additional signature can make the
  polynomial recoverable when it supplies enough distinct points.
- **Ephemeral session signers** — a short-lived signer with a policy that
  stops signing when its budget is exhausted.
- **Audit-budgeted credentials** — where the *signer*, not the verifier, should
  bear the cost of breaking the cap; oversigning fails loudly and against the
  signer.
- **For production signing**, use a standard scheme such as ML-DSA (Dilithium) or SLH-DSA (SPHINCS+). In the classroom,
  Jevil's cliff concerns the number of distinct evaluations. The earliest
  worst-case threshold is signature `n*+1`.

## Live Demo

**[systemslibrarian.github.io/crypto-lab-jevil](https://systemslibrarian.github.io/crypto-lab-jevil/)**

Generate a key, then either **Sign (honest)** a message or **Grind toward
cliff** — the adversarial mode that packs the public ledger with disjoint
points as fast as possible. Watch the distinct-point meter climb and, the
instant it reaches `D+1`, see the secret polynomial reconstructed live from public data
with an exact-match check. Below the cliff the page states, exactly, how many
polynomials of degree at most `D` still fit the revealed evaluations — `|F|^(D+1−m)`, which
is a finite count over the selected field. Signing the same message again with the same demo key repeats the same evaluations and leaves that count unchanged. Note the
scope: that statement is about the *evaluation equations*. The demo hashes the UTF-8 text
shown in the message field, including spaces and line breaks. The browser normalizes line
endings to LF, and an empty field supplies zero message bytes. Enter signs and Shift+Enter
adds a line break. The ledger and signing summary show the text and its UTF-8 byte count. The demo key also
publishes a coefficient fingerprint for checking a reconstructed vector.
The regression uses a small synthetic seed fixture. Its result applies to that
fixture, while the browser generates 32-byte seeds.
The paper uses a separate polynomial commitment and proof layer to enforce the
degree bound. See [`KNOWN-GAPS.md`](./KNOWN-GAPS.md). This is a *signature* demo (no encrypt/decrypt); the
controls are the budget `n*`, the positions-per-signature `K`, the **field**
(64-bit base field or a `F(q₀⁴) ≈ 2²⁵⁶` extension in the demo's own basis), and the **signer**
(honest, or a malicious uncommitted higher-degree key that moves the cliff by one
point — showing what the zk-WHIR commitment prevents).

The classroom domain uses the first `T` powers of one base-field generator,
also embedded in the quartic mode. The paper instead specifies a multiplicative
subgroup of exact order `T`; the classroom position set need not form a subgroup.
All selector combinations are classroom configurations, including those with
`K = 16` and a power of two for `n*+1`. If key generation fails, the page
identifies any retained key and ledger as the previous result.

**Export public recovery transcript** saves the parameters, the out-of-domain
evaluation, the deduplicated revealed points, and a fingerprint of the
coefficients. The file omits the seed and coefficient list. For a demo polynomial
of degree at most `D`, a transcript with `D+1` distinct evaluations nevertheless
discloses that polynomial. A transcript below the threshold leaves multiple
polynomials consistent with its evaluations. The checker reports which case
applies:

```bash
# internal consistency only — the fingerprint compared against is IN the file
npm run verify path/to/jevil-transcript.json

# anchored — the fingerprint comes from the key panel, not from the file
npm run verify path/to/jevil-transcript.json --expected-fingerprint <64 hex>
```

**These two results say different things, and the CLI labels them differently.**

- `~ INTERNALLY CONSISTENT` means the supplied points interpolate to a key whose
  hash equals the fingerprint stored *in that same file*. A consistent file
  from a different key can pass the same check. Identifying a specific key
  requires an independently trusted fingerprint.
- `✓ COEFFICIENT FINGERPRINT MATCH` means every evaluation fits the reconstructed
  polynomial and its coefficient hash matches `--expected-fingerprint`. Treat
  that value as an anchor only if you obtained it from a trusted source. The
  check covers polynomial evaluations and the coefficient vector. Signature
  verification is outside its scope.

A malicious/over-degree transcript, a tampered point, or any of seventeen
malformed-field cases is refused with a structured code (`BAD_PARAMS`,
`BAD_OOD`, `FINGERPRINT_MISMATCH`, `ANCHOR_MISMATCH`, …).

The file records evaluation evidence. At the threshold, those evaluations are
sufficient to reconstruct the demo polynomial. The transcript does not record
which messages were signed, how many signing operations produced the points, or
which points belonged to each signature.

## Challenge: Forge With One Signature Too Many

The [Challenge panel](https://systemslibrarian.github.io/crypto-lab-jevil/#challenge) lets
students write and run Python in the page. It has one exercise, at intermediate level. It uses the
page's default settings: `n* = 3`, `K = 3`, the base field and an honest key. So the polynomial has
degree at most 11, there are 24 positions, and 12 distinct points determine the polynomial.

| Call | What the program receives |
| --- | --- |
| `oracle.info()` | the root hint, which is needed to calculate positions, and the public out-of-domain point |
| `oracle.sign(message)` | the three `[position, value]` pairs of a message that the student chooses, at most 4 times |
| `oracle.target()` | the target message. The signer signs nothing after this call |

The signer's budget is 3 signatures, but the signer makes a mistake and gives 4. The program
`forge(oracle)` returns three `[position, value]` pairs for the target message. No signature has
shown any of the target's three positions, so a copied value cannot help. Every game makes a new
polynomial and a new target message. A game is won only when all of these are true:

1. The program asked for the target message.
2. The three positions are the ones that the target message needs.
3. The three values are the values of the secret polynomial at these positions.

This lab has no public signature check, because it leaves out the proof system of the full scheme.
The game therefore compares the answer with the output of the lab's own `sign()` function.

Predicted results, calculated from theory and not from running the programs:

| Program | Distinct points | Predicted success |
| --- | --- | --- |
| Four messages with 12 different positions (the worked solution) | 13 | 100% |
| Four messages chosen without looking at their positions | 4 to 13 | 79530675/259108432, about 31% |
| The worked solution with only 3 signatures | 10 | 0%: about 2^128 polynomials still fit |
| The starter, which answers 0 for every value | 4 | 0% |

The third row is a signer that respects its budget. It shows only that this attack needs more
points. It says nothing about the security of the full scheme (see
[Research status](#research-status)).

The page counts wins over 10 to 20 fresh games and shows the success rate with a 95% interval. An
exception, a wrong return type or a timeout stops the run as an error and is never counted as a win.
Keys, signatures and point counts come from the same code as the exhibits, in `src/jevil.ts`. The
rules of the game are in `src/challenge/past-budget.ts`. Python runs in the browser with Pyodide,
which is served from this site and is loaded only after the first run.

The panel also offers `jevil-python-kit.zip`, made from the folder [`python/`](./python/). It plays
the same game on the student's own computer with Python 3.10 or newer and nothing else to install.
Run only your own or trusted Python files. The native runner executes them with your local
account’s permissions.

## What Can Go Wrong

- **The threshold counts distinct evaluations.** Going beyond `n*` leaves the paper’s signing allowance. In this model the polynomial becomes unique at `D+1` distinct points, so repeated coordinates can leave the threshold unmet after the budget has been passed. Full Jevil’s extractor also recovers commitment state under the paper’s assumptions.
- **The geometry is a threshold.** Below it, multiple polynomials fit the evaluation equations. The number of candidates alone gives no security guarantee for the full scheme.
- **Misconfigured `K` and `D` blow the cap early.** The larger `K` is relative to `D`, the fewer signatures it takes to accumulate `D+1` distinct points, so a bad parameter choice exhausts the budget faster than expected.
- **Without the commitment binding, the cliff can be moved.** A malicious signer using an uncommitted higher-degree key escapes recovery at the advertised `D+1` points. The key is not safe: it has one more coefficient, so `D+2` distinct points expose it, and the page checks for that. This repo shows that geometry but does not implement the full zk-WHIR commitment that prevents it (see `KNOWN-GAPS.md`).
- **"Few" must actually be enforced.** Reusing one key across contexts, or losing track of the count, can quietly cross the threshold and leak the key.

## Real-World Usage

- SLH-DSA ([FIPS 205 §3](https://doi.org/10.6028/NIST.FIPS.205)) standardizes a stateless hash-based signature using the few-time FORS component. HORS serves as the research comparison in this lesson.
- [MUM-HORS](https://doi.org/10.1016/j.iot.2025.101694) illustrates a different trade-off. The proposal stores precomputed public keys at the verifier, tracks key use with a bitmap, and requires synchronization between signer and verifier. Section 5 and Table 2 compare signature sizes and verifier storage for specific configurations.
- Hash-based signatures rest only on the security of hash functions, with no number-theoretic assumption for a quantum computer to break, which is why they anchor conservative PQ signature standards.
- The [Jevil preprint’s introduction](https://opencryptology.org/2026/1103.pdf#page=2) motivates the research with firmware-release budgets, attestation limits and ephemeral signers. Production usage controls still need to enforce the policy, and relying parties need a response if the signing key is exposed.
- The Goldilocks field (`2⁶⁴ − 2³² + 1`) used here is common in modern hash-based and STARK-friendly constructions because its arithmetic is fast.

## How to Run Locally

```bash
git clone https://github.com/systemslibrarian/crypto-lab-jevil
cd crypto-lab-jevil
npm install
npm run dev
```

## Testing

```bash
npm test          # crypto-core faithfulness proof (both fields + malicious mode)
npm run test:e2e  # browser regression suite: the page's numbers vs each other
npm run test:a11y # Playwright: WCAG 2.1 AA (axe-core) + the functional claims gate
npm run build     # produce the static site
```

`test:a11y` runs everything in `e2e/`: the axe scan in both themes, and
`e2e/claims.spec.ts`, which pins the states a single-run harness never reaches —
an export verdict left describing a ledger that has since advanced, and key
selectors moved without pressing **Generate key**.

The Challenge adds these checks:

```bash
npm run test:python               # the Python kit
npm run test:challenge-mutations  # proves that the Challenge tests notice a broken rule
```

- **12 unit tests** for the rules of the Challenge. They use Vitest and run as part of `npm test`,
  after the core checks.
- **19 tests for the Python kit**, which has its own separate Python version of the demo key and the
  signatures. They also run as part of `npm test`.
- **14 browser tests** in `e2e/challenge.spec.ts`. They run real Python in the page. `e2e/gate.ts`
  also checks the panel after a finished run and after an error for accessibility problems.
- **45 deliberate mistakes** in the rules of the Challenge, applied one at a time. Each one changes
  the production build and makes a named test fail. The measured hashes are in
  `mutation-evidence-challenge.json`.

`python/fixtures/past-budget.json` holds a key, signatures and target messages that the page and the
kit must both reproduce. They were calculated with the OpenSSL command line and GNU bc, not with
this lab's code.

CI runs the core test, the build, and the e2e suite on every push
(`.github/workflows/verify.yml`) and deploys to GitHub Pages
(`deploy.yml`).

## Further reading

<!-- BEGIN GENERATED FURTHER READING -->

The research papers and specifications behind this lab: where each construction comes from, the attacks and analyses that test it, and the standards it follows. Each note says what that source adds to this lab.

- **Original HORS paper.** Leonid Reyzin and Natan Reyzin. Better than BiBa: Short One-Time Signatures with Fast Signing and Verifying. Information Security and Privacy (ACISP), 2002. [doi:10.1007/3-540-45450-0_11](https://doi.org/10.1007/3-540-45450-0_11). Proposes a one-time signature with short signatures and fast signing and verifying that improves on Perrig's BiBa; it is the HORS paper behind the lab's K hash-selected positions per signature and the comparison chart's reuse curve.
- **Original threshold secret-sharing paper.** Adi Shamir. How to Share a Secret. Communications of the ACM 22(11), 1979. [doi:10.1145/359168.359176](https://doi.org/10.1145/359168.359176). Shows how to split a secret so that any k pieces rebuild it while k − 1 pieces reveal nothing about it; the lab's cliff is the rebuilding side of such a threshold, since D+1 distinct evaluations fix the polynomial, and the Challenge's forgery is that rebuilding step.
- **Few-time signatures under adaptive chosen-message attack.** Josef Pieprzyk, Huaxiong Wang and Chaoping Xing. Multiple-Time Signature Schemes against Adaptive Chosen Message Attacks. Selected Areas in Cryptography (SAC), 2004. [doi:10.1007/978-3-540-24654-1_7](https://doi.org/10.1007/978-3-540-24654-1_7). Describes multiple-time signatures, which may sign only a predetermined number of messages, and builds one from one-way functions and cover-free families that stays secure against adaptive chosen-message attacks, in which the attacker chooses the messages to be signed, as the grind mode and the Challenge program do.
- **Subset resilience, the property behind HORS reuse.** Quan Yuan, Mehdi Tibouchi and Masayuki Abe. On subset-resilient hash function families. Designs, Codes and Cryptography 90(3), 2022. [doi:10.1007/s10623-022-01008-4](https://doi.org/10.1007/s10623-022-01008-4). Analyzes subset resilience, the property HORS first required: it must be hard to find r messages and one more, different message whose hash-selected subset is covered by the union of theirs, the event that the comparison chart's HORS curve bounds; the paper also gives a generic quantum attack on the property.
- **Original SPHINCS+ and FORS paper.** Daniel J. Bernstein, Andreas Hülsing, Stefan Kölbl, Ruben Niederhagen, Joost Rijneveld and Peter Schwabe. The SPHINCS+ Signature Framework. ACM Conference on Computer and Communications Security (CCS), 2019. [doi:10.1145/3319535.3363229](https://doi.org/10.1145/3319535.3363229). Introduces the stateless hash-based signature framework SPHINCS+ and its new few-time signature FORS, with a security reduction from which its parameters are derived; SLH-DSA, the standard that the lab compares with Jevil, is built on it.
- **SLH-DSA comparison standard.** National Institute of Standards and Technology (US). Stateless Hash-Based Digital Signature Standard. FIPS 205, NIST, 2024. [doi:10.6028/NIST.FIPS.205](https://doi.org/10.6028/NIST.FIPS.205). The defining stateless hash-based signature standard for the separate signature-family comparison.

<!-- END GENERATED FURTHER READING -->

The page and this list share `src/reading.json`. Run `npm run reading:write` in the application directory after editing it; the build runs `npm run reading:check`. [The verification record](docs/doi-verification.json) records bibliographic metadata and editions. Existing cryptographic code and dated research claims are unchanged.

## Related demos

<!-- BEGIN GENERATED RELATED DEMOS -->

- [SPHINCS+ Ledger](https://systemslibrarian.github.io/crypto-lab-sphincs-ledger/)
- [LMS Ledger](https://systemslibrarian.github.io/crypto-lab-lms-ledger/)
- [LMS/XMSS](https://systemslibrarian.github.io/crypto-lab-lms-xmss/)
- [MPCitH Sign](https://systemslibrarian.github.io/crypto-lab-mpcith-sign/)
- [Dilithium Seal](https://systemslibrarian.github.io/crypto-lab-dilithium-seal/)
- [RSA Forge](https://systemslibrarian.github.io/crypto-lab-rsa-forge/)

<!-- END GENERATED RELATED DEMOS -->

---

*Part of the [Crypto Lab](https://crypto-lab.systemslibrarian.dev/) suite.*

*"So whether you eat or drink or whatever you do, do it all for the glory of God." — 1 Corinthians 10:31*
