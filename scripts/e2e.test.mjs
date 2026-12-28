// Browser-level regression suite for the Jevil demo.
//
//   npm run test:e2e                 # starts its own preview server and uses it
//   BASE_URL=… npm run test:e2e      # against any base URL (CI uses preview)
//
// WHY IT SERVES ITSELF. This used to default to http://localhost:5173/, vite's
// shared default port, and assume a dev server was already up. Nothing checked
// WHOSE. On 2026-11-17 port 5173 was held by an unrelated project in a sibling
// directory (TruePad's `vite --port 5173 --strictPort`); it answered the goto,
// returned 404 for /crypto-lab-jevil/, and the run died 30s later waiting for
// `#key-out` — reading exactly like a page that had stopped generating a key.
// A harness that cannot tell "my app is broken" from "I am talking to someone
// else's server" reports the wrong failure, so this now does both: it starts
// the server it tests when BASE_URL is unset, and it refuses to assert anything
// until it has confirmed the document it loaded is this lab's.
//
// Covers the load-bearing states: honest recovery, the grind, duplicate-point
// handling, the malicious escape, the tower field, K=16 security grade, the
// export/verify round-trip, theme persistence, accessibility (axe-core, WCAG
// 2.1 AA), and mobile layout. The crypto correctness itself lives in
// `npm test` (scripts/core.test.ts); this guards the wiring and the UI.
//
// Beyond "the right words appeared", the accounting sections below assert the
// numbers the page COMPUTES against each other — the parameter identities
// (M=(n*+1)K, D=M-1, T=2M, cliff=n*+1), the meter against the ledger against
// the plot against the sign-hint arithmetic, the verdict's coefficient count
// against M, and the exported transcript against the on-screen ledger — plus
// every failure path the page offers (below-cliff export, malicious escape,
// tampered transcript) and the README-promised offline `npm run verify` CLI.
import { chromium, devices } from "playwright";
import { AxeBuilder } from "@axe-core/playwright";
import { spawn, spawnSync } from "node:child_process";
import net from "node:net";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const TSX = join(REPO, "node_modules", ".bin", "tsx");
const WORK = mkdtempSync(join(tmpdir(), "jevil-e2e-"));

/* This lab's own port in the fleet registry, crypto-lab/tools/playwright-ports.json.
 * It was 4675 here and in deploy.yml, which the registry assigns to
 * crypto-lab-saml-binding — harmless in CI, where each job has the machine to
 * itself, and exactly the collision this file exists to prevent when both labs
 * are previewed on one workstation. strictPort means a collision fails loudly
 * instead of quietly testing whatever else is listening. */
const OWN_PORT = 4654;
const URL = process.env.BASE_URL || `http://localhost:${OWN_PORT}/crypto-lab-jevil/`;
/* Only a server we started is ours to stop, and only by its own pid — the
 * fleet rule against pattern-killing exists because `pkill -f vite` on this
 * machine takes out sibling sessions' servers mid-run. */
let ownServer = null;

/* Only a server we started is ours to stop, and only by its own process group --
 * the fleet rule against pattern-killing exists because `pkill -f vite` on this
 * machine takes out sibling sessions' servers mid-run.
 * It returns only once the port is FREE: a sent signal is not a released port,
 * and the next CI step needs the port, not the intention. */
function portFree(port) {
  return new Promise((resolve) => {
    const sock = net.createConnection({ port, host: "127.0.0.1" });
    sock.on("connect", () => { sock.destroy(); resolve(false); });
    sock.on("error", () => resolve(true));
  });
}

