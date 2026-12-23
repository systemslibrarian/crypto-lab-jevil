import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('the key panel distinguishes coefficient slots from the degree bound', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto('.');
  const panel = page.locator('#panel-key');
  const slots = panel.locator('.kv').filter({ hasText: 'coefficient slots M' });
  const bound = panel.locator('.kv').filter({ hasText: 'degree bound D' });
  await expect(slots.locator('code')).toHaveText('12');
  await expect(bound.locator('code')).toHaveText('11');
  await expect(panel).toContainText('largest exponent with a nonzero coefficient');
  await page.getByLabel('Positions / sig').selectOption('4');
  await expect(panel.locator('#param-pending')).toContainText('K=3');
  await expect(bound.locator('code')).toHaveText('11');
  await panel.getByRole('button', { name: 'Generate key' }).press('Enter');
  await expect(slots.locator('code')).toHaveText('16');
  await expect(bound.locator('code')).toHaveText('15');
  await expect(panel.locator('#param-pending')).toBeHidden();
  const scan = await new AxeBuilder({ page }).include('#panel-key')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(scan.violations).toEqual([]);
});

test('the research notice scopes the disputed Jevil security claim', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto('.');
  const notice = page.getByRole('region', { name: 'Research status' });
  await expect(notice).toContainText('within Jevil’s stated query budget for the profile it studied');
  await expect(notice).toContainText('no independent human technical verification');
  await expect(notice.getByRole('link', { name: 'December 2026 preprint, §7.4' }))
    .toHaveAttribute('href', 'https://opencryptology.org/2026/3284.pdf#page=21');
  await expect(page.locator('.cl-hero-why-text')).toContainText('Later research challenges that claim');
  await expect(page.locator('#panel-compare').getByRole('img')).toHaveAccessibleName(/later research disputes/);
  const scan = await new AxeBuilder({ page }).include('#research-status')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(scan.violations).toEqual([]);
});

test('the glossary distinguishes Jevil’s quantum assumptions from the demo', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto('.');
  await page.locator('.glossary > summary').press('Enter');
  const glossary = page.locator('.glossary');
  await expect(glossary.getByText('The 128-bit quantum target uses different parameters', { exact: false })).toBeVisible();
  await expect(glossary).toContainText('conjectural quantum soundness');
  await expect(glossary).toContainText('The classroom demo illustrates finite-field geometry.');
  await expect(glossary).toContainText('the larger mode uses a degree-four extension');
  await expect(glossary.getByRole('link', { name: 'Jevil preprint §6.4' })).toHaveAttribute('href', 'https://opencryptology.org/2026/1103.pdf#page=25');
  const scan = await new AxeBuilder({ page }).include('.glossary')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(scan.violations).toEqual([]);
});

test('the glossary and figure distinguish the classroom count from a proof', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto('.');
  await page.locator('.glossary > summary').press('Enter');
  await expect(page.locator('.glossary')).toContainText('maximum number of signing operations allowed by the paper’s policy');
  await expect(page.locator('.glossary')).toContainText('under its soundness assumptions');
  await expect(page.locator('.plot-caption')).toContainText('Panel 04 compares the reconstructed coefficients');
  const cliffScope = page.locator('#panel-cliff .scope-note');
  await expect(cliffScope).toContainText('fingerprint is a consistency check on a reconstructed coefficient vector');
  await expect(cliffScope).toContainText('separate polynomial commitment and proof layer to enforce the degree bound');
  await expect(page.locator('.plot-caption')).not.toContainText('binding proof');
  await expect(page.locator('#panel-key')).toContainText('conditional security analysis');
  const scan = await new AxeBuilder({ page }).include('#panel-key').include('.plot-caption').include('.glossary').include('#panel-cliff .scope-note')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(scan.violations).toEqual([]);
});

