import { chromium } from "playwright";
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
await p.goto("http://localhost:5173"); await p.waitForTimeout(1200);
const first = p.locator('[data-testid^="block-"]').first();
const before = await first.evaluate(el => { const h = el.querySelector("h1,h2,h3,p,div"); return h ? h.tagName + " " + getComputedStyle(h).fontSize : "none"; });
await first.click(); await p.waitForTimeout(300);
const edit = await p.locator('[data-testid="edit-area"]').evaluate(el => el.tagName + " " + getComputedStyle(el).fontSize + " top=" + Math.round(el.getBoundingClientRect().top));
const bar = await p.locator('[data-testid="edit-bar"]').evaluate(el => "top=" + Math.round(el.getBoundingClientRect().top) + " bottom=" + Math.round(el.getBoundingClientRect().bottom));
const h1 = p.locator('[data-testid="ebar-ts-h1"]'); if (await h1.count()) { await h1.click(); await p.waitForTimeout(200); }
const after = await p.locator('[data-testid="block-0"]').evaluate(el => el.querySelector("h1") ? "H1-OK" : "no-h1");
await p.locator('[data-testid="switcher-attachments"]').click(); await p.waitForTimeout(200);
const secs = await p.evaluate(() => [...document.querySelectorAll("[data-sec]")].map(e => e.getAttribute("data-sec")));
console.log(JSON.stringify({ before, edit, bar, after, secs }));
await b.close();