async function stopOwnServer() {
  const child = ownServer;
  ownServer = null;
  if (!child || child.exitCode !== null) return;
  for (const sig of ["SIGTERM", "SIGKILL"]) {
    try { process.kill(-child.pid, sig); } catch { try { process.kill(child.pid, sig); } catch {} }
    for (let i = 0; i < 40; i++) {
      if (await portFree(OWN_PORT)) return;
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  console.error(`WARN  port ${OWN_PORT} is still held after SIGTERM and SIGKILL.`);
}

async function reachable(url) {
  try {
    const r = await fetch(url, { redirect: "follow" });
    return r.ok;
  } catch {
    return false;
  }
}

async function startOwnServer() {
  // Always build. `vite preview` serves whatever is already in dist/, so
  // building only when index.html is missing let a stale bundle answer the
  // whole suite: six real failures passed locally against the previous build
  // until it was rebuilt by hand. That is the same "verifying a near neighbour
  // of the thing that ships" trap gate.ts warns about, and the sibling labs'
  // Playwright configs build first for exactly this reason.
  {
    const built = spawnSync("npm", ["run", "build"], { cwd: REPO, encoding: "utf8" });
    if (built.status !== 0) {
      console.error("FAIL  could not build before starting the preview server");
      console.error((built.stdout ?? "") + (built.stderr ?? ""));
      process.exit(1);
    }
  }
  const child = spawn("npm", ["run", "preview", "--", "--port", String(OWN_PORT), "--strictPort"], {
    cwd: REPO,
    stdio: ["ignore", "pipe", "pipe"],
    detached: true,
  });
  /* Published BEFORE the first await: a signal arriving between spawn and the
   * assignment at the call site would otherwise leave this handle null and
   * orphan the server -- the defect this whole change exists to end. */
  ownServer = child;
  let log = "";
  child.stdout.on("data", (d) => (log += d));
  child.stderr.on("data", (d) => (log += d));
  for (let i = 0; i < 60; i++) {
    if (await reachable(URL)) return child;
    if (child.exitCode !== null) break;
    await new Promise((r) => setTimeout(r, 500));
  }
  console.error(`FAIL  preview server did not come up on port ${OWN_PORT} within 30s.`);
  console.error("      --strictPort refuses to move, so this is a port collision or a build fault:");
  console.error(log.trim() || "      (the server printed nothing)");
  await stopOwnServer();
  process.exit(1);
}
let fails = 0;
const check = (n, c, x = "") => {
  console.log(`${c ? "  ok  " : " FAIL "} ${n}${x ? " — " + x : ""}`);
  if (!c) fails++;
};
async function scan(page, label) {
  const r = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"])
    .analyze();
  check(`axe: ${label} — ${r.violations.length} violation(s)`, r.violations.length === 0);
  r.violations.forEach((v) => console.log(`     • ${v.id}: ${v.help}`));
}
async function gen(p, { nStar, K, field = "base", signer = "honest" }) {
  await p.selectOption("#sel-nstar", String(nStar));
  await p.selectOption("#sel-k", String(K));
  await p.selectOption("#sel-field", field);
  await p.selectOption("#sel-signer", signer);
  await p.click("#btn-gen");
  await p.waitForTimeout(120);
}
async function grindToCliff(p, max = 24) {
  let clicks = 0;
  for (let i = 0; i < max; i++) {
    if (await p.isDisabled("#btn-grind")) break;
    await p.click("#btn-grind");
    clicks++;
    await p.waitForTimeout(110);
  }
  return clicks;
}

// ---------------------------------------------------------- page state ----
// One snapshot of every number the page currently claims, parsed out of the
// live DOM. Nothing here is hardcoded: each value is what the page computed,
// so the assertions below can cross-check the page against itself.
async function st(p) {
  return p.evaluate(() => {
    const t = (s) => document.querySelector(s)?.textContent?.replace(/\s+/g, " ").trim() ?? "";
    const n = (re, s, i = 1) => {
      const m = re.exec(s);
      return m ? Number(m[i]) : NaN;
    };
    // Key params, read by label prefix so a wording tweak doesn't silently
    // turn a real comparison into NaN-vs-NaN.
    const kv = {};
    for (const e of document.querySelectorAll("#key-out .kv")) {
      const label = e.querySelector("span").textContent.trim();
      const value = e.querySelector("code").textContent.trim();
      if (label.startsWith("budget")) kv.nStar = Number(value);
      else if (label.startsWith("positions")) kv.K = Number(value);
      // 0026ba1 renamed this row to "coefficient slots M = (n*+1)·K"; the value is the same M.
      else if (label.startsWith("coefficients") || label.startsWith("coefficient slots")) kv.M = Number(value);
      else if (label.startsWith("degree")) kv.D = Number(value);
      else if (label.startsWith("domain")) kv.T = Number(value);
      // a24074f renamed "cliff fires at signature" to the more exact
      // "earliest operation that could supply enough distinct points".
      else if (label.startsWith("earliest operation")) kv.nCliff = Number(/(\d+)\s*$/.exec(value)?.[1]);
    }

    const meterEl = document.querySelector("#meter");
    const meterTxt = t("#meter-count");
    const mm = /(\d+)\s*\/\s*(\d+)/.exec(meterTxt) ?? [];

    const cliffTxt = t("#cliff-status");
    const hintTxt = t("#sign-hint");
    const verdictTxt = t(".verdict");
    const exportTxt = t("#export-result");
    const escapeTxt = [...document.querySelectorAll(".escape-note")]
      .map((e) => e.textContent.replace(/\s+/g, " "))
      .join(" ");
    const secretTxt = t(".secret-line");

    const ledTags = [...document.querySelectorAll(".led-tag")].map((e) =>
      e.textContent.replace(/\s+/g, " ").trim(),
    );
    const sigTags = ledTags.filter((s) => /signature #\d+/.test(s));

    return {
      ...kv,
      // meter
      meterTxt,
      distinct: Number(mm[1]),
      needed: Number(mm[2]),
      ariaMax: Number(meterEl?.getAttribute("aria-valuemax")),
      ariaNow: Number(meterEl?.getAttribute("aria-valuenow")),
      ariaText: meterEl?.getAttribute("aria-valuetext") ?? "",
      fillPct: parseFloat(document.querySelector("#meter-fill")?.style.width ?? "NaN"),
      fillClass: document.querySelector("#meter-fill")?.className ?? "",
      // cliff callout
      cliffTxt,
      cliffSafeHave: n(/(\d+) of (\d+) points/, cliffTxt, 1),
      cliffSafeNeed: n(/(\d+) of (\d+) points/, cliffTxt, 2),
      cliffSafeShort: n(/(\d+) short/, cliffTxt),
      cliffHitHave: n(/(\d+) distinct points\D+D\+1 = (\d+)/, cliffTxt, 1),
      cliffHitNeed: n(/(\d+) distinct points\D+D\+1 = (\d+)/, cliffTxt, 2),
      escHave: n(/(\d+) points reached D\+1 = (\d+)/, cliffTxt, 1),
      escNeed: n(/(\d+) points reached D\+1 = (\d+)/, cliffTxt, 2),
      escShownDeg: n(/degree-(\d+) polynomial/, cliffTxt),
      escRealDeg: n(/secretly degree (\d+)/, cliffTxt),
      // sign hint arithmetic
      hintTxt,
      hintFresh: n(/\+(\d+) distinct/, hintTxt),
      hintBefore: n(/\((\d+)\s*→\s*(\d+)\)/, hintTxt, 1),
      hintAfter: n(/\((\d+)\s*→\s*(\d+)\)/, hintTxt, 2),
      hintRemaining: n(/(\d+) more distinct point/, hintTxt),
      hintAllFresh: n(/all (\d+) positions fresh/, hintTxt),
      hintReachedHave: n(/cliff reached: (\d+)\D+(\d+)/, hintTxt, 1),
      hintReachedNeed: n(/cliff reached: (\d+)\D+(\d+)/, hintTxt, 2),
      // verdict + coefficient table
      verdictTxt,
      verdictCoeffs: n(/all (\d+) coefficients/, verdictTxt),
      rowsShown: document.querySelectorAll(".coeff-table tbody tr:not(.more-row)").length,
      rowsMatch: document.querySelectorAll(".coeff-table tbody tr.match").length,
      rowsMore: n(/and (\d+) more coefficients/, t(".coeff-table .more-row")),
      // the true-secret column, used to prove it never reaches the transcript
      trueCoeffs: [...document.querySelectorAll(".coeff-table tbody tr:not(.more-row)")].map(
        (r) => r.querySelectorAll("td")[2]?.textContent.trim() ?? "",
      ),
      // ledger accounting
      sigCount: sigTags.length,
      lastSigNo: sigTags.length ? n(/signature #(\d+)/, sigTags[sigTags.length - 1]) : 0,
      freshSum: sigTags.reduce((a, s) => a + (n(/\+(\d+) distinct/, s) || 0), 0),
      ledPts: document.querySelectorAll(".led-pt").length,
      ledDup: document.querySelectorAll(".led-pt.dup").length,
      // plot accounting
      oodDots: document.querySelectorAll(".ood-dot").length,
      revealDots: document.querySelectorAll(".reveal-dot").length,
      emptySlots: document.querySelectorAll(".empty-slot").length,
      plotAria: document.querySelector(".cliff-svg")?.getAttribute("aria-label") ?? "",
      // export result
      exportTxt,
      exportClass: document.querySelector("#export-result")?.className ?? "",
      expOkPts: n(/All (\d+) public points fit the reconstructed polynomial/, exportTxt),
      expShortHave: n(/insufficient points: (\d+) distinct of (\d+) needed/, exportTxt, 1),
      expShortNeed: n(/insufficient points: (\d+) distinct of (\d+) needed/, exportTxt, 2),
      // malicious panel
      escapeTxt,
      escNoteNeeded: n(/D\+1 = (\d+) points/, escapeTxt),
      escNoteRealDeg: n(/real key is degree (\d+)/, escapeTxt),
      escNoteWouldTake: n(/would take (\d+) points/, escapeTxt),
      escNotePublic: n(/and (\d+) are public/, escapeTxt),
      escStatusNeeds: n(/real key needs (\d+) points/, cliffTxt),
      escStatusPublic: n(/and (\d+) are public/, cliffTxt),
      secretTxt,
      malAdvertisedDeg: n(/advertises a degree bound of (\d+)/, secretTxt),
      malRealDeg: n(/degree at most (\d+)/, secretTxt),
      malRealCoeffs: n(/(\d+) coefficient slots/, secretTxt),
      // soft-vs-cliff comparison chart
      cmpAria: document.querySelector(".cmp-svg")?.getAttribute("aria-label") ?? "",
    };
  });
}

/** Capture the transcript the export button downloads. */
async function exportTranscript(p, name) {
  const [dl] = await Promise.all([p.waitForEvent("download"), p.click("#btn-export")]);
  const file = join(WORK, name);
  await dl.saveAs(file);
  await p.waitForTimeout(150);
  return { file, suggested: dl.suggestedFilename(), json: JSON.parse(readFileSync(file, "utf8")) };
}

/**
 * Run the README's offline auditor: `npm run verify <file> [--expected-fingerprint <fp>]`.
 * Without the anchor it can only report internal consistency.
 */
function runVerifyCli(file, expectedFingerprint) {
  const args = [join(REPO, "scripts", "verify.ts"), file];
  if (expectedFingerprint) args.push("--expected-fingerprint", expectedFingerprint);
  const r = spawnSync(TSX, args, { cwd: REPO, encoding: "utf8" });
  return { code: r.status, out: (r.stdout ?? "") + (r.stderr ?? "") };
}

for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, () => { stopOwnServer().finally(() => process.exit(130)); });
}

if (!process.env.BASE_URL) await startOwnServer();

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1000, height: 1500 } });
const page = await ctx.newPage();
const errs = [];
page.on("console", (m) => m.type() === "error" && errs.push(m.text()));
page.on("pageerror", (e) => errs.push(String(e)));
const response = await page.goto(URL, { waitUntil: "networkidle" });