test('the schematic scopes the curve to reuse of one HORS key', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto('.');
  const panel = page.locator('#panel-compare');
  const domain = panel.locator('#compare-domain');
  await expect(domain).toHaveText('T = 24');
  await expect(panel).toContainText('reference configuration');
  await expect(panel.locator('.cmp-note code sup').filter({ hasText: /^30$/ })).toBeVisible();
  await expect(panel).toContainText('repeated use of one HORS key');
  await expect(panel).toContainText('one fresh hash output');
  await expect(panel).toContainText('The HORS curve omits attempts to guess an unrevealed secret value.');
  await expect(panel).toContainText('does not estimate SLH-DSA security across signatures');
  await expect(panel.getByRole('img')).toHaveAccessibleName(/per-message reuse bound for one HORS key/);
  await expect(panel.getByRole('link', { name: 'FIPS 205 §9' }))
    .toHaveAttribute('href', 'https://csrc.nist.gov/pubs/fips/205/final');
  const tradeoffs = panel.locator('#limited-use-tradeoffs');
  await expect(tradeoffs).toBeVisible();
  await expect(tradeoffs).toContainText('signer and verifier need to stay in sync');
  await expect(tradeoffs).toContainText('repeatedly using one HORS key');
  await expect(tradeoffs.getByRole('link', { name: 'MUM-HORS' }))
    .toHaveAttribute('href', 'https://doi.org/10.1016/j.iot.2025.101694');
  const stateful = page.locator('#stateful-leaf-policy');
  await expect(stateful).toContainText('Each signature uses a fresh one-time leaf');
  await expect(stateful).toContainText('save the next leaf index before releasing the signature');
  await expect(stateful).toContainText('Verifying one signature does not establish whether its leaf was previously used');

  const before = await panel.locator('.cmp-soft').getAttribute('d');
  await page.locator('#sel-nstar').selectOption('1');
  await expect(domain).toHaveText('T = 24');
  await page.locator('#btn-gen').click();
  await expect(domain).toHaveText('T = 12');
  await expect.poll(() => panel.locator('.cmp-soft').getAttribute('d')).not.toBe(before);
  const scan = await new AxeBuilder({ page }).include('#panel-compare')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(scan.violations).toEqual([]);
});

test('keyboard readers can inspect the chart values for the active classroom parameters', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto('.');
  const panel = page.locator('#panel-compare');
  const disclosure = panel.getByText('Read chart values', { exact: true });
  await disclosure.press('Enter');
  const table = panel.getByRole('table', { name: 'Comparison at whole signature counts' });
  const row = (count: number) => table.getByRole('row').filter({
    has: page.getByRole('rowheader', { name: String(count), exact: true }),
  });
  await expect(table).toBeVisible();
  await expect(table.getByRole('columnheader', { name: 'HORS reuse bound per message (rounded)' })).toBeVisible();
  await expect(row(0).getByRole('cell').first()).toHaveText('0');
  await expect(row(1)).toContainText('0.001953');
  await expect(row(4)).toContainText('Cliff if enough distinct points are available');
  await page.locator('#sel-nstar').selectOption('1');
  await expect(row(1)).toContainText('0.001953');
  await page.locator('#btn-gen').press('Enter');
  await expect(row(1)).toContainText('0.01563');
  await expect(row(2)).toContainText('Cliff if enough distinct points are available');
  await expect(row(4)).toHaveCount(0);
  const scan = await new AxeBuilder({ page }).include('#panel-compare')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(scan.violations).toEqual([]);
});

test('the domain note distinguishes classroom powers from the paper subgroup', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto('.');
  const scope = page.locator('#demo-domain-scope');
  await expect(scope).toContainText('distinct powers of the base-field generator');
  await expect(scope).toContainText('subgroup of exactly T elements');
  await page.locator('#sel-field').selectOption('tower');
  await page.locator('#btn-gen').press('Enter');
  await expect(scope).toContainText('The quartic mode embeds that same generator');
  const scan = await new AxeBuilder({ page }).include('#demo-domain-scope')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(scan.violations).toEqual([]);
});

