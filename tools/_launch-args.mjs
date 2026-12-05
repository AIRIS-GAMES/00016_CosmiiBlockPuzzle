/**
 * テスト用ブラウザの起動。
 *   RANK_OFFLINE=1 node tools/test-browser.mjs
 * とすると Supabase 宛ての通信をすべて止め、テストのスコアが本番ランキングへ送られない。
 * （プロキシ経由だと Chrome の起動オプションでは止められないので、ページごとに通信を横取りする）
 */
export const launchArgs = ['--no-sandbox'];

const OFFLINE = !!process.env.RANK_OFFLINE;

async function guard(page) {
  if (!page) return;
  await page.setRequestInterception(true);
  page.on('request', (req) => {
    if (req.isInterceptResolutionHandled()) return;
    if (/\.supabase\.co\//.test(req.url())) void req.abort('blockedbyclient');
    else void req.continue();
  });
}

/** puppeteer.launch の代わりに使う */
export async function launchBrowser(puppeteer, options) {
  const browser = await puppeteer.launch(options);
  if (!OFFLINE) return browser;
  const newPage = browser.newPage.bind(browser);
  browser.newPage = async (...a) => {
    const page = await newPage(...a);
    await guard(page);
    // 止めた通信は console error になるので、テストの「console error なし」では数えない
    const on = page.on.bind(page);
    page.on = (event, fn) =>
      on(event, event === 'console'
        ? (m) => { if (!/ERR_BLOCKED_BY_CLIENT/.test(m.text())) fn(m); }
        : event === 'requestfailed'
          ? (req) => { if (!/\.supabase\.co\//.test(req.url())) fn(req); }
          : fn);
    return page;
  };
  return browser;
}
