import { chromium } from 'playwright';
const b = await chromium.launch(); const p = await b.newPage({viewport:{width:1280,height:800}});
await p.goto('http://localhost:5173'); await p.waitForSelector('[data-testid^="block-"]', {timeout:15000});
console.log('blocks', await p.evaluate(()=>document.querySelectorAll('[data-testid^="block-"]').length),
  'cbs', await p.evaluate(()=>document.querySelectorAll('input[type=checkbox]').length),
  'html', await p.evaluate(()=>document.querySelector('input[type=checkbox]')?.outerHTML));
const r = await p.evaluate(()=>{ const el=document.querySelector('input[type=checkbox]'); if(!el) return 'none'; const b0=el.checked; el.click(); return [b0, el.checked]; });
console.log('CHECK', r);
const n0 = await p.evaluate(()=>document.querySelectorAll('[data-testid^="block-"]').length);
await p.getByTestId('doc-end-plus').click(); await p.waitForTimeout(300);
console.log('END-PLUS', n0, '->', await p.evaluate(()=>document.querySelectorAll('[data-testid^="block-"]').length));
await p.locator('[data-testid="block-0"]').click(); await p.waitForSelector('[data-testid="edit-bar"]', {timeout:3000});
await p.getByTestId('ebar-ts-h1').click(); await p.waitForTimeout(300);
console.log('H1 inner:', await p.evaluate(()=>document.querySelector('[data-testid="block-0"]')?.innerHTML.slice(0,200)));
await b.close();