test('a failed classroom key refresh identifies the previous evidence', async ({ page }) => {
  await page.addInitScript(() => {
    const getRandomValues = Crypto.prototype.getRandomValues;
    let unavailable = false;
    document.addEventListener('classroom-rng-unavailable', () => { unavailable = true; });
    document.addEventListener('classroom-rng-restored', () => { unavailable = false; });
    Crypto.prototype.getRandomValues = function <T extends ArrayBufferView | null>(input: T): T {
      if (unavailable) throw new Error('Fixture unavailable');
      return getRandomValues.call(this, input) as T;
    };
  });
  await page.goto('.');
  const panel = page.locator('#panel-key');
  const meter = page.locator('#meter-count');
  const fingerprint = page.locator('#key-fingerprint');
  const status = panel.locator('#key-generation-status');
  await expect(fingerprint).toHaveText(/^[\da-f]{64}$/);
  const previous = await fingerprint.textContent();
  await expect(meter).toHaveText('1 / 12');
  await panel.locator('#sel-nstar').selectOption('1');
  await page.evaluate(() => document.dispatchEvent(new Event('classroom-rng-unavailable')));
  await panel.locator('#btn-gen').press('Enter');
  await expect(status).toContainText('previous key and its results are still active');
  await expect(fingerprint).toHaveText(previous!);
  await expect(meter).toHaveText('1 / 12');
  await expect(panel.locator('#param-pending')).toContainText('n*=3');
  await page.evaluate(() => document.dispatchEvent(new Event('classroom-rng-restored')));
  const audit = await new AxeBuilder({ page }).include('#panel-key')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(audit.violations).toEqual([]);
  await panel.locator('#btn-gen').press('Enter');
  await expect(status).toContainText('New classroom key ready');
  await expect(fingerprint).not.toHaveText(previous!);
  await expect(meter).toHaveText('1 / 6');
  await expect(panel.locator('#key-out')).toContainText('All choices here are for visualization');
});

test('the export control describes what threshold data discloses', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto('.');
  const ledger = page.locator('#panel-ledger');
  await expect(page.locator('.fp-line')).toContainText('checks that every listed evaluation fits the polynomial');
  await expect(page.locator('.fp-line')).toContainText('Signature verification is outside its scope');
  const exportButton = ledger.getByRole('button', { name: 'Export public recovery transcript & check' });
  await expect(exportButton).toHaveAccessibleDescription(/D\+1 distinct evaluations disclose the demo’s secret polynomial/);
  await expect(ledger.locator('#export-disclosure')).toBeVisible();
  await expect(ledger.getByRole('status')).toBeEmpty();
  const scan = await new AxeBuilder({ page }).include('#panel-ledger')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(scan.violations).toEqual([]);
});

test('the glossary scopes the unforgeability game and distinguishes point and operation counts', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto('.');
  await page.locator('.glossary > summary').press('Enter');
  const glossary = page.locator('.glossary');
  await expect(glossary).toContainText('message never submitted to the signing oracle');
  await expect(glossary).toContainText('caps those signing queries at n*');
  await expect(glossary.getByRole('link', { name: 'Jevil’s Definition 2' }))
    .toHaveAttribute('href', 'https://opencryptology.org/2026/1103.pdf#page=7');
  await expect(glossary).toContainText('reduces by one the number of distinct in-domain points needed');
  await expect(glossary).toContainText('earliest possible threshold is still signing operation n*+1');
  await expect(page.locator('#panel-ledger .export-hint')).toContainText('fingerprint stored in the file');
});

test('the budget explanation includes relying parties and separate usage controls', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto('.');
  const policy = page.locator('#jevil-budget-policy');
  await expect(policy).toContainText('distinct-point threshold');
  await expect(policy).toContainText('Relying parties then lose confidence');
  await expect(policy).toContainText('needs a usage policy that stops signing at n*');
  await expect(policy).toContainText('one valid signature on its own cannot establish how many operations');
  const scan = await new AxeBuilder({ page }).include('#jevil-budget-policy')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(scan.violations).toEqual([]);
});