/* IDENTITY, before any assertion. A goto that lands on someone else's server
 * still "succeeds", and every check after it then describes their page. This
 * names the mismatch instead of letting it surface 30s later as a missing
 * selector. */
{
  const status = response?.status() ?? 0;
  const title = await page.title();
  const hasApp = (await page.locator("#key-out").count()) > 0;
  if (status >= 400 || !hasApp) {
    console.error(`FAIL  ${URL} did not serve this lab.`);
    console.error(`      HTTP ${status}; document title ${JSON.stringify(title)}; ` +
      `#key-out ${hasApp ? "present" : "absent"}.`);
    console.error("      Something else is listening on that port, or the build is not this lab's.");
    console.error("      Run without BASE_URL to let this suite start and own its own server.");
    await browser.close();
    await stopOwnServer();
    process.exit(1);
  }
}

// --- boot + a11y baseline ---
check("auto-generates a key on load", !(await page.locator("#key-out").getAttribute("class")).includes("hidden"));
await scan(page, "fresh/dark");

// --- honest recovery (base) ---
await gen(page, { nStar: 1, K: 2 });
check("below cliff: algebraically underdetermined", /underdetermined/i.test(await page.textContent("#cliff-status")));
check("recovery panel hidden below cliff", await page.isHidden("#panel-recover"));
await grindToCliff(page);
check("honest: EXACT MATCH", /EXACT MATCH/.test(await page.textContent(".verdict")));
check("honest: all coeff rows match", (await page.locator(".coeff-table tr.mismatch").count()) === 0);
check("honest: grind disabled at cliff", await page.isDisabled("#btn-grind"));
await scan(page, "honest/cliff");

