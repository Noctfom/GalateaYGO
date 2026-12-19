import assert from 'node:assert/strict';
import test from 'node:test';
import { latestPlay, playRelease } from '../src/lib/play.ts';

function row(version = '0.7.0') {
  const name = 'Galatea-Play-' + version + '-win-x64.zip';
  return {
    tag_name: 'play-v' + version, draft: false, prerelease: false,
    assets: [{ name, state: 'uploaded', size: 50000000, digest: 'sha256:' + 'a'.repeat(64),
      browser_download_url: 'https://github.com/Noctfom/GalateaYGO/releases/download/play-v' + version + '/' + name }]
  };
}

const signal = new AbortController().signal;
test('仅接受 GalateaYGO 正式版中唯一且匹配的 Windows 附件', () => {
  const valid = row();
  const asset = valid.assets[0];
  assert.deepEqual(playRelease(valid), {version:'0.7.0', name:asset.name, url:asset.browser_download_url,
    size:asset.size, sha:'a'.repeat(64)});
  for (const invalid of [null, {}, {...valid, draft:true}, {...valid, prerelease:true}, {...valid, tag_name:'v0.7.0'},
    {...valid, tag_name:'play-v0.8.0'}, row('0.07.0'), row('0.7.0-beta'), row('0.7.0\n'),
    {...valid, assets:[asset,asset]}, {...valid, assets:[]}, {...valid, assets:[null]}]) {
    assert.equal(playRelease(invalid), null);
  }
  for (const change of [{name:'Galatea-Play-0.7.0-local-win-x64.zip'}, {state:'open'},
    {browser_download_url:asset.browser_download_url.replace('Noctfom','other')},
    {browser_download_url:asset.browser_download_url + '?x=1'}, {size:0}, {size:512*1024**2+1}, {size:1.1}]) {
    assert.equal(playRelease({...valid, assets:[{...asset,...change}]}),null);
  }
});

test('跨页按数字排序，缺少摘要时保留最新版本但不开放下载', async () => {
  const current = row('0.10.0');
  current.assets[0].digest = '';
  const pages = [Array(100).fill(row('0.9.9')), [current,row('0.8.0'),{...row('3.0.0'), prerelease:true}]];
  let count = 0;
  const latest = await latestPlay(signal, async (url, options) => {
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    assert.equal(options.signal,signal);
    assert.equal(url, 'https://api.github.com/repos/Noctfom/GalateaYGO/releases?per_page=100&page=' + (++count));
    return Response.json(pages.shift());
  });
  assert.equal(latest.version,'0.10.0');
  assert.equal(latest.sha,null);
  assert.equal(count,2);
});

test('区分待发布、限流、无效响应和未完成的翻页', async () => {
  assert.equal(await latestPlay(signal, async () => Response.json([])), null);
  await assert.rejects(latestPlay(signal, async () => Response.json([], {status:429})), /429/);
  await assert.rejects(latestPlay(signal, async () => Response.json({})), /Unexpected/);
  await assert.rejects(latestPlay(signal, async () => Response.json([null])), /Unexpected/);
  await assert.rejects(latestPlay(signal, async () => Response.json(Array(100).fill(row()))), /Incomplete/);
});
