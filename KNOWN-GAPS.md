# KNOWN-GAPS.md — what's faithful, what's illustrative

This demo exists to make **one idea** tangible: Jevil's *catastrophic cliff*.
From the revealed evaluations alone, fewer than `D+1` distinct points leave a
degree-`D` polynomial **algebraically underdetermined** — with `m` distinct
points exactly `|F|^(D+1−m)` polynomials of degree at most `D` fit, and those equations rank
every one of them equally. At `D+1` that count collapses to one answer anyone can
reconstruct. That fact is implemented for real. A working signature scheme it is
**not**.

**Scope.** The count applies to the public evaluations alone. The demo derives
its coefficients from a 32-byte seed and publishes a 256-bit coefficient
fingerprint to compare with the reconstructed vector. The fingerprint provides
a check on a candidate even before any signing operation. The automated
regression finds the expected match in a small synthetic seed fixture.
Cost and uniqueness in the full 32-byte seed space require separate evidence.
The displayed polynomial count concerns only the evaluation equations. The paper separately
uses a polynomial commitment and proof layer to enforce the degree bound.
The resulting three states have different meanings:

| state | means |
|---|---|
| **algebraically underdetermined** | fewer than `D+1` evaluations; `\|F\|^(D+1−m)` polynomials fit the equations |
| **computationally protected** | what the commitment and hash assumptions buy — the *scheme's* actual pre-cliff security |
| **catastrophically recovered** | `D+1` distinct evaluations; one polynomial, reconstructible by anyone |

Source: N. Kobeissi, *"Jevil: A Catastrophic-Failure-by-Design Signature
Scheme"*, Cryptology ePrint Archive Paper 2026/1103,
<https://eprint.iacr.org/2026/1103>.

> **This demo is for understanding the catastrophic-cliff idea, not for any real
> signing. Do not use it to protect anything.**

---

## Exact algebra and demo protocol

- **Finite-field arithmetic** over the Goldilocks prime `q₀ = 2⁶⁴ − 2³² + 1`
  (paper §3.3). Every `add/sub/mul/pow/inv/div` is real `BigInt` modular
  arithmetic. Inversion is Fermat `a^(q₀−2)`. (`src/field.ts`)
- **Base and quartic field arithmetic.** The demo runs
  over a pluggable `Field<T>`, with two implementations: the legible 64-bit base
  field `F_{q₀}`, and the quartic extension `F_{q₀⁴} ≈ 2²⁵⁶`. The demo
  uses the `u⁴ = 7` basis and decimal coordinate strings. The paper specifies
  a quadratic tower and canonical binary wire encoding. The two field
  implementations demonstrate the same interpolation property. (`src/ff.ts`)
