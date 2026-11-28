import { chromium } from 'playwright'

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'] })
for (const [name, viewport, path] of [['desktop', { width: 1440, height: 900 }, '/tmp/opencode/hero-desktop-v2.png'], ['mobile', { width: 390, height: 844 }, '/tmp/opencode/hero-mobile-v2.png']]) {
  const page = await browser.newPage({ viewport })
  await page.goto('http://localhost:4173/', { waitUntil: 'load', timeout: 45000 })
  await page.waitForTimeout(3500)
  await page.screenshot({ path })
  const info = await page.evaluate(() => {
    const r = (sel) => { const el = document.querySelector(sel); if (!el) return null; const b = el.getBoundingClientRect(); const cs = getComputedStyle(el); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; }
    const cs2 = (sel, prop) => { const el = document.querySelector(sel); if (!el) return null; return getComputedStyle(el)[prop]; }
    return {
      hero: r('.home-hero'), inner: r('.home-hero__inner'), copy: r('.home-hero__copy'), card: r('.home-hero__card'),
      title: r('.home-hero__title'), support: r('.home-hero__support'), trust: r('.home-hero__trust'), submit: r('.home-booking-card__cta'),
      grid: r('.home-booking-grid'), availability: r('.home-hero__availability'), strip: r('.home-trust'),
      titleFont: cs2('.home-hero__title', 'fontSize'), titleWeight: cs2('.home-hero__title', 'fontWeight'), titleColor: cs2('.home-hero__title', 'color'), titleShadow: cs2('.home-hero__title', 'textShadow'),
      accentColor: cs2('.home-hero__title-accent', 'color'),
      pill: r('.home-hero__pill'), pillBg: cs2('.home-hero__pill', 'backgroundColor'), pillColor: cs2('.home-hero__pill', 'color'),
      supportColor: cs2('.home-hero__support', 'color'), supportFont: cs2('.home-hero__support', 'fontSize'),
      trustDisplay: cs2('.home-hero__trust', 'display'), trustItems: document.querySelectorAll('.home-hero__trust li').length,
      submitBg: cs2('.home-booking-card__cta', 'backgroundColor'), submitColor: cs2('.home-booking-card__cta', 'color'), submitMinH: cs2('.home-booking-card__cta', 'minHeight'), submitW: cs2('.home-booking-card__cta', 'width'),
      cardBorder: cs2('.home-hero__card', 'borderTopWidth'), cardBorderColor: cs2('.home-hero__card', 'borderTopColor'), cardRadius: cs2('.home-hero__card', 'borderRadius'), cardBg: cs2('.home-hero__card', 'backgroundColor'), cardPad: cs2('.home-hero__card', 'padding'),
      cardH: r('.home-hero__card').h, gridCols: cs2('.home-booking-grid', 'gridTemplateColumns'),
      stripBg: cs2('.home-trust__bar', 'backgroundColor'), stripW: r('.home-trust__bar').w,
      heroBg: cs2('.home-hero', 'backgroundImage'), heroBgPos: cs2('.home-hero', 'backgroundPosition'), heroBgSize: cs2('.home-hero', 'backgroundSize'),
      innerCols: cs2('.home-hero__inner', 'gridTemplateColumns'), innerW: r('.home-hero__inner').w, innerMaxW: cs2('.home-hero__inner', 'maxWidth'),
    }
  })
  console.log(name, JSON.stringify(info))
  await page.close()
}
await browser.close()
