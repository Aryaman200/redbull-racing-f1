/**
 * Takes pictures of the running dev server in a real Edge window.
 * Usage: node scripts/shots.ts <folder> [name=address@scroll ...], where scroll is a share of one window's height.
 */
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { Edge } from './lib/edge.ts'

const [folder = '.edge-check', ...wanted] = process.argv.slice(2)
const [width, height] = (process.env.SIZE ?? '1440x860').split('x').map(Number)
mkdirSync(folder, { recursive: true })
const edge = await Edge.launch(['--window-position=-3000,0'])
const page = await edge.newPage()
try {
  await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 })
  // MOTION=1 shows what people without the reduced motion setting see.
  if (process.env.MOTION !== undefined) await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] })
  for (const item of wanted) {
    const [name, rest = ''] = item.split('=')
    const [hash, scroll = '0'] = rest.split('@')
    await page.goto('about:blank')
    await page.goto(`http://localhost:5175/${hash === '' ? '' : `#${hash}`}`)
    await page.waitFor('window.stripdown !== undefined', 60000)
    if (hash === '' || scroll !== '0') await sleep(3500)
    if (scroll !== '0') await page.evaluate(`document.documentElement.style.scrollBehavior='auto'; scrollBy(0, ${Number(scroll)} * innerHeight)`)
    await sleep(2200)
    if (process.env.RUN !== undefined) { await page.evaluate(process.env.RUN); await sleep(1500) }
    await page.screenshot(join(folder, `${name}.png`))
    const stats = await page.evaluate('new Promise(r => { let n = 0; const t = performance.now(); const f = () => { n++; performance.now() - t > 600 ? r(JSON.stringify({ fps: Math.round(n / 0.6), ...stripdown.view.stats })) : requestAnimationFrame(f) }; f() })')
    console.info(name, stats)
  }
  console.info(page.log.slice(0, 20).join('\n'))
} finally {
  await edge.close()
}