- **Illustrative SHAKE256 derivation.** The demo uses `@noble/hashes` and
  paper-inspired tags with demo-specific input packing and sampling. Its
  encodings do not implement the paper's random-oracle instantiation. The
  manifest allows the `^2.4.0` version range. The committed lockfile selects
  `2.4.0`, which is what the Pages build installs with `npm ci`. The Cure53
  audit cited in the [upstream README](https://github.com/paulmillr/noble-hashes#security)
  covered version `1.0.0` in January 2022, so the `2.4.0` this lab ships is
  not covered by that audit.
  (`src/hash.ts`, paper §3.4)
- **The recovered cliff object is the polynomial.** The demo treats the
  coefficient vector of a random polynomial `f` of degree at most `D`, with
  `M = (n*+1)·K` coefficients and `D = M−1`, as its secret object. In the paper,
  `sk` is the 32-byte seed and recovering `f` alone does not produce accepted
  zk-WHIR proofs. Corollary 1 additionally uses the knowledge extractor to
  recover `(c, rzk)` and rebuild the commitment state. This repo omits that
  layer, so its exact-match verdict proves polynomial recovery, not a complete
  full-scheme signing-key extraction. (`src/jevil.ts`, `src/hash.ts`)
- **Hash-derived positions.** Each signature reveals `K` evaluations of `f` at
  positions `xₜ = g^{iₜ}`. The browser uses the first `T` powers of the
  base-field generator, embedded unchanged in quartic mode. These give
  distinct classroom coordinates. The paper specifies an exact-order-`T`
  multiplicative subgroup and its own derivation of the indices. See
  [Jevil, §4.3, p. 18](https://opencryptology.org/2026/1103.pdf#page=18). (`src/ff.ts`, `src/jevil.ts`, `src/hash.ts`)
- **The out-of-domain freebie.** The public key ships one free pair `(z, f(z))`
  baked in at KeyGen (paper Construction 1, step 4). It is a genuine extra point
  on `f` and it really does count toward the cliff. (`src/jevil.ts: keyGen`)
- **The accumulating distinct-point ledger.** Only *distinct* `x` advance the
  cliff; an honest signer may revisit a position and that duplicate does nothing
  (paper §5.2–5.3). (`src/lagrange.ts: dedupeByX`, `src/jevil.ts: Ledger`)
- **Exact finite-field interpolation.** At `D+1` distinct points we interpolate
  the unique polynomial. Expanding each Lagrange basis separately takes
  `O(D³)` field operations here. The paper gives an `O(D²)` bound for
  interpolation (Theorems 1 and 2).
  (`src/lagrange.ts: interpolateCoeffs`)
- **Verified exactness.** After recovery we check the reconstructed coefficient
  vector equals the *true* secret element-by-element. The "EXACT MATCH" verdict
  is that check, computed live — not a scripted reveal.
  (`src/jevil.ts: checkCliff`, `scripts/core.test.ts`)
- **Both timings.** Honest signing (positions are whatever the message hashes
  to) and the adversarial **disjoint-position grind** that packs `K` fresh
  points per signature and hits the cliff in exactly `ceil(M/K) = n*+1`
  signatures (paper §5.2). (`src/jevil.ts: findDisjointMessage`)

- **Recovery transcript and coefficient fingerprint.** The JSON export contains
  parameters, the out-of-domain evaluation, revealed evaluations and a coefficient
  fingerprint. It omits the seed and coefficient vector. For a polynomial of
  degree at most `D`, the evaluations disclose the polynomial once `D+1` distinct
  points are available. The public out-of-domain point means one fewer distinct
  in-domain point is needed, including when some positions repeat. The offline
  checker tests polynomial and fingerprint consistency. Signature verification
  is outside its scope. (`src/jevil.ts: exportTranscript/verifyTranscript`,
  `scripts/verify.ts`)

You can re-run the faithfulness proof: `npm test` builds a random degree-`D`
polynomial, samples points at `g^i`, and confirms `D+1` points recover `f`
exactly while `D` points do not — at the demo defaults *and* the real smallest
spec `n*=1, K=16 → D=31`.

---

## Illustrative / out of scope (and why it matters)

- **No zk-WHIR polynomial commitment — the load-bearing omission.** In the real
  scheme a polynomial commitment with degree-binding is what makes the cliff
  *binding on a malicious signer* (paper §6.1, "cap-binding"): a cheating signer
  cannot commit to a higher-degree polynomial to buy extra signatures. We do
  **not** implement WHIR (a research-grade hash-based commitment). Instead the
  **malicious-signer mode** *demonstrates what its absence allows*: select
  "malicious" and the signer secretly uses a degree-`(D+1)` key, so at the
  advertised cliff (`D+1` points) the interpolated degree-`D` polynomial is the
  *wrong* one. That moves the cliff by one point; it does not remove it. The real
  key needs `D+2` distinct points. Once they are public, the page interpolates at
  the real degree and checks the result against the published coefficient
  fingerprint. A pure grind to signature `n*+1` always publishes `D+2` points.
  The commitment is exactly what forbids the hidden extra degree.
  (`src/jevil.ts` `degreeBoost`, `checkCliff`.)
  The coefficient fingerprint lets the classroom checker compare a reconstructed
  coefficient vector against an expected digest. It supplies no proof that an
  evaluation is consistent with the advertised degree. The full scheme’s
  polynomial commitment and proof handle that check.
- **Poseidon2 inside the (absent) commitment.** The paper also uses an
  arithmetization-friendly hash inside the commitment layer; with no commitment
  implemented, that hash has nothing to do here. No tag-padding / length-encoding
  details of `H_xof` are modeled either.
- **The soft-vs-sharp chart uses the classic HORS bound.** Panel 06 plots the
  illustrative classical upper bound `min(1, (r·K / T)^K)` after `r` signatures
  from one HORS key, using the demo’s live `K` and `T = 2M`. The Jevil line
  sketches the paper’s full construction. Its reference configuration
  uses `T = 2^30` at `n* = 1023` and `K = 16` (paper §7.3). The chart does not
  estimate the security of FORS within SLH-DSA across signatures. The
  Jevil line at the axis depicts the original paper’s claimed pre-cliff shape.
  The December 2026 [Feussner preprint, §7.4](https://opencryptology.org/2026/3284.pdf#page=21),
  disputes that security claim for its studied profile. The HORS curve is evaluated
  at the demo’s small `T`. Neither line measures a forgery probability for this demo.
- **The plot is a real-number geometric illustration.** Over Goldilocks,
  plotting `f(g^i)` does not produce a smooth curve. So Panel 03 renders the
  cliff geometry in real-number coordinate space: the degree `D` and the
  revealed-point count are driven by live scheme state, the alternative curves
  are genuine real-number interpolants through the revealed points,
  and the collapse to one curve at `D+1` is real — but the *values* are a
  legible illustration, not the Goldilocks field elements. The **binding**
  recovery proof (recovered `f` == true `f`) in Panel 04 uses the real field.
- **Default parameters are tiny for visibility.** `n* ∈ {1..7}` and
  `K ∈ {2,3,4}` keep the point count legible; `K = 16` (the paper's parameter
  value, `D = 31`+) is available via the selector but makes the plot/table dense.
  `K = 16` alone does not make a configuration secure — the same screen still
  offers the 64-bit base field, budgets the paper does not sanction, and no
  zk-WHIR commitment — so the selector no longer calls it "security grade". The
  paper restricts `n*` so that `n*+1` is a power of two (`{1,3,7,15,…}`); we
  relax that. We don't claim a specific bit-security level for any UI choice.
- **Modulo bias in demo sampling.** The demo reduces 128-bit SHAKE chunks
  modulo `q₀` and takes position residues modulo its small domain size `T`.
  The remainder varies with the control settings. For example, `q₀ mod 8 = 1`
  and `q₀ mod 18 = 13`. Even a uniform input over `[0,q₀)` would give the
  first `q₀ mod T` buckets one extra preimage. The full paper specifies
  its own rejection sampler. These counts do not estimate scheme security.
- **The exported transcript is a *recovery* transcript, not a signature ledger.**
  It carries deduplicated points, so it proves the included public points suffice
  to reconstruct a polynomial matching a fingerprint. It does not carry which
  messages were signed, how the positions were derived, how many signing
  operations produced the points, which points belonged to which signature, or
  that any of them came from accepted signatures.
- **A transcript that verifies with no `--expected-fingerprint` proves only
  internal consistency.** The fingerprint it checks against lives in the same
  file. Measured: a transcript exported from a completely different key passes
  the unanchored check identically. Supplying `--expected-fingerprint` from a trusted
  source checks the coefficient vector against that expected digest. The match
  leaves signer identity, signature validity and ledger history unverified.
- **No signature serialization.** Real Jevil signatures are ~40 KB–500 KB
  (commitment openings); we keep evaluations as field elements in memory.
- **No formal security machinery.** The demo omits the proof system and has no
  existential-unforgeability guarantee. The original preprint's roughly
  124-bit classical estimate applies to its full construction under its stated
  assumptions. See the [Research status section](./README.md#research-status)
  for the subsequent dispute and its scope.

---

## File map

| File | Role |
|------|------|
| `src/field.ts` | Goldilocks base-field arithmetic (faithful) |
| `src/ff.ts` | Pluggable `Field<T>`: base `F_{q₀}` + quartic tower `F_{q₀⁴}` (faithful) |
| `src/lagrange.ts` | Exact distinct-point accounting and `O(D³)` interpolation |
| `src/hash.ts` | SHAKE256 with demo-specific coefficient, OOD and position derivation |
| `src/jevil.ts` | Demo point ledger, cliff verdict and classroom transcript format |
| `src/plot.ts` | SVG cliff plot (illustrative geometry) |
| `src/compare.ts` | Soft-vs-sharp chart, HORS bound (illustrative) |
| `src/main.ts` | UI wiring |
| `scripts/core.test.ts` | Faithfulness proof over both fields (`npm test`) |
| `scripts/verify.ts` | Standalone transcript verifier (`npm run verify`) |
| `scripts/e2e.test.mjs` | Browser regression suite (`npm run test:e2e`) |
