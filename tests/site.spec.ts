import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fixture, manifest, bundle } from './support/gkg-fixture.mjs';

test('发布表单本地读取真实包结构、拒绝非 HTTPS 地址并导出完整资料', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/zh/publish/');
  const value = manifest(5);
  const buffer = Buffer.from(await (await fixture(value, { zip64: true })).arrayBuffer());
  await page.locator('#gkg-file').setInputFiles({ name: '模型部署包.gkg', mimeType: 'application/octet-stream', buffer });
  await expect(page.locator('#package-status')).toContainText('完成');
  await expect(page.locator('#artifact-select')).toHaveValue(value.model_artifacts[0].primary);
  await page.locator('[name=name]').fill('我的测试模型');
  await page.locator('[name=slug]').fill('my-test-model');
  await page.locator('[name=summary]').fill('用于测试发布资料导出');
  await page.locator('[name=author]').fill('ExampleAuthor');
  await page.locator('[name=license]').fill('MIT');
  await page.locator('[name=downloadUrl]').fill('https://github.com/ExampleAuthor/models/releases/download/v1/model.gkg');
  await page.locator('[name=sourceUrl]').fill('http://example.com/release');
  await page.getByRole('button', { name:'生成并保存投稿资料' }).click();
  await expect(page.locator('#form-feedback')).toContainText('HTTPS');
  await page.locator('[name=sourceUrl]').fill('https://example.com/release');
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name:'生成并保存投稿资料' }).click();
  const download = await downloadPromise;
  const draft = JSON.parse(await readFile((await download.path())!, 'utf8'));
  expect(draft.status).toBe('draft');
  expect(draft.model.author.github).toBe('https://github.com/ExampleAuthor');
  expect(draft.model.releases[0].technical.modelId).toBe(value.model_artifacts[0].model_id);
  expect(draft.model.releases[0].sha256).toBe(createHash('sha256').update(buffer).digest('hex'));
  expect(draft.model.releases[0].bcIteration).toBe(5);
  expect(draft.model.releases[0].attachments).toEqual(['decks']);
  await expect(page.locator('#form-feedback')).toContainText('尚未提交');
  await expect(page.locator('#submission-result')).toBeVisible();
  await page.locator('[name=name]').fill('修改名称');
  await expect(page.locator('#submission-result')).toBeHidden();
  await page.locator('#gkg-file').setInputFiles({ name: 'broken.gkg', mimeType: 'application/octet-stream', buffer: Buffer.from('not-a-valid-package'.repeat(4)) });
  await expect(page.locator('#package-status')).not.toContainText('读取完成');
  await expect(page.locator('#package-summary')).toBeHidden();
  await page.getByRole('button', { name:'生成并保存投稿资料' }).click();
  await expect(page.locator('#submission-result')).toBeHidden();
  expect(errors).toEqual([]);
});

test('英文发布页可读取 GKG，页面不自动连接第三方服务', async ({ page }) => {
  const external: string[] = [];
  page.on('request', request => { if (/^https?:/.test(request.url()) && !request.url().includes('127.0.0.1')) external.push(request.url()); });
  await page.goto('/en/publish/');
  const buffer = Buffer.from(await (await fixture()).arrayBuffer());
  await page.locator('#gkg-file').setInputFiles({ name: 'model.gkg', mimeType: 'application/octet-stream', buffer });
  await expect(page.locator('#package-status')).toContainText(/complete/i);
  await page.goto('/zh/models/example-general/');
  await expect(page.locator('[data-load-discussion]')).toHaveCount(0);
  expect(external).toEqual([]);
});

test('取消大包读取会清除旧报告，同一文件可重新选择', async ({ page }) => {
  await page.goto('/zh/publish/');
  const small = Buffer.from(await (await fixture()).arrayBuffer());
  await page.locator('#gkg-file').setInputFiles({ name:'small.gkg', mimeType:'application/octet-stream', buffer:small });
  await expect(page.locator('#package-status')).toContainText('完成');
  const large = Buffer.from(await (await fixture(manifest(), { extra:[['padding.bin', 'x'.repeat(48*1024*1024)]], level:0 })).arrayBuffer());
  await page.locator('#gkg-file').setInputFiles({ name:'large.gkg', mimeType:'application/octet-stream', buffer:large });
  await page.locator('#cancel-inspection').click();
  await expect(page.locator('#package-status')).toContainText('取消');
  await expect(page.locator('#package-summary')).toBeHidden();
  await expect(page.locator('#gkg-file')).toHaveValue('');
  await page.locator('#gkg-file').setInputFiles({ name:'small.gkg', mimeType:'application/octet-stream', buffer:small });
  await expect(page.locator('#package-status')).toContainText('完成');
});

