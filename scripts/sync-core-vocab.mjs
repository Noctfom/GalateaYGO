import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { inspectResource, vocabularyHash } from '../src/lib/resources.mjs';

const cwd = process.argv[2];
if (!cwd) throw new Error('请传入已经同步的 Galatea-Core 仓库目录');
const git = (...args) => execFileSync('git', args, {cwd, maxBuffer: 17 * 1024 ** 2});
const remote = git('remote', 'get-url', 'origin').toString().trim();
if (!/^(?:https:\/\/github.com\/|git@github.com:)Noctfom\/Galatea-Core(?:\.git)?$/i.test(remote)) throw new Error('请使用 Galatea-Core 主仓库');
const file = new URL('../registry/core-vocabulary.json', import.meta.url);
const history = JSON.parse(readFileSync(file, 'utf8'));
const base = history[0].commit;
const changes = git('log', '--reverse', '--format=%H %as', base+'..origin/main','--','card_vocab.json').toString().trim();
git('merge-base','--is-ancestor',base,'origin/main');
for (const line of changes.split('\n').filter(Boolean)) {
  const [commit, createdAt] = line.split(' ');
  const bytes = git('show',commit+':card_vocab.json');
  const technical = await inspectResource(new File([bytes],'card_vocab.json'));
  const previous = history[0].technical;
  if (technical.cardVocabHash === previous.cardVocabHash) continue;
  const cards = JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, '')).cards;
  const prefix = Object.fromEntries(Object.entries(cards).filter(([,token])=>token < previous.cardCount+10));
  if (technical.cardCount <= previous.cardCount || vocabularyHash(prefix,technical.capacity) !== previous.cardVocabHash)
    throw new Error('主词表发生重排或容量变化，请先核对分支');
  history.unshift({commit,createdAt,technical});
}
if (base !== history[0].commit) writeFileSync(file, JSON.stringify(history,null,2)+'\n');
console.log('Core main · '+history[0].commit+' · '+history[0].technical.cardCount);
