// src/main.ts — Jevil demo UI.
//
// All cryptography runs in-browser over the real Goldilocks field. The cliff,
// the recovery, and the "EXACT MATCH" verdict are computed live from public
// ledger data via Lagrange interpolation — nothing here is pre-baked.

import "./style.css";
import { GF, GF4, type Field } from "./ff";
import {
  keyGen,
  sign,
  Ledger,
  checkCliff,
  findDisjointMessage,
  exportTranscript,
  verifyTranscript,
  SEED_BYTES,
  type JevilKey,
  type CliffStatus,
} from "./jevil";
import { formatCount } from "./lagrange";
import { renderPlot } from "./plot";
import { renderCompare, softProb } from "./compare";
import { mountJevilChallenge } from "./student-challenge";
import { furtherReadingHtml, relatedDemosHtml } from "./further-reading";

// ---------------------------------------------------------------- state ----
// Field elements are bigint (base) or bigint[4] (tower); the UI is field-
// agnostic and reads ops/formatting off key.field, so `any` is used here.
let key: JevilKey<any> | null = null;
let ledger: Ledger<any> | null = null;
let grindNonce = 0;

// The export panel reports on ONE ledger state — "reconstructed from N public
// points", or "insufficient points: a of b". Sign again and that sentence
// describes a ledger that no longer exists: exporting below the cliff and then
// grinding to it left "Not verified: insufficient points" sitting under
// "Secret recovered — EXACT MATCH". `update()` stamps the live ledger and
// retires the export line the moment the two diverge.
let ledgerStamp = "";
let exportStamp: string | null = null;

// Serialize async handlers. Each sign/grind/generate reads the ledger, awaits a
// hash, then mutates — so two overlapping runs (e.g. a fast double-click) would
// both read the same signature number and `usedX` before either commits,
// producing duplicate signatures and wrong fresh counts. This drops re-entrant
// calls while one is in flight.
let busy = false;
function guard(fn: () => Promise<void>): () => void {
  return () => {
    if (busy) return;
    busy = true;
    void fn().finally(() => {
      busy = false;
    });
  };
}

const $ = <T extends HTMLElement = HTMLElement>(sel: string) =>
  document.querySelector(sel) as T;