test('中文首页可访问，并能切换到英文首页', async ({ page }) => {
  const response = await page.goto('/zh/');
  expect(response?.status()).toBe(200);
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
  await expect(page.locator('main h1')).toBeVisible();
  await page.getByRole('link', { name: '切换为英文' }).click();
  await expect(page).toHaveURL(/\/en\/$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
});

test('首页展示真实卡图，社区提供项目与公开联系方式', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', request => { if (request.url().includes('/cards/')) requests.push(request.url()); });
  await page.goto('/zh/');
  await expect(page.locator('.hero-card-photo img[src]')).toHaveCount(3);
  await expect(page.locator('.card-front img[src]')).toHaveAttribute('src', /\/cards\/dm\//);
  await expect(page.locator('.card-middle img[src]')).toHaveAttribute('src', /\/cards\/orcust\//);
  await page.waitForFunction(() => Array.from(document.querySelectorAll<HTMLImageElement>('.hero-card-photo img[src]')).every(image => image.complete && image.naturalWidth > 0));
  expect(requests).toHaveLength(3);
  await expect(page.locator('.ecosystem-bar a[href="https://github.com/Noctfom/Galatea-Link"]')).toBeVisible();
  await page.goto('/zh/community/');
  await expect(page.getByText('492420925', { exact: true })).toBeVisible();
  await expect(page.locator('a[href="mailto:noctfom114514@outlook.com"]')).toBeVisible();
  await expect(page.locator('.star-link')).toHaveCount(2);
});

test('模型搜索可按名称和标签过滤，并能清除无结果状态', async ({ page }) => {
  await page.goto('/zh/models/');
  const visibleCards = page.locator('[data-model-card]:visible');
  const search = page.locator('#model-search');
  await expect(visibleCards).toHaveCount(3);
  await search.fill('Galatea');
  await expect(visibleCards).toHaveCount(3);
  await search.fill('PPO');
  await expect(visibleCards).toHaveCount(2);
  await search.fill('GKG4');
  await expect(page.locator('[data-id="preview-general"]')).toBeVisible();
  await search.fill('GKG5');
  await expect(page.locator('[data-id="preview-general"]')).toBeVisible();
  await search.fill('no-match-galateaygo-12345');
  await expect(visibleCards).toHaveCount(0);
  await expect(page.locator('#no-results')).toBeVisible();
  await expect(page.locator('#model-count')).toHaveText('0');
  await page.locator('#reset-filters').click();
  await expect(visibleCards).toHaveCount(3);
  await expect(search).toHaveValue('');
  await expect(page.locator('#no-results')).toBeHidden();
});

test('分类筛选与地址栏同步，重新访问可恢复分类', async ({ page }) => {
  await page.goto('/zh/models/');
  await page.locator('[data-filter="specialist"]').click();
  await expect(page.locator('[data-model-card]:visible')).toHaveCount(1);
  await expect(page.locator('[data-model-card]:visible')).toHaveAttribute('data-category', 'specialist');
  await expect(page.locator('[data-filter="specialist"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page).toHaveURL(/category=specialist/);
  await page.reload();
  await expect(page.locator('[data-model-card]:visible')).toHaveCount(1);
  await expect(page.locator('[data-filter="specialist"]')).toHaveAttribute('aria-pressed', 'true');
});

test('收藏可筛选，刷新后仍保留模型收藏', async ({ page }) => {
  await page.goto('/zh/models/');
  const favorite = page.locator('[data-favorite="preview-general"]');
  await favorite.click();
  await expect(favorite).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#saved-only').check();
  await expect(page.locator('[data-model-card]:visible')).toHaveCount(1);
  await expect(page.locator('[data-model-card]:visible')).toHaveAttribute('data-id', 'preview-general');
  await page.reload();
  await expect(favorite).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#saved-only').check();
  await expect(page.locator('[data-model-card]:visible')).toHaveCount(1);
  await favorite.click();
  await expect(page.locator('[data-model-card]:visible')).toHaveCount(0);
  await expect(page.locator('#no-results')).toBeVisible();
});

test('详情页切换版本时协议、附件和下载状态随版本更新', async ({ page }) => {
  await page.goto('/zh/models/example-general/');
  const first = page.locator('[data-release-panel="0"]');
  const second = page.locator('[data-release-panel="1"]');
  await expect(first).toBeVisible();
  await expect(second).toBeHidden();
  await expect(first).toContainText('GKG 5');
  await page.locator('#release-select').selectOption('1');
  await expect(first).toBeHidden();
  await expect(second).toBeVisible();
  await expect(second).toContainText('GKG 4');
  await expect(second).toContainText('无可选附件');
  await expect(second.locator('.download-button')).toBeDisabled();
  await expect(page.locator('a.download-button')).toHaveCount(0);
});

test('详情页标签支持点击和方向键导航，版本历史可定位发布信息', async ({ page }) => {
  await page.goto('/zh/models/example-general/');
  const about = page.locator('[data-tab="about"]');
  const releases = page.locator('[data-tab="releases"]');
  await releases.click();
  await expect(releases).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#panel-releases')).toBeVisible();
  await expect(page.locator('#panel-about')).toBeHidden();
  await releases.press('ArrowLeft');
  await expect(about).toBeFocused();
  await expect(about).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#panel-about')).toBeVisible();
  await about.press('End');
  await expect(releases).toBeFocused();
  await expect(page.locator('#panel-releases')).toBeVisible();
  await page.locator('[data-select-release="1"]').click();
  await expect(page.locator('#release-select')).toHaveValue('1');
  await expect(page.locator('[data-release-panel="1"]')).toBeVisible();
});

test('文档中心的四篇入门文档均有可阅读的页面', async ({ page }) => {
  await page.goto('/zh/docs/');
  const links = page.locator('a.guide-card');
  await expect(links).toHaveCount(4);
  const urls = await links.evaluateAll((elements) => elements.map((element) => element.getAttribute('href')));
  for (const url of urls) {
    expect(url).toMatch(/^\/zh\/docs\//);
    const response = await page.goto(url!);
    expect(response?.status()).toBe(200);
    await expect(page.locator('main h1')).toBeVisible();
    await expect(page.locator('main')).not.toHaveText('');
  }
});

test('375 像素手机视口保留导航且主要页面没有横向溢出', async ({ page }) => {
  await page.route('https://api.github.com/**', route => route.fulfill({ json: [] }));
  await page.setViewportSize({ width: 375, height: 812 });
  for (const path of ['/zh/', '/zh/play/', '/en/play/', '/zh/models/', '/zh/models/example-general/', '/zh/docs/', '/zh/publish/', '/zh/resources/', '/zh/resources/core-main/', '/en/resources/', '/en/publish/', '/zh/community/']) {
    await page.goto(path);
    const en = path.startsWith('/en/');
    const navigation = page.getByRole('navigation', {name: en ? 'Main navigation' : '主导航'});
    await expect(navigation).toBeVisible();
    await expect(navigation.getByRole('link', {name: en ? 'Models' : '模型广场'})).toBeVisible();
    await expect(navigation.getByRole('link', {name: en ? 'Get Play' : '客户端下载'})).toBeVisible();
    const width = await page.evaluate(() => ({ content: document.documentElement.scrollWidth, viewport: window.innerWidth }));
    expect(width.content, path).toBeLessThanOrEqual(width.viewport + 1);
  }
});

const releaseApi = 'https://api.github.com/repos/Noctfom/GalateaYGO/releases?per_page=100&page=1';
const playFile = 'Galatea-Play-0.7.0-win-x64.zip';
const playLink = 'https://github.com/Noctfom/GalateaYGO/releases/download/play-v0.7.0/' + playFile;
const playAsset = { name: playFile, size: 50000000, state: 'uploaded', browser_download_url: playLink, digest: 'sha256:' + 'a'.repeat(64) };
const playRow = { tag_name: 'play-v0.7.0', draft: false, prerelease: false, assets: [playAsset] };

test('首页进入 Play，未发布时只展示引导，截图可切换放大', async ({page}) => {
  const requests: string[] = [];
  await page.route('https://api.github.com/**', route => {
    requests.push(route.request().url());
    return route.fulfill({json:[{...playRow, assets:[{...playAsset,name:'Galatea-Play-0.7.0-local-win-x64.zip'}]}]});
  });
  await page.goto('/zh/');
  expect(requests).toHaveLength(0);
  await page.locator('nav.main-nav').getByText('客户端下载').click();
  await expect(page.locator('#status')).toContainText('待发布');
  expect(requests).toEqual([releaseApi]);
  await expect(page.locator('#download')).toBeHidden();
  await expect(page.locator('#download')).not.toHaveAttribute('href',/.+/);
  await expect(page.locator('#guide')).toBeVisible();
  await page.getByRole('button', {name:'场面回放'}).click();
  await page.locator('.screen:visible').click();
  await expect(page.locator('dialog img')).toHaveAttribute('alt',/第 2 回合/);
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog')).not.toBeVisible();
  await page.getByRole('link', {name:'切换为英文'}).click();
  await expect(page).toHaveURL(/\/en\/play\/$/);
  await expect(page.locator('#status')).toContainText('Coming soon');
  await page.locator('#guide').click();
  await expect(page).toHaveURL(/#start$/);
});

test('Play 查询失败可重试，缺失摘要不给链接，正式版显示文件与摘要', async ({page}) => {
  let attempts = 0;
  await page.route('https://api.github.com/**', route => {
    attempts++;
    if(attempts===1) return route.fulfill({status:403, json:[]});
    const assets = attempts===2 ? [{...playAsset,digest:null}] : [playAsset];
    return route.fulfill({json:[{...playRow,assets}]});
  });
  await page.goto('/en/play/');
  await expect(page.locator('#status')).toContainText('Could not');
  await expect(page.locator('#download')).toBeHidden();
  await page.locator('#retry').click();
  await expect(page.locator('#status')).toContainText('checksum');
  await expect(page.locator('#download')).toBeHidden();
  await page.locator('#retry').click();
  await expect(page.locator('#download')).toBeVisible();
  await expect(page.locator('#download')).toHaveAttribute('href',playLink);
  await expect(page.locator('#status')).toContainText('v0.7.0');
  await page.locator('#hash summary').click();
  await expect(page.locator('#filename')).toHaveText(playFile);
  await expect(page.locator('#digest')).toHaveText('a'.repeat(64));
  await expect(page.locator('#hash [data-copy]')).toHaveAttribute('data-copy','a'.repeat(64));
});

test('模型的卡组和环境筛选可以叠加，切换语言保留筛选条件',async({page})=>{
  await page.goto('/zh/models/');
  await page.locator('[data-facet=deck]').selectOption('烙印');
  await page.locator('[data-facet=environment]').selectOption('OCG');
  await expect(page.locator('[data-model-card]:visible')).toHaveCount(1);
  await page.locator('.language-link').click();
  await expect(page.locator('[data-facet=deck]')).toHaveValue('烙印');
  await page.locator('[data-facet=diy]').selectOption('cards');
  await expect(page.locator('[data-model-card]:visible')).toHaveCount(0);
  await page.locator('#clear-all').click();
  await page.locator('[data-facet=vocabulary]').selectOption('independent');
  await expect(page.locator('[data-model-card]:visible')).toHaveCount(1);
});

test('资源库保留分支和作者关注，历史链接精确定位且缺失版本不能误下载',async({page})=>{
  await page.goto('/zh/resources/');
  await page.locator('#resource-query').fill('@Noctfom');
  await page.locator('[data-follow=branch-core-main]').click();
  await page.locator('[data-kind=following]').click();
  await page.reload();
  await expect(page.locator('[data-vocab=core-main]')).toBeVisible();
  await page.locator('[data-vocab=core-main] h2 a').click();
  await expect(page.locator('[data-follow=branch-core-main]')).toHaveAttribute('aria-pressed','true');
  await page.locator('[data-follow=author-noctfom]').click();
  await page.locator('[data-follow=branch-core-main]').click();
  await page.locator('#version').selectOption({index:1});
  const id=await page.locator('#version').inputValue();
  await page.reload();
  await expect(page.locator('[data-version]:visible')).toHaveAttribute('data-version',id);
  await expect(page.locator('[data-version]:visible .file a')).toHaveAttribute('href',new RegExp('/'+id+'/card_vocab.json$'));
  await page.goto('/en/resources/?type=following');
  await expect(page.locator('[data-vocab=core-main]')).toBeVisible();
  await page.goto('/en/resources/core-main/?version=withdrawn');
  await expect(page.locator('#lost')).toBeVisible();
  await expect(page.locator('.file a:visible')).toHaveCount(0);
  await page.goto('/zh/models/example-general/?release=withdrawn');
  await expect(page.locator('#missing-release')).toBeVisible();
  await expect(page.locator('[data-release-panel]:visible')).toHaveCount(0);
});

test('单文件投稿校验格式并生成资源分支，切换类型后不沿用旧文件',async({page})=>{
  await page.goto('/zh/publish/?type=deck');
  const file=page.locator('#gkg-file');
  await expect(file).toHaveAttribute('accept','.ydk,.gkg');
  await file.setInputFiles({name:'test.ydk',mimeType:'text/plain',buffer:Buffer.from('#main\n12\n12\n#extra\n4\n!side\n')});
  await expect(page.locator('#package-facts')).toContainText('2 / 1 / 0');
  await expect(page.locator('[name=category]')).toBeHidden();
  await expect(page.locator('#artifact-select')).toBeHidden();
  for(const [key,value] of Object.entries({name:'示例卡组',slug:'study',author:'Author',releaseLabel:'v1',summary:'投稿测试',
    decks:'烙印,自奏',environments:'OCG',license:'MIT',sourceUrl:'https://github.com/Author/decks/releases/tag/v1',
    downloadUrl:'https://github.com/Author/decks/releases/download/v1/test.ydk'})){
    await page.locator('[name='+key+']').fill(value);
  }
  await page.locator('[name=diyEnvironment]').check();
  const downloading=page.waitForEvent('download');
  await page.locator('button[type=submit]').click();
  const draft=JSON.parse(await readFile((await (await downloading).path())!,'utf8'));
  expect(draft.resource.id).toBe('author--study');
  expect(draft.resource.releases[0].facets.diyEnvironment).toBe(true);
  await page.locator('[value=vocabulary]').check();
  await expect(page.locator('#submission-result')).toBeHidden();
  await expect(file).toHaveValue('');
  await expect(file).toHaveAttribute('accept','.json,.gkg');
  await file.setInputFiles({name:'invalid.json',mimeType:'application/json',buffer:Buffer.from('{}')});
  await expect(page.locator('#package-status')).toContainText('Core');
  await expect(page.locator('#package-summary')).toBeHidden();
  await expect(page.locator('[name=summary]')).toHaveValue('');
  await page.locator('[name=kind][value=deck]').check();
  await expect(page.locator('[name=summary]')).toHaveValue('投稿测试');
  await expect(page.locator('[name=diyEnvironment]')).toBeChecked();
  await expect(file).toHaveValue('');
});


test('无模型包按投稿类型显示语义、卡组和环境声明',async({page})=>{
  await page.goto('/zh/publish/?type=vocabulary');
  const file=page.locator('#gkg-file');
  const upload=async(version:number)=>file.setInputFiles({name:'resource.gkg',mimeType:'application/octet-stream',buffer:Buffer.from(await (await bundle(version)).arrayBuffer())});
  await expect(file).toHaveAttribute('accept','.json,.gkg');
  await upload(4);
  await expect(page.locator('#package-facts')).toContainText('编译语义');
  await expect(page.locator('#artifact-select')).toBeHidden();
  await page.locator('.environment-fields summary').click();
  await page.locator('input[name=database]').fill('test db');
  await page.locator('[value=deck]').check();
  await upload(4);
  await expect(page.locator('#package-status')).toContainText('至少');
  await upload(5);
  await expect(page.locator('#package-facts')).toContainText('卡组 1');
  await expect(page.locator('input[name=database]')).toHaveValue('');
  await page.locator('[value=vocabulary]').check();
  await expect(page.locator('input[name=database]')).toHaveValue('test db');
  await page.locator('[name=kind][value=model]').check();
  await upload(4);
  await expect(page.locator('#package-status')).toContainText('没有权重');
  await expect(page.locator('#package-summary')).toBeHidden();
});

test('开发者主页按账号关注，公开索引只包含正式项目',async({page})=>{
  await page.goto('/zh/community/');
  await page.locator('.developers a[href="/zh/authors/noctfom/"]').click();
  await expect(page.locator('h1')).toHaveText('@Noctfom');
  await expect(page.locator('.project[href*="example-"]')).toHaveCount(0);
  await page.locator('[data-follow=author-noctfom]').click();
  await page.goto('/zh/resources/?type=following');
  await expect(page.locator('[data-vocab=core-main]')).toBeVisible();
  const index=await (await page.request.get('/catalog/subscriptions-v1.json')).json();
  expect(index.projects.some((entry:any)=>entry.id.startsWith('preview-'))).toBe(false);
  const core=index.projects.find((entry:any)=>entry.id==='core-main');
  const env=await (await page.request.get(core.releases[0].manifest)).json();
  expect(env.releaseId).toBe(core.latestReleaseId);
  expect(env.file.type).toBe('json');
  expect(env.semantics).toBeNull();
});