// --- export + verify round-trip (honest → verified) ---
await page.click("#btn-export");
await page.waitForTimeout(150);
check("export reports internal consistency in-browser",
  /internally consistent/i.test(await page.textContent("#export-result")));

// --- duplicate-point handling (honest sign same message twice) ---
await gen(page, { nStar: 3, K: 3 });
await page.fill("#msg", "same-message");
await page.click("#btn-sign"); await page.waitForTimeout(120);
const after1 = await page.textContent("#meter-count");
const s1 = await st(page);
await page.click("#btn-sign"); await page.waitForTimeout(120);
const after2 = await page.textContent("#meter-count");
check("duplicate positions do not advance the cliff", after1 === after2, `${after1} -> ${after2}`);
const dupCount = await page.locator(".led-pt.dup").count();
check("duplicate points are marked", dupCount >= 1, `dup spans=${dupCount}`);

// The second signature reveals K points that are ALL repeats, so the hint must
// report zero fresh and the ledger must gain K duplicate-marked spans while the
// distinct count stands still.
const s2 = await st(page);
check("honest sign: hint arithmetic adds up (before + fresh = after)",
  s1.hintBefore + s1.hintFresh === s1.hintAfter,
  `${s1.hintBefore} + ${s1.hintFresh} = ${s1.hintAfter}`);
check("honest sign: hint's 'after' is the meter's distinct count",
  s1.hintAfter === s1.distinct, `hint=${s1.hintAfter} meter=${s1.distinct}`);
check("honest sign: hint's remaining = needed - distinct",
  s1.hintRemaining === s1.needed - s1.distinct,
  `${s1.hintRemaining} vs ${s1.needed} - ${s1.distinct}`);
check("re-signing the same message adds 0 fresh points", s2.hintFresh === 0, s2.hintTxt);
check("duplicate re-sign marks exactly K dup spans", s2.ledDup === s2.K,
  `dup=${s2.ledDup} K=${s2.K}`);
check("ledger accounting: spans = 1 OOD + K per signature",
  s2.ledPts === 1 + s2.K * s2.sigCount, `${s2.ledPts} vs 1 + ${s2.K}*${s2.sigCount}`);
check("ledger accounting: distinct = spans - duplicates",
  s2.distinct === s2.ledPts - s2.ledDup, `${s2.distinct} vs ${s2.ledPts} - ${s2.ledDup}`);
check("ledger accounting: per-signature '+N distinct' sums to distinct - OOD",
  s2.freshSum === s2.distinct - 1, `${s2.freshSum} vs ${s2.distinct} - 1`);

// --- malicious escape ---
await gen(page, { nStar: 2, K: 3, signer: "malicious" });
await grindToCliff(page);
check("malicious: the verdict says the real key is public after a pure grind",
  /ADVERTISED RECOVERY FAILED — but the real key is public now/.test(await page.textContent(".verdict")));
check("malicious: panel title adapts", /escaped/i.test(await page.textContent("#panel-recover h2")));
check("malicious: no coeff table", (await page.locator(".coeff-table").count()) === 0);
const mal = await exportTranscript(page, "malicious.json");
check("malicious export does NOT verify", /Not verified/i.test(await page.textContent("#export-result")));

// The escape is only meaningful if the page says WHY, with numbers that agree
// across the key panel, the cliff callout and the recovery panel.
const sm = await st(page);
check("malicious: cliff fired (points reached the advertised D+1)",
  sm.escHave >= sm.escNeed && sm.escNeed === sm.D + 1,
  `${sm.escHave} >= D+1 = ${sm.escNeed}`);
check("malicious: advertised degree matches the published D",
  sm.malAdvertisedDeg === sm.D && sm.escShownDeg === sm.D,
  `advertised=${sm.malAdvertisedDeg} shown=${sm.escShownDeg} D=${sm.D}`);
check("malicious: real degree is one above the advertised one, everywhere",
  sm.malRealDeg === sm.D + 1 && sm.escRealDeg === sm.D + 1 && sm.escNoteRealDeg === sm.D + 1,
  `${sm.malRealDeg}/${sm.escRealDeg}/${sm.escNoteRealDeg} vs ${sm.D + 1}`);
check("malicious: real key has realDegree+1 coefficients",
  sm.malRealCoeffs === sm.malRealDeg + 1, `${sm.malRealCoeffs} vs ${sm.malRealDeg} + 1`);
check("malicious: escape note's advertised cliff equals the meter's needed",
  sm.escNoteNeeded === sm.needed, `${sm.escNoteNeeded} vs ${sm.needed}`);
check("malicious: 'would take N points' = real degree + 1, one past the advertised cliff",
  sm.escNoteWouldTake === sm.escNoteRealDeg + 1 && sm.escNoteWouldTake === sm.needed + 1,
  `${sm.escNoteWouldTake} vs ${sm.escNoteRealDeg} + 1, needed=${sm.needed}`);
