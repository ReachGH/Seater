import { preview } from 'vite'
import { chromium } from 'playwright'

export async function launch() {
  const server = await preview({ preview: { host: '127.0.0.1', port: 4173 } })
  const url = server.resolvedUrls.local[0]
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: ['--enable-unsafe-swiftshader'],
  })
  return {
    browser,
    url,
    close: async () => {
      await browser.close()
      await server.close()
    },
  }
}
export const demo = 'stadium?stand=b1&row=11&seat=33&view=seat&time=night&crowd=on&players=on'
