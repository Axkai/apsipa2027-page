import { test, expect } from '@playwright/test'

test.describe('Frontend', () => {
  test('can load homepage', async ({ page }) => {
    const response = await page.goto('http://localhost:3000')
    expect(response?.status()).toBe(200)
    const heading = page.locator('h1').first()
    await expect(heading).toBeVisible()
    await expect(heading).toContainText(/APSIPA/i)
  })
})
