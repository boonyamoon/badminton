import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const baseUrl = (process.env.BASE_URL || 'http://127.0.0.1:8000').replace(/\/$/, '');
const browser = await chromium.launch({ headless: true });

try {
  const page = await browser.newPage({ acceptDownloads: true });
  await page.goto(`${baseUrl}/matches.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => {
    const button = document.querySelector('#download-json');
    const status = document.querySelector('#status');
    return (button && !button.disabled) || (status && status.classList.contains('error'));
  }, null, { timeout: 45000 });

  const pageState = await page.evaluate(() => ({
    count: document.querySelector('#count').textContent,
    error: document.querySelector('#status').textContent,
    downloadEnabled: !document.querySelector('#download-json').disabled
  }));
  if (!pageState.downloadEnabled) {
    throw new Error(`หน้า matches โหลดข้อมูลไม่สำเร็จ: ${pageState.error}`);
  }

  const count = pageState.count.match(/^แสดง (\d+) จาก (\d+) แมตช์$/);
  assert.ok(count, `รูปแบบจำนวนแมตช์ไม่ถูกต้อง: ${pageState.count}`);
  assert.ok(Number(count[2]) > 0, 'ไม่พบข้อมูลแมตช์');

  const firstId = (await page.locator('#matches tr td').first().textContent()).trim();
  await page.locator('#search').fill(firstId);
  await page.waitForFunction(() => document.querySelector('#count').textContent.startsWith('แสดง 1 จาก '));
  assert.equal(await page.locator('#matches tr').count(), 1, 'ค้นหารหัสแมตช์แล้วควรเหลือหนึ่งแถว');

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#download-json').click()
  ]);
  assert.match(download.suggestedFilename(), /^firestore-export-\d{4}-\d{2}-\d{2}\.json$/);

  console.log(`Playwright ผ่าน: โหลด ${count[1]} จาก ${count[2]} แมตช์, ค้นหาได้ และปุ่มดาวน์โหลดทำงาน`);
} finally {
  await browser.close();
}