function randomSeed(): string {
  const buf = new Uint8Array(SEED_BYTES);
  crypto.getRandomValues(buf);
  return Array.from(buf)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function seedToNum(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// ----------------------------------------------------------- rendering ----
function shell(): string {
  return `
  <main class="panels" id="main-content" tabindex="-1">
  <header class="cl-hero">
    <div class="cl-hero-main">
      <h1 class="cl-hero-title">Jevil</h1>
      <p class="cl-hero-sub">Few-time signatures · polynomial evaluation · Goldilocks field</p>
      <p class="cl-hero-desc">This geometry demo shows how distinct evaluations determine a polynomial of degree at most D. The paper's complete signature scheme adds degree binding and proofs that this lesson omits.</p>
    </div>
    <aside class="cl-hero-why" aria-label="Why it matters">
      <span class="cl-hero-why-label">WHY IT MATTERS</span>
      <p class="cl-hero-why-text">The original paper (a preprint) claims about 124-bit classical security through <code>n*</code> for its full construction. Later research challenges that claim for a specified profile. The classroom models the polynomial threshold.</p>
    </aside>
  </header>
  <aside class="challenge-callout" aria-label="Student challenge"><a href="#challenge">🎯 Challenge — write your own attack in Python and measure it →</a></aside>
  <nav class="exhibit-strip" aria-label="Exhibits">
    <ol role="list">
      <li><a class="exhibit-strip-item" href="#panel-key"><span class="exhibit-strip-num" aria-hidden="true">01</span> Generate a key</a></li>
      <li><a class="exhibit-strip-item" href="#panel-sign"><span class="exhibit-strip-num" aria-hidden="true">02</span> Sign messages</a></li>
      <li><a class="exhibit-strip-item" href="#panel-cliff"><span class="exhibit-strip-num" aria-hidden="true">03</span> The cliff</a></li>
      <li><a class="exhibit-strip-item" href="#panel-recover"><span class="exhibit-strip-num" aria-hidden="true">04</span> Secret recovered</a></li>
      <li><a class="exhibit-strip-item" href="#panel-ledger"><span class="exhibit-strip-num" aria-hidden="true">05</span> Public ledger</a></li>
      <li><a class="exhibit-strip-item" href="#panel-compare"><span class="exhibit-strip-num" aria-hidden="true">06</span> Soft slope vs sharp cliff</a></li>
      <li><a class="exhibit-strip-item" href="#challenge"><span class="exhibit-strip-num" aria-hidden="true">07</span> Challenge</a></li>
    </ol>
  </nav>

    <section class="panel" id="research-status" aria-labelledby="research-status-title">
      <h2 id="research-status-title">Research status</h2>
      <p class="panel-intro">Feussner’s <a href="https://opencryptology.org/2026/3284.pdf#page=21">December 2026 preprint, §7.4</a>, reports recovery of equivalent signing state within Jevil’s stated query budget for the profile it studied. The paper states that the findings have had no independent human technical verification. The result challenges the original pre-cliff security estimate for that profile.</p>
      <p class="panel-intro"><code>D+1</code> distinct evaluations uniquely determine a polynomial of degree at most <code>D</code>.</p>
    </section>

    <section class="panel" id="panel-key">
      <div class="panel-head"><span class="panel-num" aria-hidden="true">01</span><h2>Generate a key</h2></div>
      <p class="panel-intro">
        This demo's secret object is the coefficient vector of a random polynomial <code>f</code> with degree at most <code>D</code>. For a nonzero polynomial, the actual degree is the largest exponent with a nonzero coefficient.
        The paper's budget <code>n*</code> sets a usage limit. The signer must still stop at the cap.
      </p>
      <div class="controls">
        <label>Budget <code>n*</code>
          <select id="sel-nstar">
            <option value="1">1</option>
            <option value="2">2 — visualization only</option>
            <option value="3" selected>3</option>
            <option value="4">4 — visualization only</option>
            <option value="5">5 — visualization only</option>
            <option value="6">6 — visualization only</option>
            <option value="7">7</option>
          </select>
        </label>
        <label>Positions / sig <code>K</code>
          <select id="sel-k">
            <option value="2">2 — Figure 1 illustration</option>
            <option value="3" selected>3 — visualization only</option>
            <option value="4">4 — visualization only</option>
            <option value="16">16 — the paper&rsquo;s parameter value</option>
          </select>
        </label>
        <label>Field
          <select id="sel-field">
            <option value="base" selected>base — 64-bit algebra demo</option>
            <option value="tower">tower — F(q₀⁴) in the demo basis</option>
          </select>
        </label>
        <label>Signer
          <select id="sel-signer">
            <option value="honest" selected>honest</option>
            <option value="malicious">malicious (uncommitted)</option>
          </select>
        </label>
        <button id="btn-gen" class="btn btn-primary">Generate key</button>
      </div>
      <p id="param-pending" class="note pending hidden" role="status" aria-live="polite"></p>
      <p id="key-generation-status" class="hint" role="status"></p>
      <p class="note">
        &#9432; <strong>Small params for visual clarity.</strong> Tiny
        <code>n*</code>/<code>K</code> keep the point count legible;
        <code>K=16</code> matches one parameter from the paper. The paper’s conditional security analysis
        also relies on its full parameter set, zk-WHIR commitment, random-oracle encoding
        and proof system. This lesson omits those cryptographic mechanisms. <strong>Field</strong>
        swaps the 64-bit base field for a degree-4 extension
        <code>F(q₀⁴) ≈ 2²⁵⁶</code>. The demo uses its own field basis and encoding.
        <strong>Malicious</strong> models a signer the real scheme's zk-WHIR
        commitment would forbid — see what its absence allows in panel 04.
      </p>
      <div id="key-out" class="key-out hidden"></div>
    </section>

    <section class="panel" id="panel-sign">
      <div class="panel-head"><span class="panel-num" aria-hidden="true">02</span><h2>Sign messages</h2></div>
      <p class="panel-intro">
        The controls produce point sets, without an accepted Jevil signature.
        Each demo signing action reveals <code>K</code> evaluations of <code>f</code> at
        hash-derived positions. Repeated positions leave the distinct-point count
        unchanged, so the operation count can pass <code>n*</code> before this
        classroom ledger reaches the cliff. In the full scheme, the signer must
        stop at <code>n*</code> regardless of repeats. The adversarial comparison
        illustrates the earliest possible cliff when enough new positions appear.
      </p>
      <div class="controls">
        <label class="ctrl-msg">Message to sign
          <textarea id="msg" rows="2" placeholder="a message to sign…" autocomplete="off" aria-describedby="message-scope">release v1.0</textarea>
        </label>
        <button id="btn-sign" class="btn">Sign (honest)</button>
        <button id="btn-grind" class="btn btn-danger">Grind toward cliff &#9889;</button>
      </div>
      <p class="hint" id="message-scope">The demo hashes the UTF-8 text shown in the field, including spaces and line breaks. The browser normalizes line endings to LF. An empty field supplies zero message bytes. Enter signs. Shift+Enter adds a line break.</p>
      <p id="sign-hint" class="hint" role="status" aria-live="polite"></p>
    </section>

    <section class="panel" id="panel-cliff">
      <div class="panel-head"><span class="panel-num" aria-hidden="true">03</span><h2>The cliff</h2></div>
      <p class="panel-intro">
        <strong>From the revealed evaluations alone</strong>, fewer than
        <code>D+1</code> distinct points do not determine <code>f</code>: with
        <code>m</code> distinct points, exactly
        <code>|F|<sup>D+1&minus;m</sup></code> polynomials of degree at most <code>D</code> fit
        them &mdash; a large finite number, not &ldquo;infinitely many&rdquo;; this
        is a finite field &mdash; and those equations rank every one equally. Reach
        <code>D+1</code> and that count collapses to <strong>one</strong>: the
        answer snaps from <em>underdetermined</em> to <em>certain</em> in a single
        signature. That discontinuity is the cliff.
      </p>
      <p class="note scope-note">
        &#9432; <strong>Scope.</strong> &ldquo;Underdetermined&rdquo; is a statement
        about the <em>evaluation equations</em>. The demo also publishes a
        coefficient fingerprint and derives coefficients deterministically from a seed.
        The count is for the equations alone. An adversary with unbounded computing
        power who also uses the published coefficient fingerprint can enumerate the
        seed space and test each candidate against it, so the count is not a claim
        about what the whole public key reveals. The fingerprint is a consistency
        check on a reconstructed coefficient vector. The paper uses a separate
        polynomial commitment and proof layer to enforce the degree bound.
      </p>
      <div class="meter-wrap">
        <div class="meter-labels">
          <span id="meter-label">distinct points</span>
          <span id="meter-count">&mdash; / &mdash;</span>
        </div>
        <div class="meter" id="meter" role="progressbar" aria-labelledby="meter-label"
          aria-valuemin="0" aria-valuenow="0" aria-valuetext="no key generated yet">
          <div id="meter-fill" class="meter-fill"></div>
        </div>
      </div>
      <div id="cliff-status" class="cliff-status" role="status" aria-live="polite">Generate a key to begin.</div>
      <figure class="plot-figure">
        <div id="plot" class="plot"></div>
        <figcaption class="plot-caption">
          The hollow gold dot represents the public out-of-domain point.
          Red dots represent evaluations revealed by signing. Below the cliff,
          the number of candidates of degree at most <code>D</code> is
          <span id="plot-candidates">undetermined until a key is generated</span>.
          The first <code>D+1</code> distinct points determine a unique polynomial
          within that bound. <span id="plot-degree-scope"></span>
          The curve shapes illustrate the geometry over real numbers.
          Panel 04 compares the reconstructed coefficients to the demo’s private
          coefficients. The full scheme uses a degree-binding commitment.
        </figcaption>
      </figure>
    </section>

    <section class="panel danger-panel hidden" id="panel-recover">
      <div class="panel-head"><span class="panel-num" aria-hidden="true">04</span><h2>Secret recovered</h2></div>
      <p class="panel-intro">
        The polynomial the signer believed was private, reconstructed from public
        evaluation data alone. Recovered coefficients (left) vs. the true polynomial (right),
        compared row by row — live, in your browser.
        <strong>In this stripped-down geometry demo, whoever holds <code>f</code>
        can compute the evaluation data for any message.</strong> In full Jevil,
        <code>f</code> alone is not enough to forge an accepted signature: the
        paper's Corollary&nbsp;1 also requires the zk-WHIR extractor to recover
        the commitment randomness <code>r<sub>zk</sub></code> so the commitment
        state can be rebuilt. This page omits that proof system.
      </p>
      <div id="recover-out"></div>
    </section>

    <section class="panel" id="panel-ledger">
      <div class="panel-head"><span class="panel-num" aria-hidden="true">05</span><h2>Public ledger</h2></div>
      <p class="panel-intro">
        Everything an observer sees. The OOD freebie is gold-bordered. Duplicate
        positions (same <code>x</code>) are struck through — they do not advance
        the cliff.
      </p>
      <div id="ledger-out" class="ledger-out"><p class="muted">No signatures yet.</p></div>
      <div class="export-row">
        <button id="btn-export" class="btn" aria-describedby="export-disclosure">Export public recovery transcript &amp; check</button>
        <p class="export-hint">
          <span id="export-disclosure">The file stores public evaluations, parameters,
          and the key fingerprint. <strong>When the key has degree at most <code>D</code>,
          <code>D+1</code> distinct evaluations disclose the demo’s secret polynomial.</strong> Treat the file as classroom
          evidence.</span> The browser checks <em>interpolation and fingerprint
          consistency</em> against the fingerprint stored in the file. This check cannot
          establish which messages were signed, how many operations produced the points,
          or whether they came from accepted signatures. Audit it yourself offline:
          <code>npm run verify &lt;file&gt;</code>, or
          <code>npm run verify &lt;file&gt; --expected-fingerprint &lt;fp&gt;</code>
          to anchor it to a fingerprint you already trust.
        </p>
      </div>
      <p id="export-result" class="hint" role="status" aria-live="polite"></p>
    </section>

    <section class="panel" id="panel-compare">
      <div class="panel-head"><span class="panel-num" aria-hidden="true">06</span><h2>Soft slope vs sharp cliff</h2></div>
      <p class="panel-intro">
        Why the cliff matters, in one picture — at <em>your</em> chosen
        <code>n*</code> and <code>K</code>. For repeated use of one HORS key,
        this chart uses <code>min(1, (rK/T)<sup>K</sup>)</code> as a per-message
        reuse bound after <code>r</code> signatures. It models the chance that
        all <code>K</code> positions in one fresh hash output fall among the
        positions already revealed. The model uses independent, uniform
        positions from <code>T</code> values. The Jevil line sketches the original
        proposal’s claimed shape, with a cliff when enough distinct evaluations become available.
        See the <a href="#research-status">research status</a> for the challenge to pre-cliff security.
      </p>
      <p id="limited-use-tradeoffs" class="panel-intro">
        Other limited-use designs make different trade-offs between signature size,
        verifier storage, and the state both sides must keep. For example,
        <a href="https://doi.org/10.1016/j.iot.2025.101694">MUM-HORS</a> stores
        precomputed public keys at the verifier and uses a bitmap to track key use.
        Its signer and verifier need to stay in sync. The curve below describes
        exposure from repeatedly using one HORS key.
      </p>
      <figure class="cmp-figure">
        <div id="compare" class="compare"></div>
        <figcaption class="cmp-legend">
          <span class="cmp-key cmp-key-soft">soft FTS — gradual slope</span>
          <span class="cmp-key cmp-key-jevil">Jevil — flat, then cliff</span>
          <span class="cmp-note"><strong>Classical schematic.</strong> The two
          lines are not on comparable footings: the soft curve is the HORS bound
          evaluated with a teaching position space of <code id="compare-domain">—</code>.
          Jevil’s paper uses <code>T = 2<sup>30</sup></code> at its reference configuration
          (<code>n* = 1023</code>, <code>K = 16</code>, §7.3).
          The HORS curve omits attempts to guess an unrevealed secret value.
          It also describes one fresh hash output at a time. See
          <a href="https://www.cs.bu.edu/~reyzin/papers/one-time-sigs.pdf#page=5">Reyzin and Reyzin §3</a>
          for the separate assumptions behind HORS.
          In SLH-DSA,
          <a href="https://csrc.nist.gov/pubs/fips/205/final">FIPS 205 §9</a>
          selects a FORS key using part of the message digest. This curve does
          not estimate SLH-DSA security across signatures. The Jevil line is drawn along
          the axis to depict the original paper’s claimed pre-cliff probability as
          <em>negligible, not zero</em>. Later research disputes the security claim
          for the studied profile. The figure shows the shape of the two failure modes; it is
          schematic, not measured, and does not measure a forgery probability for
          either scheme. The paper discusses quantum-query limits separately in
          <a href="https://opencryptology.org/2026/1103.pdf#page=25">Jevil preprint §6.4</a>.</span>
        </figcaption>
      </figure>
      <details>
        <summary>Read chart values</summary>
        <table class="comparison-table">
          <caption>Comparison at whole signature counts</caption>
          <thead><tr>
            <th scope="col">Signatures</th>
            <th scope="col">HORS reuse bound per message (rounded)</th>
            <th scope="col">Jevil schematic</th>
          </tr></thead>
          <tbody id="comparison-values"></tbody>
        </table>
      </details>
    </section>

    <section class="prose">
      <h2>Why this matters</h2>
      <p id="stateful-leaf-policy">
        Stateful hash-based schemes such as XMSS and LMS use a tree public key for
        many signatures. Each signature uses a fresh one-time leaf. The signer must
        save the next leaf index before releasing the signature and protect that
        state against rollback. Verifying one signature does not establish whether
        its leaf was previously used. See <a href="https://www.rfc-editor.org/rfc/rfc8391.html#section-4.1.9">RFC 8391 §4.1.9</a>
        and <a href="https://www.rfc-editor.org/rfc/rfc8554.html#section-5.4.1">RFC 8554 §5.4.1</a>.
      </p>
      <p id="jevil-budget-policy">
        The paper designs a <strong>public failure threshold</strong>. When the
        distinct-point threshold is reached, the polynomial is exposed. In the
        full construction, the paper also proves recovery of commitment state
        under its stated assumptions. Relying parties then lose confidence that
        a newly presented signature came from the original signer. An operator
        still needs a usage policy that stops signing at <code>n*</code>. The
        browser counts distinct evaluation points, and one valid signature on
        its own cannot establish how many operations the signer performed.
      </p>
      <p>The paper proposes research applications with hard signing budgets.</p>
      <ul>
        <li><strong>Firmware vendors</strong> capping the number of signed releases per key.</li>
        <li><strong>Per-tenure attestation budgets</strong> — an authority that may attest only <code>n*</code> times.</li>
        <li><strong>Ephemeral session signers</strong> that stop when their signing budget is exhausted.</li>
        <li><strong>Audit-budgeted credentials</strong> where separate records can track the usage limit.</li>
      </ul>
      <p class="claim">
        Per the paper's Table 1, Jevil is &mdash; <em>to the author's
        knowledge</em> &mdash; the first <strong>post-quantum, transparent,
        sharp-cliff, count-triggered</strong> few-time signature scheme, combining
        properties no prior FTS offered together. That priority claim is the
        paper's, not this lab's, and it is a recent preprint.
      </p>
    </section>

    <section class="prose callout-real">
      <h2>What's real, what's illustrative</h2>
      <p>
        The finite-field arithmetic and distinct-point accounting are exact.
        The lesson uses a small demo domain and illustrative hash-derived
        positions. It expands each Lagrange basis polynomial separately, which
        takes cubic time in the number of points. The paper describes a quadratic
        bound for interpolation. The plot illustrates the geometry over real numbers.
      </p>
      <p>
        The load-bearing omission is the <strong>zk-WHIR polynomial
        commitment</strong> — what makes the cliff binding on a <em>malicious</em>
        signer. Without it, a cheating signer could quietly use a
        higher-degree polynomial than declared, so the advertised number of
        points no longer guarantees unique reconstruction.
        The real scheme's commitment binds the degree and shuts that door; this
        demo shows the cliff <em>geometry</em> and trusts the signer to use a
        polynomial of degree at most <code>D</code>. Full honesty in
        <a href="https://github.com/systemslibrarian/crypto-lab-jevil/blob/main/KNOWN-GAPS.md" target="_blank" rel="noopener"><code>KNOWN-GAPS.md</code></a>.
      </p>
    </section>

    <section class="prose">
      <details class="glossary">
        <summary>Glossary — the jargon, briefly</summary>
        <dl>
          <dt>Few-time signature (FTS)</dt>
          <dd>A signature scheme with a stated per-key signing budget under its security model.</dd>
          <dt>Budget <code>n*</code></dt>
          <dd>The maximum number of signing operations allowed by the paper’s policy. The demo creates classroom point sets and keeps counting past this budget so students can see the cliff.</dd>
          <dt>HORS</dt>
          <dd>&ldquo;Hash to Obtain a Random Subset&rdquo; — the scheme family where each signature reveals a hash-selected subset of secret values. FORS inside SLH-DSA / SPHINCS+ uses related hash-based techniques. SLH-DSA selects the FORS key as part of signing.</dd>
          <dt>Out-of-domain (OOD) point</dt>
          <dd>One free evaluation of <code>f</code> published in the key. It reduces by one the number of distinct in-domain points needed. For the displayed <code>K</code> values, the earliest possible threshold is still signing operation <code>n*+1</code> because each operation adds at most <code>K</code> points.</dd>
          <dt>Degree bound <code>D</code> &middot; coefficients</dt>
          <dd>The demo's recovered secret object is a polynomial <code>f</code> of degree at most <code>D</code>. Full Jevil stores a 32-byte seed and also needs zk-WHIR commitment state to sign.</dd>
          <dt>Lagrange interpolation</dt>
          <dd>The standard method to reconstruct the unique polynomial of degree at most <code>D</code> through <code>D+1</code> distinct points — the engine of the cliff.</dd>
          <dt>Goldilocks field</dt>
          <dd>The base mode uses arithmetic modulo <code>q&#8320; = 2&#8310;&#8308; &minus; 2&#179;&#178; + 1</code>, and the larger mode uses a degree-four extension of that field.</dd>
          <dt>Forgery &middot; EUF-CMA</dt>
          <dd>In the security game, a forgery is a signature that verifies on a message never submitted to the signing oracle. <a href="https://opencryptology.org/2026/1103.pdf#page=7">Jevil’s Definition 2</a> caps those signing queries at <code>n*</code>. The classroom exhibit illustrates polynomial geometry.</dd>
          <dt>Post-quantum &middot; transparent</dt>
          <dd>Quantum computers already exist. Fault tolerance keeps errors in check during a calculation. Q-Day would require enough capacity and speed to break a deployed public-key system in practice. Post-quantum describes a design intended to resist quantum adversaries under stated assumptions. Transparent means there is no trusted setup.</dd>
          <dt>Jevil’s quantum security target</dt>
          <dd>The 128-bit quantum target uses different parameters from the paper’s classical example. At the example’s four-element Poseidon2 capacity, the paper estimates about 2<sup>85</sup> quantum collision queries for commitment binding. The higher target depends on commitment parameters, the quantum query budget and conjectural quantum soundness for zk-WHIR. See <a href="https://opencryptology.org/2026/1103.pdf#page=25">Jevil preprint §6.4</a>. The classroom demo illustrates finite-field geometry.</dd>
          <dt>zk-WHIR commitment</dt>
          <dd>The full construction uses this commitment to bind evaluations to one polynomial of degree at most <code>D</code>, under its soundness assumptions.</dd>
        </dl>
      </details>
    </section>

    <section id="challenge" class="challenge-shell" aria-label="Challenge"></section>
  </main>

  ${furtherReadingHtml}

  ${relatedDemosHtml}

  <footer class="scripture-footer">
    <p class="footer-links"><a href="https://github.com/systemslibrarian/crypto-lab-jevil" target="_blank" rel="noopener">github.com/systemslibrarian/crypto-lab-jevil</a></p>
    <p>So whether you eat or drink or whatever you do, do it all for the glory of God. — 1 Corinthians 10:31</p>
  </footer>`;
}

// ------------------------------------------------------------- handlers ----

/**
 * The four selectors are inputs to *Generate key*, not live controls — but
 * nothing said so, so flipping n* or the signer left every panel below
 * describing a key those settings no longer produce, with the meter, the cliff
 * callout and the recovery verdict all reading as if they were about the
 * selection on screen. Say plainly which key the page is talking about.
 */
function syncPendingParams(): void {
  const el = $("#param-pending");
  if (!key) {
    el.classList.add("hidden");
    el.textContent = "";
    return;
  }
  const wantNStar = parseInt($<HTMLSelectElement>("#sel-nstar").value, 10);
  const wantK = parseInt($<HTMLSelectElement>("#sel-k").value, 10);
  const wantField = $<HTMLSelectElement>("#sel-field").value;
  const wantSigner = $<HTMLSelectElement>("#sel-signer").value;
  const haveField = key.field === GF4 ? "tower" : "base";
  const haveSigner = key.degreeBoost > 0 ? "malicious" : "honest";

  const pending =
    wantNStar !== key.params.nStar ||
    wantK !== key.params.K ||
    wantField !== haveField ||
    wantSigner !== haveSigner;

  el.classList.toggle("hidden", !pending);
  el.innerHTML = pending
    ? `&#9432; <strong>Parameters changed — press <em>Generate key</em> to apply.</strong>
       Everything below still describes the key in play:
       <code>n*=${key.params.nStar}</code>, <code>K=${key.params.K}</code>,
       ${haveField} field, ${haveSigner} signer.`
    : "";
}

async function doGenerate() {
  const nStar = parseInt($<HTMLSelectElement>("#sel-nstar").value, 10);
  const K = parseInt($<HTMLSelectElement>("#sel-k").value, 10);
  const F: Field<any> = $<HTMLSelectElement>("#sel-field").value === "tower" ? GF4 : GF;
  const malicious = $<HTMLSelectElement>("#sel-signer").value === "malicious";
  const boost = malicious ? 1 : 0;
  const generationStatus = $("#key-generation-status");
  generationStatus.textContent = "Generating a classroom key…";
  try {
    key = await keyGen(F, nStar, K, randomSeed(), boost);
  } catch {
    generationStatus.textContent = key
      ? "Key generation failed. The previous key and its results are still active. Retry Generate key."
      : "Key generation failed. Retry Generate key before using the lesson.";
    return;
  }
  ledger = new Ledger(key);
  grindNonce = 0;

  const p = key.params;
  const trueDeg = p.D + boost;
  const fieldNote = F === GF4
    ? `the demo's quartic extension <code>F(q&#8320;&#8308;) &approx; 2&#178;&#8309;&#8310;</code>`
    : `the Goldilocks base field <code>q&#8320; = 2&#8310;&#8308; &minus; 2&#179;&#178; + 1</code>`;
  const secretLine = malicious
    ? `<p class="secret-line malicious-line">&#9888; <strong>Malicious signer.</strong>
        The demo key advertises a degree bound of <code>${p.D}</code> and the
        polynomial uses ${p.M + boost} coefficient slots (degree at most <code>${trueDeg}</code>).
        The full scheme uses zk-WHIR to bind the polynomial to the advertised
        degree. Panel 04 shows what the missing degree binding changes.</p>`
    : `<p class="secret-line">Secret: a polynomial of degree at most ${p.D} &mdash; ${p.M}
        hidden coefficients over ${fieldNote}.</p>`;

  $("#key-out").classList.remove("hidden");
  $("#key-out").innerHTML = `
    <div class="kv-grid">
      <div class="kv"><span>budget n*</span><code>${p.nStar}</code></div>
      <div class="kv"><span>positions K</span><code>${p.K}</code></div>
      <div class="kv"><span>coefficient slots M = (n*+1)&middot;K</span><code>${p.M}</code></div>
      <div class="kv"><span>degree bound D = M&minus;1</span><code>${p.D}</code></div>
      <div class="kv"><span>domain T (demo)</span><code>${p.T}</code></div>
      <div class="kv danger-kv"><span>earliest operation that could supply enough distinct points</span><code>n*+1 = ${p.nCliff}</code></div>
    </div>
    <p class="hint">All choices here are for visualization. The paper fixes <code>K = 16</code>
      and requires <code>n*+1</code> to be a power of two. Matching either value still leaves
      the classroom domain, encoding and proof layer outside the paper’s configuration.</p>
    <p class="hint" id="demo-domain-scope">The classroom positions use the first <code>T</code>
      distinct powers of the base-field generator. The quartic mode embeds that
      same generator in the larger field. The paper instead uses a multiplicative
      subgroup of exactly <code>T</code> elements.</p>
    <p class="hint" id="demo-format-scope">This classroom key uses the demo’s field basis,
      decimal coordinates and illustrative SHAKE256 sampling. Reducing random words
      modulo a field or domain size can give some outcomes extra preimages.
      The paper specifies a canonical binary format, length-prefixed hash inputs
      and rejection sampling. These classroom values cannot be used as Jevil keys
      or signatures. <a href="https://opencryptology.org/2026/1103.pdf#page=10">Jevil preprint §§3.3–3.4</a></p>
    <p class="ood-line">
      Public out-of-domain freebie&nbsp; <span class="ood-pair">(z=${key.field.fmt(key.ood.x)}, f(z)=${key.field.fmt(key.ood.y)})</span>
      &mdash; one free point on <code>f</code>, baked into the public key. It is
      one of the <code>D+1</code> distinct points needed: with this public point, the
      ledger needs one fewer distinct in-domain evaluation. This can matter when
      positions repeat. It leaves <code>n*+1</code> as the earliest possible signature
      number for the displayed values of K, even when every new position is fresh.
    </p>
    <p class="fp-line">
      Coefficient fingerprint&nbsp;
      <code id="key-fingerprint" class="fp-value">${key.fingerprint}</code>
      &mdash; a hash of the coefficient vector, published with the demo key.
      A trusted copy lets the offline checker compare the reconstructed
      coefficients with the expected vector. The checker also checks that every
      listed evaluation fits the polynomial. Signature verification is outside
      its scope.
    </p>
    ${secretLine}`;

  $("#sign-hint").textContent = "";
  $("#recover-out").innerHTML = "";
  $("#export-result").className = "hint";
  $("#export-result").textContent = "";
  exportStamp = null;
  $("#panel-recover").classList.add("hidden");
  // Soft-vs-sharp comparison depends only on the chosen params.
  $("#compare").innerHTML = renderCompare(key.params);
  $("#compare-domain").textContent = `T = ${key.params.T}`;
  const { T, nCliff } = key.params;
  const comparisonRows = [];
  for (let count = 0; count <= nCliff + 1; count++) {
    const bound = Number(softProb(count, K, T).toPrecision(4));
    const jevil = count <= nStar
      ? "Within budget in the original schematic"
      : "Cliff if enough distinct points are available";
    comparisonRows.push(`<tr><th scope="row" class="idx">${count}</th><td>${bound}</td><td>${jevil}</td></tr>`);
  }
  $("#comparison-values").innerHTML = comparisonRows.join("");
  syncPendingParams();
  update();
  generationStatus.textContent = "New classroom key ready. The previous ledger has been cleared.";
}

async function doSignHonest() {
  if (!key || !ledger) return flash("Generate a key first.");
  const msg = $<HTMLTextAreaElement>("#msg").value;
  const before = ledger.ledgerPoints().length;
  const sig = await sign(key, msg, ledger.signatures.length + 1, ledger.usedX());
  ledger.add(sig);
  const after = checkCliff(key, ledger);
  reportSign(sig.fresh, before, after, `Honest sign of ${signedMessageMarkup(msg)}`);
  update(after);
}

async function doGrind() {
  if (!key || !ledger) return flash("Generate a key first.");
  const before = ledger.ledgerPoints().length;
  if (before >= key.params.D + 1) return flash("Cliff already reached &mdash; the secret is already public.");
  const dr = await findDisjointMessage(key, ledger.usedX(), grindNonce);
  grindNonce += dr.noncesTried; // resume at the next untried nonce
  const sig = await sign(key, dr.message, ledger.signatures.length + 1, ledger.usedX());
  ledger.add(sig);
  const after = checkCliff(key, ledger);
  reportSign(
    sig.fresh,
    before,
    after,
    `&#9889; Grind picked &ldquo;${escapeHtml(dr.message)}&rdquo; (${dr.noncesTried} tries) &mdash; all ${sig.fresh} positions fresh`,
  );
  update(after);
}

function reportSign(fresh: number, before: number, after: CliffStatus<any>, label: string) {
  const remaining = Math.max(0, after.needed - after.distinct);
  const tail = after.reached
    ? `&mdash; <strong class="danger-text">cliff reached: ${after.distinct} &ge; ${after.needed}.</strong>`
    : `${remaining} more distinct point${remaining === 1 ? "" : "s"} to the cliff.`;
  const { nStar } = key!.params;
  const count = ledger!.signatures.length;
  const overBudget = count > nStar
    ? ` <strong class="danger-text">Over budget:</strong> this is signature ${count} and <code>n* = ${nStar}</code>.
       A real signer must stop at ${nStar}.`
    : "";
  $("#sign-hint").innerHTML =
    `${label}: +${fresh} distinct (${before} &rarr; ${after.distinct}). ${tail}${overBudget}`;
}

function flash(msg: string) {
  $("#sign-hint").innerHTML = `<span class="danger-text">${msg}</span>`;
}

function doExport() {
  if (!key || !ledger) return;
  const transcript = exportTranscript(key, ledger);
  const json = JSON.stringify(transcript, null, 2);
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `jevil-transcript-${key.rootHint}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);

  // Re-check the just-exported public transcript, in the browser, to prove the
  // round-trip works from public data alone.
  const r = verifyTranscript(transcript);
  const el = $("#export-result");
  exportStamp = ledgerStamp;
  if (r.ok) {
    // NOT "Verified". The fingerprint this compares against is the one inside
    // the file that was just exported, so a transcript from ANY other key passes
    // the identical check — measured in scripts/core.test.ts. Calling that
    // "Verified" claims a provenance the check does not establish.
    el.className = "hint export-ok";
    el.innerHTML =
      `Transcript downloaded. &#10003; <strong>Internally consistent.</strong> All ${r.distinct} public points fit the reconstructed polynomial. ` +
      `Its coefficient hash equals the fingerprint stored in this file ` +
      `(<code>${transcript.fingerprint.slice(0, 16)}…</code>). A consistent transcript from a different key ` +
      `can also pass this check. To check it against a specific key, run ` +
      `<code>npm run verify &lt;file&gt; --expected-fingerprint …</code> with the fingerprint copied ` +
      `from the key panel above, not from the file.`;
  } else {
    el.className = "hint export-bad";
    el.innerHTML = `Transcript downloaded. &#9888; <strong>Not verified</strong> [${r.code}]: ${r.reason} (${r.distinct}/${r.needed} points).`;
  }
}

// --------------------------------------------------------- live update ----
/** Pass the status when the caller has just computed it: past the cliff it is slow. */
function update(known?: CliffStatus<any>) {
  if (!key || !ledger) return;
  const cliff = known ?? checkCliff(key, ledger);

  // Retire an export verdict that described an earlier ledger.
  ledgerStamp = `${key.rootHint}:${ledger.signatures.length}:${cliff.distinct}`;
  if (exportStamp !== null && exportStamp !== ledgerStamp) {
    exportStamp = null;
    const exportEl = $("#export-result");
    exportEl.className = "hint";
    exportEl.textContent =
      "The ledger has changed since that export — export again to re-verify against the points on screen now.";
  }

  // Meter (also exposed as an ARIA progressbar).
  const pct = Math.min(100, (cliff.distinct / cliff.needed) * 100);
  const fill = $("#meter-fill");
  fill.style.width = pct.toFixed(1) + "%";
  fill.className = "meter-fill " + meterClass(pct, cliff.reached);
  $("#meter-count").textContent = `${cliff.distinct} / ${cliff.needed}`;
  const meter = $("#meter");
  meter.setAttribute("aria-valuemax", String(cliff.needed));
  // Honest signing can push distinct past needed; clamp so valuenow stays a
  // valid progressbar value within [valuemin, valuemax].
  meter.setAttribute("aria-valuenow", String(Math.min(cliff.distinct, cliff.needed)));
  // A malicious key: the advertised recovery fails. `realKeyPublic` says whether
  // the public points already determine the real, higher-degree key as well.
  const escaped = cliff.reached && key.degreeBoost > 0;
  meter.setAttribute(
    "aria-valuetext",
    `${cliff.distinct} of ${cliff.needed} distinct points` +
      (cliff.reached
        ? escaped
          ? cliff.realKeyPublic
            ? " — advertised recovery failed, but the real key is public"
            : " — signer escaped the advertised cliff for now"
          : " — cliff reached, secret recovered"
        : ""),
  );

  // Disable the grind once the advertised cliff has fired. An honest key is public
  // then. A malicious key is public too, or one distinct point away from it.
  const grind = $<HTMLButtonElement>("#btn-grind");
  grind.disabled = cliff.reached;
  grind.setAttribute("aria-disabled", String(cliff.reached));

  const freeCoefficients = Math.max(0, key.params.D + 1 - cliff.distinct);
  const count = formatCount(key.field, freeCoefficients);
  const pc = document.getElementById("plot-candidates");
  if (pc) pc.textContent = cliff.reached
    ? "one for the first D+1 points"
    : count;
  $("#plot-degree-scope").textContent = key.degreeBoost > 0
    ? "This signer uses extra coefficient slots. The advertised degree bound does not describe this key, so the plotted candidates cannot establish its secret."
    : "The honest demo key follows this degree bound.";

  // Status callout.
  const status = $("#cliff-status");
  if (escaped) {
    status.className = "cliff-status escaped shake";
    status.innerHTML =
      `&#9888; <strong>${
        cliff.realKeyPublic
          ? "Advertised recovery failed — but the real key is public."
          : "Signer escaped the advertised cliff — for now."
      }</strong> ${cliff.distinct} points reached ` +
      `D+1 = ${cliff.needed}, yet the recovered degree-${key.params.D} polynomial is <em>not</em> the ` +
      `signer's key (it is secretly degree ${key.params.D + key.degreeBoost}). The degree bound failed to describe this signer’s polynomial. ` +
      `The real key needs ${cliff.realNeeded} points, and ${cliff.distinct} are public.`;
  } else if (cliff.reached) {
    status.className = "cliff-status danger shake";
    status.innerHTML =
      `&#9888; <strong>Secret recovered.</strong> ${cliff.distinct} distinct points &ge; D+1 = ${cliff.needed}. ` +
      `The polynomial is uniquely determined and reconstructed below.`;
  } else {
    status.className = "cliff-status safe";
    const left = cliff.needed - cliff.distinct;
    status.innerHTML =
      `&#128274; <strong>Algebraically underdetermined.</strong> ${cliff.distinct} of ${cliff.needed} ` +
      `points &mdash; ${left} short. Exactly ${count} polynomials of degree at most ${key.params.D} ` +
      `still fit these evaluations.`;
  }

  // Plot.
  $("#plot").innerHTML = renderPlot({
    D: key.params.D,
    revealed: cliff.distinct,
    cliffReached: cliff.reached,
    seedNum: seedToNum(key.rootHint),
  });

  renderRecovery(cliff);
  renderLedger();
}

function meterClass(pct: number, reached: boolean): string {
  if (reached) return "danger";
  if (pct >= 66) return "warn";
  return "safe";
}

const GAPS_LINK =
  "https://github.com/systemslibrarian/crypto-lab-jevil/blob/main/KNOWN-GAPS.md";

function renderRecovery(cliff: CliffStatus<any>) {
  const panel = $("#panel-recover");
  if (!cliff.reached || !cliff.recovered || !key) {
    panel.classList.add("hidden");
    return;
  }
  panel.classList.remove("hidden");
  const F = key.field;
  const title = $("#panel-recover h2");
  const intro = $("#panel-recover .panel-intro");

  // Malicious key: the advertised cliff fired but recovered the wrong polynomial.
  if (key.degreeBoost > 0) {
    title.textContent = "Signer escaped the advertised cliff";
    intro.classList.add("hidden");
    const real = key.params.D + key.degreeBoost;
    const moved = cliff.realNeeded - cliff.needed;
    const short = cliff.realNeeded - cliff.distinct;
    const verdict = cliff.realKeyPublic
      ? "ADVERTISED RECOVERY FAILED &mdash; but the real key is public now."
      : "SIGNER ESCAPED THE ADVERTISED CLIFF &mdash; for now.";
    const keyState = cliff.realKeyPublic
      ? `That does not keep the key secret. It would take <code>${cliff.realNeeded}</code> points to determine
        a degree-<code>${real}</code> polynomial, and <code>${cliff.distinct}</code> are public. This page
        interpolated again at degree <code>${real}</code>, and the hash of the result matches the published
        coefficient fingerprint. The extra degree moved the cliff by ${moved === 1 ? "one point" : `${moved} points`}.
        It did not remove it.`
      : `It would take <code>${cliff.realNeeded}</code> points to determine the real key, and
        <code>${cliff.distinct}</code> are public. ${
          short === 1 ? "One more distinct evaluation exposes" : `${short} more distinct evaluations expose`
        } it.`;
    $("#recover-out").innerHTML = `
      <div class="verdict escaped" role="status">${verdict}</div>
      <p class="escape-note">At the advertised cliff (<code>D+1 = ${cliff.needed}</code> points)
        anyone can interpolate the polynomial of degree at most <code>${key.params.D}</code> through
        <code>${cliff.needed}</code> public points. This signer's real key is degree <code>${real}</code>,
        so that polynomial is the <em>wrong</em> one.</p>
      <p class="escape-note" id="real-key-state">${keyState}</p>
      <p class="escape-note"><strong>This is exactly what the zk-WHIR commitment prevents.</strong>
        It binds the public key to a polynomial of degree at most <code>${key.params.D}</code>, so a signer
        can't smuggle in extra degree to move the cliff. The demo omits that commitment
        (<a href="${GAPS_LINK}" target="_blank" rel="noopener">why</a>) precisely so you can see what its
        absence would allow.</p>`;
    return;
  }

  // Honest key: show the coefficient diff (capped for large M).
  title.textContent = "Secret recovered";
  intro.classList.remove("hidden");
  const recovered = cliff.recovered;
  const total = key.coeffs.length;
  const MAX_ROWS = 24;
  const shown = Math.min(total, MAX_ROWS);
  const rows = key.coeffs
    .slice(0, shown)
    .map((trueC: any, i: number) => {
      const rec = recovered[i];
      const match = F.eq(rec, trueC);
      return `<tr class="${match ? "match" : "mismatch"}">
        <th scope="row" class="idx">c<sub>${i}</sub></th>
        <td class="mono">${F.fmtFull(rec)}</td>
        <td class="cmp" aria-label="${match ? "matches" : "differs"}"><span aria-hidden="true">${match ? "&#10003;" : "&#10007;"}</span></td>
        <td class="mono">${F.fmtFull(trueC)}</td>
      </tr>`;
    })
    .join("");
  const moreRow =
    total > shown
      ? `<tr class="more-row"><td colspan="4">… and ${total - shown} more coefficients (all match)</td></tr>`
      : "";
  const verdict = cliff.exact
    ? `<div class="verdict exact" role="status">EXACT MATCH &mdash; all ${total} coefficients reconstructed from public data.</div>`
    : `<div class="verdict bad" role="status">MISMATCH &mdash; recovery did not reproduce the secret.</div>`;
  $("#recover-out").innerHTML = `
    ${verdict}
    <div class="table-scroll" tabindex="0" role="region" aria-label="Recovered coefficients versus true secret (scrollable)">
      <table class="coeff-table">
        <caption class="sr-only">Each row compares a recovered coefficient with the true secret coefficient.</caption>
        <thead><tr><th scope="col">coeff</th><th scope="col">recovered (from public data)</th><th scope="col"><span class="sr-only">match</span></th><th scope="col">true secret</th></tr></thead>
        <tbody>${rows}${moreRow}</tbody>
      </table>
    </div>`;
}

function renderLedger() {
  if (!ledger || !key) return;
  const F = key.field;
  const seen = new Set<string>();
  const out: string[] = [];

  // OOD freebie.
  seen.add(F.fmtFull(key.ood.x));
  out.push(`
    <div class="led-group ood-group">
      <div class="led-tag">OOD freebie &middot; baked into public key</div>
      <div class="led-points">
        <span class="led-pt ood-pt">x=${F.fmt(key.ood.x)} &middot; f(x)=${F.fmt(key.ood.y)}</span>
      </div>
    </div>`);

  ledger.signatures.forEach((s: any) => {
    const pts = s.points
      .map((p: any) => {
        const k = F.fmtFull(p.x);
        const dup = seen.has(k);
        if (!dup) seen.add(k);
        return `<span class="led-pt ${dup ? "dup" : ""}" title="position index i=${p.index}">
          x=${F.fmt(p.x)} &middot; f(x)=${F.fmt(p.y)}${dup ? " &middot;dup" : ""}</span>`;
      })
      .join("");
    out.push(`
      <div class="led-group">
        <div class="led-tag">signature #${s.signatureNumber} &middot; ${signedMessageMarkup(s.message)} &middot; +${s.fresh} distinct${s.signatureNumber > key!.params.nStar ? " &middot; over budget" : ""}</div>
        <div class="led-points">${pts}</div>
      </div>`);
  });

  $("#ledger-out").innerHTML = out.join("");
}

function escapeHtml(s: string): string {
  return s.replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!,
  );
}

