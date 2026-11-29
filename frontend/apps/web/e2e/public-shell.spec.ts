import { expect, test, type Page, type TestInfo } from '@playwright/test'

async function screenshot(page: Page, testInfo: TestInfo, width: number, name: string) {
  await page.screenshot({ path: testInfo.outputPath(`${width}px-${name}.png`), fullPage: true })
}

test('public navbar footer and floating call work at desktop and mobile widths', async ({ page }, testInfo) => {
  test.setTimeout(60_000)

  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 })
    await page.goto('/')
    await expect(page.getByRole('link', { name: 'Gari Poa' }).first()).toBeVisible()
    await expect(page.getByRole('link', { name: 'Call us' })).toBeVisible()

    if (width <= 1024) {
      await page.getByRole('button', { name: 'Open navigation menu' }).click()
      await expect(page.getByRole('navigation', { name: 'Primary navigation' }).or(page.getByRole('navigation')).first()).toBeVisible()
      await screenshot(page, testInfo, width, 'navbar-drawer')
      await page.getByRole('button', { name: 'Close navigation menu' }).click()
    } else {
      await expect(page.getByRole('link', { name: 'Vehicles', exact: true }).first()).toBeVisible()
      await screenshot(page, testInfo, width, 'navbar-footer')
    }

    await page.locator('footer').scrollIntoViewIfNeeded()
    await expect(page.getByText('hello@garipoa.co.ke')).toBeVisible()
    await screenshot(page, testInfo, width, 'footer')

    const dimensions = await page.locator('body').evaluate((element) => ({
      client: element.clientWidth,
      scroll: element.scrollWidth,
    }))
    if (dimensions.scroll > dimensions.client) {
      console.log(await page.evaluate(() => Array.from(document.querySelectorAll<HTMLElement>('body *'))
        .map((element) => {
          const rect = element.getBoundingClientRect()
          return { tag: element.tagName, className: element.className, left: rect.left, right: rect.right, width: rect.width }
        })
        .filter((item) => item.right > document.documentElement.clientWidth + 1 || item.left < -1)
        .slice(0, 20)))
    }
    expect(dimensions.scroll).toBeLessThanOrEqual(dimensions.client)
  }
})