check("malicious: the public points printed are the meter's, and they are enough for the real key",
  sm.escNotePublic === sm.distinct && sm.escNotePublic >= sm.escNoteWouldTake,
  `public=${sm.escNotePublic} meter=${sm.distinct} needed for the real key=${sm.escNoteWouldTake}`);
check("malicious: the callout prints the same two numbers as the recovery panel",
  sm.escStatusNeeds === sm.escNoteWouldTake && sm.escStatusPublic === sm.escNotePublic,
  `${sm.escStatusNeeds}/${sm.escStatusPublic} vs ${sm.escNoteWouldTake}/${sm.escNotePublic}`);
check("malicious: meter aria says the real key is public",
  /advertised recovery failed, but the real key is public/.test(sm.ariaText), sm.ariaText);

// Same transcript, audited offline by the README's CLI: must refuse it.
const malCli = runVerifyCli(mal.file);
check("malicious transcript: `npm run verify` reports NOT VERIFIED",
  malCli.code === 1 && /NOT VERIFIED/.test(malCli.out),
  `exit=${malCli.code}`);
check("malicious transcript: CLI names the over-degree cause",
  /over-degree \/ malicious key, or tampered transcript/.test(malCli.out));
check("malicious transcript: CLI's recovered fingerprint differs from the published one",
  /fingerprint published: ([0-9a-f]+)/.exec(malCli.out)?.[1] !==
    /fingerprint recovered: ([0-9a-f]+)/.exec(malCli.out)?.[1]);
await scan(page, "malicious/cliff");

// --- tower field ---
await gen(page, { nStar: 2, K: 3, field: "tower" });
check("tower: OOD shown as tuple", /⟨/.test(await page.textContent(".ood-pt")));
await grindToCliff(page);
check("tower: EXACT MATCH", /EXACT MATCH/.test(await page.textContent(".verdict")));
await scan(page, "tower/cliff");

// --- K=16, the paper's parameter value ---
await gen(page, { nStar: 1, K: 16 });
check("K=16: D=31", (await page.textContent(".kv:nth-child(4) code")).includes("31"));
await grindToCliff(page, 6);
check("K=16: EXACT MATCH", /EXACT MATCH/.test(await page.textContent(".verdict")));
check("K=16: table capped ≤24 rows", (await page.locator(".coeff-table tbody tr:not(.more-row)").count()) <= 24);
check("K=16: plot omits high-degree curves", /curves omitted/.test(await page.textContent("#plot")));
// The table is truncated, so the rows shown plus the "and N more" tail must
// still account for every coefficient the verdict claims to have recovered.
const s16 = await st(page);
check("K=16: shown rows + 'and N more' = M coefficients",
  s16.rowsShown + s16.rowsMore === s16.M && s16.rowsShown === 24,
  `${s16.rowsShown} + ${s16.rowsMore} = ${s16.M}`);
check("K=16: verdict's coefficient count is M, not a fixed string",
  s16.verdictCoeffs === s16.M, `${s16.verdictCoeffs} vs ${s16.M}`);
check("K=16: every shown row is a match",
  s16.rowsMatch === s16.rowsShown, `${s16.rowsMatch}/${s16.rowsShown}`);
check("K=16: plot note counts agree with the meter",
  new RegExp(`degree ${s16.D} — curves omitted; ${Math.min(s16.distinct, s16.needed)} of ${s16.needed} points shown`)
    .test(await page.textContent("#plot")));

// --- parameter identities, at every offered (n*, K) ---
// The key panel publishes M, D, T and the cliff signature. They are not
// independent facts: M = (n*+1)·K, D = M−1, T = 2M, cliff = n*+1. Checking the
// page's own numbers against those identities catches a derivation regression
// that a "the panel rendered" assertion would sail past.
for (const [nStar, K] of [[1, 2], [3, 3], [5, 4], [1, 16], [7, 2]]) {
  await gen(page, { nStar, K });
  const s = await st(page);
  const tag = `n*=${nStar} K=${K}`;
  check(`${tag}: panel echoes the chosen params`, s.nStar === nStar && s.K === K);
  check(`${tag}: M = (n*+1)·K`, s.M === (nStar + 1) * K, `M=${s.M}`);
  check(`${tag}: D = M−1`, s.D === s.M - 1, `D=${s.D}`);
  check(`${tag}: T = 2M`, s.T === 2 * s.M, `T=${s.T}`);
  check(`${tag}: cliff fires at n*+1`, s.nCliff === nStar + 1, `nCliff=${s.nCliff}`);
  check(`${tag}: meter needs D+1 points`, s.needed === s.D + 1, `needed=${s.needed}`);
  check(`${tag}: a fresh key already holds the 1 free OOD point`, s.distinct === 1);
  check(`${tag}: comparison chart is drawn against the same n*`,
    new RegExp(`through signature ${nStar}(?!\\d).*worst-case cliff at signature ${nStar + 1} when enough distinct evaluations are available\\.`).test(s.cmpAria),
    s.cmpAria.slice(-70));
}

// --- full counter accounting through a grind to the cliff ---
await gen(page, { nStar: 2, K: 3 });
const fresh = await st(page);
check("fresh key: meter reads 1 / D+1", fresh.meterTxt.replace(/\s/g, "") === `1/${fresh.needed}`, fresh.meterTxt);
check("fresh key: progressbar max = needed, now = distinct",
  fresh.ariaMax === fresh.needed && fresh.ariaNow === fresh.distinct);
