import { expect, test, type Page, type TestInfo } from '@playwright/test'

async function screenshot(page: Page, testInfo: TestInfo, width: number, name: string) {
  await page.screenshot({ path: testInfo.outputPath(`${width}px-${name}.png`), fullPage: true })
}

test('customer auth pages render at desktop and mobile widths', async ({ page }, testInfo) => {
  test.setTimeout(60_000)

  await page.route('**/api/v1/auth/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    const data = path.endsWith('/me')
      ? { id: 'customer-1', email: 'jane@example.com', full_name: 'Jane Customer', phone: '254712345678', role: 'customer', is_active: true, avatar_url: null }
      : path.endsWith('/register')
        ? { access_token: 'test-token', user: { id: 'customer-1', email: 'jane@example.com', full_name: 'Jane Customer', phone: '254712345678', role: 'customer', is_active: true, avatar_url: null } }
        : path.endsWith('/login')
          ? { access_token: 'test-token', user: { id: 'customer-1', email: 'jane@example.com', full_name: 'Jane Customer', phone: '254712345678', role: 'customer', is_active: true, avatar_url: null } }
          : { message: 'If an account exists for that email, a reset link has been sent.' }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data, error: null }) })
  })

  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 })

    await page.goto('/login')
    await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
    await screenshot(page, testInfo, width, 'login')

    await page.goto('/register')
    await expect(page.getByRole('heading', { name: 'Create an account' })).toBeVisible()
    await screenshot(page, testInfo, width, 'register')

    await page.goto('/forgot-password')
    await expect(page.getByRole('heading', { name: 'Forgot password' })).toBeVisible()
    await screenshot(page, testInfo, width, 'forgot-password')

    await page.goto('/reset-password/test-token')
    await expect(page.getByRole('heading', { name: 'Reset password' })).toBeVisible()
    await screenshot(page, testInfo, width, 'reset-password')
  }
})