function signedMessageMarkup(message: string): string {
  const length = new TextEncoder().encode(message).length;
  return `<span class="signed-message">${escapeHtml(JSON.stringify(message))}</span> (${length} UTF-8 ${length === 1 ? "byte" : "bytes"})`;
}

// -------------------------------------------------------- exhibit strip ----
/**
 * The strip under the Challenge callout links to every exhibit and to the Challenge.
 * Exhibit 04 is drawn only once the cliff is reached, so its cell comes and goes with
 * the panel and carries the panel's own title ("Signer escaped the advertised cliff" for a
 * malicious key). The cell of the exhibit in the middle of the screen is marked current.
 */
function wireExhibitStrip(): void {
  const list = $("nav.exhibit-strip ol");
  const links = Array.from(list.querySelectorAll<HTMLAnchorElement>("a.exhibit-strip-item"));
  const recoverPanel = $("#panel-recover");
  const recoverTitle = $("#panel-recover h2");
  const recoverLink = links.find((link) => link.getAttribute("href") === "#panel-recover")!;
  const recoverCell = recoverLink.parentElement!;
  const cellAfterRecover = recoverCell.nextElementSibling!;
  const syncRecoverCell = () => {
    const shown = !recoverPanel.classList.contains("hidden");
    if (shown && !recoverCell.isConnected) list.insertBefore(recoverCell, cellAfterRecover);
    if (!shown && recoverCell.isConnected) recoverCell.remove();
    recoverLink.lastChild!.textContent = ` ${recoverTitle.textContent ?? ""}`;
  };
  syncRecoverCell();
  const panelWatch = new MutationObserver(syncRecoverCell);
  panelWatch.observe(recoverPanel, { attributes: true, attributeFilter: ["class"] });
  panelWatch.observe(recoverTitle, { childList: true, characterData: true, subtree: true });

  const markCurrent = (link: HTMLAnchorElement) => {
    for (const other of links) other.removeAttribute("aria-current");
    link.setAttribute("aria-current", "true");
  };
  markCurrent(links[0]);
  const linkFor = new Map(links.map((link) => [document.querySelector(link.getAttribute("href")!)!, link]));
  const spy = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) if (entry.isIntersecting) markCurrent(linkFor.get(entry.target)!);
    },
    { rootMargin: "-45% 0px -50% 0px" },
  );
  for (const target of linkFor.keys()) spy.observe(target);
}