check("fresh key: fill width tracks distinct/needed",
  Math.abs(fresh.fillPct - (fresh.distinct / fresh.needed) * 100) < 0.2,
  `${fresh.fillPct}% vs ${((fresh.distinct / fresh.needed) * 100).toFixed(1)}%`);
check("fresh key: callout counts agree with the meter",
  fresh.cliffSafeHave === fresh.distinct && fresh.cliffSafeNeed === fresh.needed);
check("fresh key: 'N short' = needed − distinct",
  fresh.cliffSafeShort === fresh.needed - fresh.distinct, `${fresh.cliffSafeShort}`);
check("fresh key: plot slots = revealed + OOD + empty = D+1",
  fresh.oodDots + fresh.revealDots + fresh.emptySlots === fresh.needed,
  `${fresh.oodDots}+${fresh.revealDots}+${fresh.emptySlots} vs ${fresh.needed}`);

// Failure path: exporting before the cliff cannot verify — there is not enough
// public data to reconstruct anything, and the page must say exactly that.
const early = await exportTranscript(page, "below-cliff.json");
const se = await st(page);
check("below cliff: export is marked NOT verified", /export-bad/.test(se.exportClass), se.exportClass);
check("below cliff: refusal cites the real shortfall",
  se.expShortHave === se.distinct && se.expShortNeed === se.needed,
  `${se.expShortHave}/${se.expShortNeed} vs ${se.distinct}/${se.needed}`);
check("below cliff: transcript carries only the points on screen",
  early.json.points.length === se.distinct, `${early.json.points.length} vs ${se.distinct}`);
const earlyCli = runVerifyCli(early.file);
check("below cliff: `npm run verify` also refuses it",
  earlyCli.code === 1 && /NOT VERIFIED/.test(earlyCli.out) && /insufficient points/.test(earlyCli.out),
  `exit=${earlyCli.code}`);

// The grind is the adversarial worst case the budget is sized for: every
// signature is all-fresh, so the cliff must land on signature n*+1 exactly.
const clicks = await grindToCliff(page);
const hit = await st(page);
check("grind: cliff reached in exactly n*+1 signatures",
  clicks === hit.nCliff && hit.sigCount === hit.nCliff && hit.lastSigNo === hit.nCliff,
  `clicks=${clicks} sigs=${hit.sigCount} last=#${hit.lastSigNo} nCliff=${hit.nCliff}`);
check("grind: the last signature reported all K positions fresh",
  hit.hintAllFresh === hit.K && hit.hintFresh === hit.K, hit.hintTxt);
check("grind: distinct = 1 OOD + K per signature",
  hit.distinct === 1 + hit.K * hit.sigCount, `${hit.distinct} vs 1 + ${hit.K}*${hit.sigCount}`);
check("grind: per-signature fresh counts sum to distinct − OOD",
  hit.freshSum === hit.distinct - 1, `${hit.freshSum} vs ${hit.distinct} - 1`);
check("grind: no duplicate points were revealed", hit.ledDup === 0);
check("grind: distinct crossed the cliff", hit.distinct >= hit.needed, `${hit.distinct} >= ${hit.needed}`);
check("at cliff: hint's own 'cliff reached: a ≥ b' matches the meter",
  hit.hintReachedHave === hit.distinct && hit.hintReachedNeed === hit.needed);
check("at cliff: callout counts agree with the meter",
  hit.cliffHitHave === hit.distinct && hit.cliffHitNeed === hit.needed);
check("at cliff: progressbar is clamped to needed and full",
  hit.ariaNow === Math.min(hit.distinct, hit.needed) && hit.fillPct === 100 &&
    /danger/.test(hit.fillClass));
check("at cliff: meter aria says the secret was recovered",
  /cliff reached, secret recovered/.test(hit.ariaText), hit.ariaText);
check("at cliff: plot shows min(distinct, needed) of needed points",
  hit.oodDots + hit.revealDots === Math.min(hit.distinct, hit.needed) &&
    hit.emptySlots === 0 &&
    hit.plotAria === `Cliff plot: ${Math.min(hit.distinct, hit.needed)} of ${hit.needed} points revealed`,
  hit.plotAria);

// The headline verdict, checked against M rather than against a fixed string.
check("verdict: coefficient count equals the published M",
  hit.verdictCoeffs === hit.M, `${hit.verdictCoeffs} vs M=${hit.M}`);
check("verdict: one table row per coefficient, all matching",
  hit.rowsShown === hit.M && hit.rowsMatch === hit.M && Number.isNaN(hit.rowsMore),
  `${hit.rowsShown} rows, ${hit.rowsMatch} match, M=${hit.M}`);

// --- the exported transcript is public-only, and audits offline ---
const good = await exportTranscript(page, "honest.json");
const sg = await st(page);
check("export filename is keyed to the public root hint",
  /^jevil-transcript-jv-[0-9a-f]+\.json$/.test(good.suggested), good.suggested);
check("export: in-browser result counts the same points as the meter",
  sg.expOkPts === sg.distinct && /export-ok/.test(sg.exportClass),
  `${sg.expOkPts} vs ${sg.distinct}`);
check("export: transcript params match the key panel",
  good.json.params.nStar === sg.nStar && good.json.params.K === sg.K &&
    good.json.params.M === sg.M && good.json.params.D === sg.D &&
    good.json.params.T === sg.T && good.json.params.nCliff === sg.nCliff);
