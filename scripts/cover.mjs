// Capa 1600x1000 (jpg q85) do hero com as camadas separadas. Qualidade alta: ?lq=hq (pixel ratio 2 + antialias).
import { chromium } from 'playwright';
const base = process.env.URL || 'http://localhost:4173';
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });
const p = await ctx.newPage(); p.setDefaultTimeout(240000);
await p.goto(base + '?gl=1&lq=hq', { waitUntil: 'load' });
await p.waitForTimeout(15000);
for (let i = 0; i < 14; i++) { await p.mouse.wheel(0, 700 / 14); await p.waitForTimeout(150); }
await p.waitForTimeout(8000);
await p.screenshot({ path: 'shots/demo-burger.jpg', type: 'jpeg', quality: 85 });
await b.close();
