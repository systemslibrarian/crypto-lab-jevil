import { expect, test } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

test('the free point counts and an early download does not establish recovery', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('.')
  const publicPoint = page.locator('#key-out .ood-line')
  await expect(publicPoint).toContainText('one fewer distinct in-domain evaluation')
  await expect(publicPoint).toContainText('earliest possible signature number for the displayed values of K')

  const button = page.getByRole('button', { name: /Export public recovery transcript/ })
  const [download] = await Promise.all([page.waitForEvent('download'), button.click()])
  expect(download.suggestedFilename()).toMatch(/^jevil-transcript-/)
  const status = page.locator('#export-result')
  await expect(status).toContainText('Transcript downloaded.')
  await expect(status).toContainText('Not verified')
  await expect(status).toContainText('1 distinct of 12 needed')
  const { violations } = await new AxeBuilder({ page }).include('.export-row').include('#export-result')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(violations).toEqual([])
})