check("export: transcript point count matches the on-screen distinct count",
  good.json.points.length === sg.distinct, `${good.json.points.length} vs ${sg.distinct}`);
check("export: transcript declares the field in use", good.json.field === "base");
// "Only public data — no secret": the true coefficients are on screen in the
// recovery table, so assert none of them appears anywhere in the file.
const words = new Set([
  ...good.json.ood.x, ...good.json.ood.y,
  ...good.json.points.flatMap((p) => [...p.x, ...p.y]),
]);
const secretDecimals = sg.trueCoeffs
  .filter((h) => /^0x[0-9a-f]+$/.test(h))
  .map((h) => BigInt(h).toString());
check("export: every true coefficient was read off the recovery table",
  secretDecimals.length === sg.M, `${secretDecimals.length} vs ${sg.M}`);
check("export: no secret coefficient appears in the transcript",
  secretDecimals.every((d) => !words.has(d)));
check("export: transcript has no coefficient or seed field",
  !/"coeffs"|"seed"/.test(readFileSync(good.file, "utf8")));

const goodCli = runVerifyCli(good.file);
// WITHOUT an anchor the CLI must NOT say "VERIFIED": the only fingerprint it can
// compare against lives in the same file, so the claim is internal consistency.
check("`npm run verify` unanchored reports INTERNALLY CONSISTENT, not VERIFIED",
  goodCli.code === 0
    && /~ INTERNALLY CONSISTENT/.test(goodCli.out)
    && !/✓ VERIFIED/.test(goodCli.out),
  `exit=${goodCli.code}`);
check("…and says outright that this is not proof of provenance",
  /NOT proof the transcript belongs to any particular key/.test(goodCli.out));
check("CLI recovers the file's fingerprint from public data alone",
  /fingerprint in file:  ([0-9a-f]+)/.exec(goodCli.out)?.[1] ===
    /fingerprint recovered: ([0-9a-f]+)/.exec(goodCli.out)?.[1]);

// WITH the fingerprint read off the KEY PANEL — not out of the file — it becomes
// a statement about which key this transcript belongs to.
const panelFingerprint = (await page.textContent("#key-fingerprint")).trim();
check("the key panel shows the full 64-hex public fingerprint",
  /^[0-9a-f]{64}$/.test(panelFingerprint), panelFingerprint.slice(0, 20));
const anchoredCli = runVerifyCli(good.file, panelFingerprint);
check("`npm run verify --expected-fingerprint` (from the panel) reports a coefficient fingerprint match",
  anchoredCli.code === 0 && /✓ COEFFICIENT FINGERPRINT MATCH/.test(anchoredCli.out),
  `exit=${anchoredCli.code}`);
// …and a wrong anchor must be refused, or the flag would be decoration.
const wrongAnchor = "0".repeat(64);
const badAnchorCli = runVerifyCli(good.file, wrongAnchor);
check("a WRONG expected fingerprint is refused [ANCHOR_MISMATCH]",
  badAnchorCli.code === 1 && /ANCHOR_MISMATCH/.test(badAnchorCli.out),
  `exit=${badAnchorCli.code}`);
check("CLI reports the same point counts the page did",
  new RegExp(`points:\\s+${sg.distinct} distinct / ${sg.needed} needed`).test(goodCli.out));

// Tamper path: flip one revealed evaluation and the fingerprint no longer
// reproduces — the transcript is not a stored answer, it is recomputed.
const tampered = JSON.parse(readFileSync(good.file, "utf8"));
tampered.points[0].y[0] = (BigInt(tampered.points[0].y[0]) + 1n).toString();
const tamperFile = join(WORK, "tampered.json");
writeFileSync(tamperFile, JSON.stringify(tampered));
const tamperCli = runVerifyCli(tamperFile);
check("tampered transcript: `npm run verify` reports NOT VERIFIED",
  tamperCli.code === 1 && /NOT VERIFIED/.test(tamperCli.out), `exit=${tamperCli.code}`);
check("tampered transcript: recovered fingerprint diverges from the file's",
  /fingerprint in file:  ([0-9a-f]+)/.exec(tamperCli.out)?.[1] !==
    /fingerprint recovered: ([0-9a-f]+)/.exec(tamperCli.out)?.[1]);
// A transcript of the wrong shape is refused before any interpolation happens.
const alienFile = join(WORK, "alien.json");
writeFileSync(alienFile, JSON.stringify({ ...tampered, scheme: "not-jevil" }));
const alienCli = runVerifyCli(alienFile);
check("foreign transcript: CLI refuses it as not a jevil transcript",
  alienCli.code === 1 && /not a crypto-lab-jevil transcript/.test(alienCli.out),
  `exit=${alienCli.code}`);