// ----------------------------------------------------------------- boot ----
function boot() {
  $("#app").innerHTML = shell();
  wireExhibitStrip();
  const generate = guard(doGenerate);
  const signHonest = guard(doSignHonest);
  $("#btn-gen").addEventListener("click", generate);
  $("#btn-sign").addEventListener("click", signHonest);
  $("#btn-grind").addEventListener("click", guard(doGrind));
  $("#btn-export").addEventListener("click", doExport);
  for (const sel of ["#sel-nstar", "#sel-k", "#sel-field", "#sel-signer"]) {
    $(sel).addEventListener("change", syncPendingParams);
  }
  // Some browsers report keyCode 229 when IME conversion ends before keydown.
  $("#msg").addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.shiftKey || event.isComposing || event.keyCode === 229 || event.repeat) return;
    event.preventDefault();
    signHonest();
  });

  generate();
}

boot();

/** The panel stays on the page for good, so a student's program is never thrown away. */
function mountChallenge(): void {
  const challenge = $("#challenge");
  mountJevilChallenge(challenge);

  // boot() draws the panel's place, so the browser could not scroll to a #challenge link by itself.
  // Earlier Challenge links in the Crypto Lab catalog used the two other names.
  const openChallengeLinks = (): void => {
    if (!["#challenge", "#student-adversary", "#attack-challenge"].includes(location.hash)) return;
    history.replaceState(null, "", `${location.pathname}${location.search}#challenge`);
    challenge.scrollIntoView({ block: "start", behavior: "instant" });
  };
  openChallengeLinks();
  window.addEventListener("hashchange", openChallengeLinks);
}

// boot() draws the first key in a microtask, which makes the page longer. Mount the Challenge
// after it, so that a link to the panel lands in the right place.
setTimeout(mountChallenge, 0);
