# KNOWN-GAPS.md — what's faithful, what's illustrative

This demo exists to make **one idea** tangible: Jevil's *catastrophic cliff*.
From the revealed evaluations alone, fewer than `D+1` distinct points leave a
degree-`D` polynomial **algebraically underdetermined** — with `m` distinct
points exactly `|F|^(D+1−m)` polynomials of degree at most `D` fit, and those equations rank
every one of them equally. At `D+1` that count collapses to one answer anyone can
reconstruct. That fact is implemented for real. A working signature scheme it is
**not**.

**Scope, precisely — this file used to say "information-theoretically hidden"
without one.** That phrase is true of the *evaluation equations*. It is not true
of this implementation's whole public key, which also publishes a 256-bit binding
fingerprint of the coefficient vector and derives those coefficients
deterministically from a seed. An adversary with unbounded computing power can
enumerate the seed space and test each candidate against the published
fingerprint. Verified in this repo's own engine: with **zero** signatures issued
and **zero** points revealed, a brute-force search over the seed space recovered
the exact key using only the public fingerprint. The demo's seed is now 32 bytes
(it was 8, i.e. a 2^64 key space); unbounded means unbounded either way. Use
three distinct words:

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
  library is pinned `^2.4.0`, which is later than its one independent audit —
  the upstream README records it "at version 1.0.0, in Jan 2022, independently, by [Cure53]" —
  so the version this lab actually ships is not covered by that audit.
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
  *wrong* one and the key stays hidden — the cheater oversigns with impunity.
  The commitment is exactly what forbids this. (`src/jevil.ts` `degreeBoost`.)
  We *do* publish a binding hash commitment (the key fingerprint, above), and the
  verifier uses it to **detect** a recovered key that doesn't match — but a hash
  commitment only binds the coefficient vector; it cannot prove an evaluation is
  consistent with a degree-`D` polynomial without revealing the key. That
  succinct, zero-knowledge evaluation-binding is what WHIR provides and what this
  demo does not implement.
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
  `~2^-124` floor below the cliff is asserted, not drawn to scale — the Jevil
  line sits **on** the axis because `2^-124` is negligible, not zero, and nothing
  smaller than a pixel is visible on a linear axis. The two lines are also not on
  comparable footings: the soft curve is evaluated at the demo's tiny `T` while
  the Jevil line reports the paper's claim for its full construction. Neither is a
  measurement of this demo, and the legend says so.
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
  the unanchored check identically. Supplying `--expected-fingerprint` from an
  independent source is what turns the result into a statement about provenance,
  and the CLI and the page now label the two outcomes differently.
- **No signature serialization.** Real Jevil signatures are ~40 KB–500 KB
  (commitment openings); we keep evaluations as field elements in memory.
- **No formal security machinery.** No EUF-CMA hardness argument, no
  Fiat–Shamir batching, no Merkle multiproofs, no proof of the `~124-bit`
  existential-unforgeability bound for signatures `1..n*` (we assert it, the
  paper proves it).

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