// ------------------------------------------------------------------------
// What the page CLAIMS about what is hidden. Each of these was false as
// rendered: the count is finite in a finite field, and "unlimited computing
// power" is defeated by the page's own published fingerprint plus a
// deterministic key derivation.
// ------------------------------------------------------------------------
await gen(page, { nStar: 3, K: 3 });
const cliffPanel = (await page.textContent("#panel-cliff")).replace(/\s+/g, " ");
// "infinitely many" may appear ONLY as something the page denies. Asserting the
// substring is absent would be satisfied by deleting the correction too.
const infinitelyClaims = [...cliffPanel.matchAll(/(.{0,12})infinitely many/gi)]
  .filter((m) => !/not\s*[\u201c"']?$/i.test(m[1]));
check("the cliff panel never ASSERTS 'infinitely many' in a finite field",
  infinitelyClaims.length === 0, JSON.stringify(infinitelyClaims.map((m) => m[0])));
check("…and it does say the phrase, as a correction",
  /not [\u201c"']?infinitely many/i.test(cliffPanel));
check("…and states the actual finite count |F|^(D+1-m)",
  /\|F\|/.test(cliffPanel) && /D\+1.{0,3}m/.test(cliffPanel));
check("…and scopes the claim to the evaluations alone",
  /from the revealed evaluations alone/i.test(cliffPanel));
check("…and names what the whole public key still leaks to an unbounded adversary",
  /coefficient fingerprint/i.test(cliffPanel)
    && /unbounded|unlimited/i.test(cliffPanel)
    && /enumerate/i.test(cliffPanel));
check("no panel still promises unlimited computing power cannot tell which is f",
  !/unlimited computing power can't tell/i.test(await page.textContent("main")));

// The live status must PRINT the computed count, and that count must fall as
// points accumulate — not a fixed word.
const q = (1n << 64n) - (1n << 32n) + 1n;
const countOf = async () => {
  const status = await page.textContent("#cliff-status");
  const m = /Exactly (\d+)\^(\d+) polynomials of degree at most (\d+)/.exec(status);
  const meter = /(\d+)\s*\/\s*(\d+)/.exec(await page.textContent("#meter-count"));
  if (!m || !meter) return null;
  const free = Number(meter[2]) - Number(meter[1]);
  check("exact count uses the field order and one free coefficient per missing point",
    BigInt(m[1]) === q && Number(m[2]) === free && Number(m[3]) === Number(meter[2]) - 1);
  return BigInt(m[1]) ** BigInt(m[2]);
};
const c0 = await countOf();
check("below cliff the status prints a concrete candidate count", c0 !== null);
await page.fill("#msg", "count-shrink-probe");
await page.click("#btn-sign");
await page.waitForTimeout(150);
const c1 = await countOf();
check("the exact count shrinks as distinct points accumulate",
  c0 !== null && c1 !== null && c1 < c0);
await grindToCliff(page);
check("at the cliff the status stops offering alternatives",
  !/Exactly \d+\^/.test(await page.textContent("#cliff-status")));

// The K selector must not call a single parameter a security grade.
const keyPanel = (await page.textContent("#panel-key")).replace(/\s+/g, " ");
check("K=16 is labelled the paper's parameter value, not a 'security grade'",
  !/security grade/i.test(keyPanel) && /parameter value/i.test(keyPanel));
check("…and the panel says K alone does not make a configuration secure",
  /K=16 matches one parameter from the paper/i.test(keyPanel)
    && /also relies on its full parameter set, zk-WHIR commitment/i.test(keyPanel)
    && /lesson omits those cryptographic mechanisms/i.test(keyPanel));

// The ~124-bit figure belongs to the paper's full construction, not this page.
const hero = (await page.textContent(".cl-hero-why-text")).replace(/\s+/g, " ");
check("the 124-bit claim is scoped to the paper's full construction",
  // The hero says "The paper derives about 124-bit classical security ... for
  // its full construction", which is the scoping this check wants; it is only
  // the literal possessive that moved.
  /124/.test(hero) && /paper/i.test(hero) && /full construction/i.test(hero));

// The same scoping applies to the social-preview metadata: og:description said
// "the key is ~124-bit safe" with nothing to hang the number on, and outlived
// the hero correction. Dropping the number entirely would also pass — what must
// not ship is an unscoped 124.
const ogDesc = (await page.getAttribute('meta[property="og:description"]', "content")) ?? "";
check("the social-preview description scopes any 124-bit claim to the paper",
  !/124/.test(ogDesc) || /paper/i.test(ogDesc), ogDesc);

// The priority claim is the paper's, and knowledge-scoped.
const claim = (await page.textContent(".claim")).replace(/\s+/g, " ");
check("the 'first FTS' priority claim is attributed and knowledge-scoped",
  /to the author's knowledge/i.test(claim) && /paper's, not this lab's/i.test(claim));

// The comparison chart must not read as a measurement.
const cmpNote = (await page.textContent(".cmp-note")).replace(/\s+/g, " ");
check("the soft-vs-sharp chart is labelled schematic, not measured",
  /schematic, not measured/i.test(cmpNote)
    && /negligible, not zero/i.test(cmpNote)
    && /does not measure a forgery probability/i.test(cmpNote));

// --- dark is the only theme, and it survives a reload ---
// Both ids: the shared header toggle that was removed fleet-wide, and this
// lab's own older `#theme-toggle`, which stayed fully wired long after the
// sweep and was inert only because index.html hid it with `display:none`.
check("no theme toggle is shipped",
  (await page.locator("#cl-theme-toggle, #theme-toggle, .theme-toggle").count()) === 0);
await page.reload({ waitUntil: "networkidle" });
check("dark theme persists across reload", (await page.getAttribute("html", "data-theme")) === "dark");

check("no console/page errors", errs.length === 0, errs.join("; "));
await ctx.close();

// --- mobile ---
const mctx = await browser.newContext({ ...devices["iPhone 12"] });
const mp = await mctx.newPage();
await mp.goto(URL, { waitUntil: "networkidle" });
const ov = await mp.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
check("no horizontal scroll on mobile", ov.sw <= ov.cw + 1, `sw=${ov.sw} cw=${ov.cw}`);
await scan(mp, "mobile/fresh");
await mctx.close();

await browser.close();
await stopOwnServer();
console.log(fails === 0 ? "\nE2E ALL PASS" : `\n${fails} FAILURE(S)`);
process.exit(fails === 0 ? 0 : 1);
