import { expect, test, type Page, type TestInfo } from '@playwright/test'

const vehicleId = 'car-123'
const reference = 'BK-2612-0010'
const pickup = '2026-12-01T10:00:00+03:00'
const returning = '2026-12-05T10:00:00+03:00'
const bookingData = {
  reference,
  status: 'Confirmed',
  vehicle_id: vehicleId,
  pickup_at: '2026-12-01T07:00:00Z',
  return_at: '2026-12-05T07:00:00Z',
  hold_expires_at: '2026-11-29T12:00:00Z',
  total_kes: 120000,
  pricing_snapshot: {},
}

async function screenshot(page: Page, testInfo: TestInfo, width: number, name: string) {
  await page.screenshot({
    path: testInfo.outputPath(`${width}px-${name}.png`),
    fullPage: true,
  })
}

test('checkout steps and M-Pesa states render at desktop and mobile widths', async ({ page }, testInfo) => {
  test.setTimeout(120_000)
  let paymentStatus = 'Pending'
  let paymentNumber = 0

  await page.route('**/api/v1/public/**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const path = url.pathname
    const json = (data: unknown) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data, error: null }),
    })

    if (path === `/api/v1/public/vehicles/${vehicleId}` && request.method() === 'GET') {
      await json({
        id: vehicleId,
        plate_number: 'KCA 123A',
        brand: 'Toyota',
        model: 'RAV4',
        year: 2023,
        category: 'SUV',
        transmission: 'Automatic',
        fuel: 'Petrol',
        seats: 5,
        bags: 3,
        daily_rate_kes: 20000,
        deposit_kes: 20000,
        mileage_cap_km: 300,
        insurance_expiry: '2027-01-01',
        specs: null,
        status: 'Available',
        insurance_expired: false,
        created_at: '2026-01-01T00:00:00Z',
        photos: [{ id: 'photo-1', url: '', caption: 'Exterior', sort_order: 0 }],
        booked_ranges: [],
      })
    } else if (path === `/api/v1/public/vehicles/${vehicleId}/photos/photo-1`) {
      await route.fulfill({
        status: 200,
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="150"><rect width="100%" height="100%" fill="#dfe8df"/><text x="20" y="80">Toyota RAV4</text></svg>',
      })
    } else if (path === '/api/v1/public/quotes/calculate') {
      await json({
        vehicle_id: vehicleId,
        daily_rate_kes: 20000,
        days: 4,
        base_rental_kes: 80000,
        chauffeur_zone: null,
        chauffeur_days: 0,
        chauffeur_rate_kes: 0,
        chauffeur_fee_kes: 0,
        extras: [],
        taxable_subtotal_kes: 80000,
        vat_percent: 16,
        vat_kes: 12800,
        deposit_kes: 20000,
        total_due_kes: 112800,
      })
    } else if (path === '/api/v1/public/bookings' && request.method() === 'POST') {
      await json(bookingData)
    } else if (path === '/api/v1/public/payments/stk-push' && request.method() === 'POST') {
      paymentNumber += 1
      paymentStatus = 'Pending'
      await json({
        payment_id: `payment-${paymentNumber}`,
        checkout_request_id: `checkout-${paymentNumber}`,
        status: 'Pending',
      })
    } else if (/\/api\/v1\/public\/payments\/payment-\d+\/status$/.test(path)) {
      await json({
        payment_id: path.match(/payment-\d+/)?.[0],
        checkout_request_id: `checkout-${paymentNumber}`,
        status: paymentStatus,
        message: paymentStatus === 'Pending' ? 'Check your phone and enter your M-Pesa PIN.' : `Payment ${paymentStatus.toLowerCase()}.`,
        result_code: null,
        result_desc: null,
        booking_status: paymentStatus === 'Paid' ? 'Confirmed' : 'Reserved',
        amount_due_kes: 112800,
        amount_paid_kes: paymentStatus === 'Paid' ? 112800 : 0,
        amount_mismatch: false,
        refund_required: false,
        mpesa_receipt: paymentStatus === 'Paid' ? 'QK123ABC' : null,
        phone_masked: '2547 XXX 678',
      })
    } else if (path === `/api/v1/public/bookings/${reference}`) {
      await json({
        ...bookingData,
        payment_status: 'Paid',
        mpesa_receipt: 'QK123ABC',
        refund_required: false,
        trip_status: null,
        driver_name: null,
        driver_phone: null,
      })
    } else {
      await route.fulfill({ status: 404, json: { success: false, data: null, error: { message: 'Unexpected test request' } } })
    }
  })

  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 })
    await page.goto(`/checkout?vehicleId=${vehicleId}&pickup=${encodeURIComponent(pickup)}&return=${encodeURIComponent(returning)}`)
    await expect(page.getByRole('heading', { name: 'Your details' })).toBeVisible()
    await page.getByLabel('Full name').fill('Jane Customer')
    await page.getByLabel('Phone number').fill('0712345678')
    await page.getByRole('textbox', { name: 'Email', exact: true }).fill('jane@example.com')
    await page.getByLabel('National ID / Passport number').fill('12345678')
    await page.getByLabel('Pickup location').fill('Jomo Kenyatta Airport')
    await screenshot(page, testInfo, width, 'step-1-details')

    await page.getByRole('button', { name: 'Continue to review' }).click()
    await expect(page.getByRole('heading', { name: 'Review & pay' })).toBeVisible()
    await expect(page.getByText('Tue 01 Dec 2026, 10:00')).toBeVisible()
    await expect(page.getByText('Sat 05 Dec 2026, 10:00')).toBeVisible()
    await screenshot(page, testInfo, width, 'step-2-review')

    await page.getByRole('button', { name: /Pay KES/ }).click()
    await expect(page.getByRole('heading', { name: 'Check your phone' })).toBeVisible()
    await screenshot(page, testInfo, width, 'step-3-pending')

    for (const status of ['Cancelled', 'Timeout', 'Failed']) {
      paymentStatus = status
      await expect(page.getByRole('heading', {
        name: status === 'Cancelled' ? 'Payment cancelled' : status === 'Timeout' ? 'Request timed out' : 'Payment unsuccessful',
      })).toBeVisible({ timeout: 6000 })
      await screenshot(page, testInfo, width, `step-3-${status.toLowerCase()}`)
      await page.getByRole('button', { name: 'Try again' }).click()
      await expect(page.getByRole('heading', { name: 'Review & pay' })).toBeVisible()
      await page.getByRole('button', { name: /Pay KES/ }).click()
      await expect(page.getByRole('heading', { name: 'Check your phone' })).toBeVisible()
    }

    paymentStatus = 'Paid'
    await expect(page.getByRole('heading', { name: 'Booking confirmed' })).toBeVisible({ timeout: 6000 })
    await expect(page.getByText('QK123ABC')).toBeVisible()
    await screenshot(page, testInfo, width, 'step-4-confirmation')
  }
})