test('sampling and wire format stay scoped to classroom values', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto('.');
  const format = page.locator('#demo-format-scope');
  await expect(format).toBeVisible();
  await expect(format).toContainText('decimal coordinates and illustrative SHAKE256 sampling');
  await expect(format).toContainText('length-prefixed hash inputs and rejection sampling');
  await expect(format.getByRole('link', { name: /Jevil preprint/ })).toHaveAttribute('href', 'https://opencryptology.org/2026/1103.pdf#page=10');
  await expect(page.locator('#panel-sign')).toContainText('regardless of repeats');
  await page.locator('#sel-field').selectOption('tower');
  await page.locator('#btn-gen').press('Enter');
  await expect(format).toBeVisible();

  const scan = await new AxeBuilder({ page }).include('#panel-key').include('#panel-sign')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(scan.violations).toEqual([]);
});

test('ordinary signing records the exact text and byte length below the cliff', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto('.');
  await page.locator('#sel-nstar').selectOption('3');
  await page.locator('#sel-k').selectOption('2');
  await page.locator('#btn-gen').press('Enter');
  const meter = page.locator('#meter-count');
  await expect(meter).toHaveText('1 / 8');
  const input = page.getByRole('textbox', { name: 'Message to sign' });
  const status = page.locator('#sign-hint');
  const labels = page.locator('.led-tag').filter({ hasText: /^signature #/ });
  for (const [index, message] of ['café', 'café  ', ''].entries()) {
    await input.fill(message);
    await input.press('Enter');
    await expect(labels).toHaveCount(index + 1);
    const length = Buffer.byteLength(message, 'utf8');
    const expected = `${JSON.stringify(message)} (${length} UTF-8 bytes)`;
    await expect(status).toContainText(expected);
    expect(await labels.nth(index).locator('.signed-message').textContent()).toBe(JSON.stringify(message));
    await expect(labels.nth(index)).toContainText(expected);
    await expect(input).toBeFocused();
  }
  await expect(meter).toHaveText(/^[1-7] \/ 8$/);
  const scan = await new AxeBuilder({ page }).include('#panel-sign').include('#panel-ledger')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(scan.violations).toEqual([]);
});

test('ordinary signing preserves message line breaks and their UTF-8 byte count', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('.');
  await expect(page.locator('#meter-count')).toHaveText('1 / 12');
  const input = page.getByRole('textbox', { name: 'Message to sign' });
  const labels = page.locator('.led-tag').filter({ hasText: /^signature #/ });
  const display = 'café\nreading room';
  await input.fill('café\r\nreading room');
  await expect(input).toHaveValue(display);
  await input.press('Enter');
  const expected = `${JSON.stringify(display)} (${Buffer.byteLength(display, 'utf8')} UTF-8 bytes)`;
  await expect(page.locator('#sign-hint')).toContainText(expected);
  await expect(labels.first()).toContainText(expected);

  await input.fill('second line');
  await input.press('End');
  await input.press('Shift+Enter');
  await expect(input).toHaveValue('second line\n');
  await expect(labels).toHaveCount(1);
  await expect(input).toBeFocused();
  const scan = await new AxeBuilder({ page }).include('#panel-sign')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(scan.violations).toEqual([]);
});

for (const { action, event } of [
  { action: 'confirming composed text', event: { isComposing: true } },
  { action: 'finishing IME conversion', event: { keyCode: 229 } },
  { action: 'holding Enter', event: { repeat: true } },
]) {
  test(`the message shortcut ignores Enter when ${action}`, async ({ page }) => {
    await page.goto('.');
    const meter = page.locator('#meter-count');
    await expect(meter).toHaveText('1 / 12');
    const input = page.getByRole('textbox', { name: 'Message to sign' });
    const labels = page.locator('.led-tag').filter({ hasText: /^signature #/ });
    await input.fill('neko');
    await input.dispatchEvent('keydown', { key: 'Enter', ...event, cancelable: true });

    await input.fill('猫');
    await input.press('Enter');
    await expect(labels).toHaveCount(1);
    await expect(labels.first()).toContainText('"猫" (3 UTF-8 bytes)');
    await expect(meter).toHaveText('4 / 12');
    await expect(input).toBeFocused();
  });
}
