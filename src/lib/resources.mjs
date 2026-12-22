import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { hashBlob, GkgInspectionError, inspectGkg, validateInspection } from './gkg.mjs';

export const vocabularyLimit = 16 * 1024 * 1024;
export const deckLimit = 1024 * 1024;
export const mainBranch = 'core-main';
const hash = /^[a-f0-9]{64}$/;
const reserved = { PAD: 0, UNK: 1, HIDDEN_HAND: 2, HIDDEN_SZONE: 3 };
const object = value => value && typeof value === 'object' && !Array.isArray(value);
const integer = n => Number.isSafeInteger(n) && n >= 0;

function requireValue(condition, zh, en) {
  if (!condition) throw new GkgInspectionError('resource', zh, en);
}

// Core 按字符串排序全部键，数字卡密不能按 JS 枚举整数键的顺序序列化
function canonical(value) {
  if (!object(value)) return JSON.stringify(value);
  return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}';
}

export function vocabularyHash(cards, capacity) {
  const mapping = { format_version: 1, capacity, first_card_token_id: 10, reserved_tokens: reserved, cards };
  return bytesToHex(sha256(new TextEncoder().encode(canonical(mapping))));
}

function vocabulary(text) {
  let value;
  try { value = JSON.parse(text); } catch {}
  requireValue(object(value) && Object.keys(value).every(key => ['format_version','capacity','first_card_token_id',
    'reserved_tokens','cards','card_count','vocabulary_sha256','source_cdb_sha256'].includes(key)) && value.format_version === 1 && value.first_card_token_id === 10
    && object(value.cards) && object(value.reserved_tokens)
    && canonical(value.reserved_tokens) === canonical(reserved) && integer(value.capacity) && value.capacity > 10,
    '请选择 Core 格式的 card_vocab.json，检查版本、容量和保留编号', 'Choose a Core card_vocab.json with a valid format, capacity and reserved IDs.');
  const cards = Object.entries(value.cards);
  requireValue(cards.length > 0 && value.card_count === cards.length && cards.length + 10 <= value.capacity
    && cards.every(([code, token]) => /^[1-9][0-9]*$/.test(code) && integer(token) && token >= 10 && token < cards.length + 10)
    && new Set(cards.map(([, n]) => n)).size === cards.length,
    '卡密必须为正整数，编号需从 10 开始连续且不重复', 'Use positive card codes and unique consecutive token IDs starting at 10.');
  const cardVocabHash = vocabularyHash(value.cards, value.capacity);
  requireValue(cardVocabHash === value.vocabulary_sha256 && (value.source_cdb_sha256 == null ||
    (typeof value.source_cdb_sha256 === 'string' && hash.test(value.source_cdb_sha256))),
    '词表映射摘要或来源摘要不符，请从 Core 重新导出', 'Invalid vocabulary checksum or source digest. Export the vocabulary again from Core.');
  // 已验证的词表只含编号、固定键和摘要，冒号只可能分隔键值，额外的键会被 JSON.parse 静默覆盖
  let keyCount = 0;
  for (const ch of text) if (ch === ':') keyCount++;
  requireValue(keyCount === Object.keys(value).length + Object.keys(reserved).length + cards.length,
    '词表中存在重复字段或卡密', 'Duplicate vocabulary fields or card codes.');
  return { cardVocabHash, cardCount: cards.length, capacity: value.capacity };
}

function deckList(text) {
  const counts = { main: 0, extra: 0, side: 0 };
  let section;
  const invalid = () => requireValue(false, 'YDK 需要 #main 区和有效卡密，请检查分区与内容', 'A YDK needs a #main section and valid card codes. Check the sections and contents.');
  for (const raw of text.split(/\r\n?|\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line === '#main' || line === '#extra' || line === '!side') {
      const next = line.slice(1);
      if ((!section && next !== 'main') || (section && Object.keys(counts).indexOf(next) <= Object.keys(counts).indexOf(section))) invalid();
      section = next;
    } else if (!line.startsWith('#')) {
      if (!section || !/^[1-9][0-9]{0,9}$/.test(line) || Number(line) > 4294967295) invalid();
      counts[section]++;
    }
  }
  if (!counts.main) invalid();
  return counts;
}

export function validateResourceInspection(report) {
  if (report?.packageFormat !== undefined) {
    requireValue(['vocabulary','deck'].includes(report.kind),'请使用无模型 GKG 资源包','Choose a GKG without model weights.');
    return validateInspection(report, report.kind);
  }
  const isVocab = report?.kind === 'vocabulary';
  requireValue(report?.schemaVersion === 1 && (isVocab || report.kind === 'deck') &&
    typeof report.filename === 'string' && /^[^\\/:*\u0000-\u001f]{1,255}$/.test(report.filename) &&
    (isVocab ? /\.json$/i : /\.ydk$/i).test(report.filename) &&
    integer(report.sizeBytes) && report.sizeBytes > 0 && report.sizeBytes <= (isVocab ? vocabularyLimit : deckLimit) && hash.test(report.sha256) &&
    (isVocab ? integer(report.capacity) && integer(report.cardCount) && report.cardCount > 0 && report.cardCount + 10 <= report.capacity && hash.test(report.cardVocabHash)
      : integer(report.main) && report.main > 0 && integer(report.extra) && integer(report.side)),
    '文件检查报告缺失或无效', 'Missing or invalid file inspection.');
  return report;
}

export async function inspectResource(file, { filename = file.name, onProgress, signal, resourceKind } = {}) {
  if (/\.gkg$/i.test(filename)) {
    const report=await inspectGkg(file,{filename,onProgress,signal,resourceKind});
    requireValue(report.kind,'此包包含模型权重，请选择模型包分类','This file includes weights. Select Model package.');
    return report;
  }
  const kind = /\.json$/i.test(filename) ? 'vocabulary' : 'deck';
  requireValue(/\.(json|ydk)$/i.test(filename) && file.size > 0 && file.size <= (kind === 'vocabulary' ? vocabularyLimit : deckLimit),
    '请选择 16 MiB 以内的词表 JSON 或 1 MiB 以内的 YDK', 'Choose a vocabulary JSON up to 16 MiB or a YDK up to 1 MiB.');
  let text;
  try { text = new TextDecoder('utf-8', {fatal:true}).decode(await file.arrayBuffer()); } catch {}
  requireValue(text && !/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(text), '文件需要使用 UTF-8 纯文本', 'Use UTF-8 text without binary data.');
  const details = kind === 'vocabulary' ? vocabulary(text) : deckList(text);
  return validateResourceInspection({schemaVersion:1, kind, filename, sizeBytes:file.size,
    sha256:await hashBlob(file, {onProgress,signal}), ...details});
}

// 专项与环境由作者声明，按发布版本保存，技术身份始终来自实际文件
export function facetsFromFields(fields) {
  function tags(value) {
    const items = String(value || '').normalize('NFKC').split(/[,，、;\n；]/).map(x=>x.trim()).filter(Boolean);
    return [...new Map(items.map(item=>[item.toLowerCase(),item])).values()];
  }
  const facets = {
    decks:tags(fields.decks), environments:tags(fields.environments), tags:tags(fields.tags),
    diyCards:!!fields.diyCards, diyEnvironment:!!fields.diyEnvironment, vocabulary:fields.vocabulary || 'unspecified',
  };
  validateFacets(facets);
  return facets;
}

export function validateFacets(facets) {
  requireValue(object(facets) && ['decks','environments','tags'].every(key => {
    const tags = facets[key];
    return Array.isArray(tags) && tags.length <= 8 && tags.every(item => typeof item === 'string' && item.length <= 36 && item.trim() === item && item && !/[\u0000-\u001f]/.test(item))
      && new Set(tags.map(item=>item.toLowerCase())).size === tags.length;
  }) && ['core','independent','unspecified'].includes(facets.vocabulary)
    && typeof facets.diyCards === 'boolean' && typeof facets.diyEnvironment === 'boolean',
    '每类最多填写 8 个不同的标签，每个最多 36 字', 'Use up to 8 distinct tags per field, at most 36 characters each.');
  return facets;
}

export function facetLabels(facets, lang) {
  if (!facets) return [];
  const zh = lang === 'zh';
  return [...facets.decks, ...facets.environments,
    ...(facets.diyCards ? [zh ? 'DIY 卡' : 'Custom cards'] : []),
    ...(facets.diyEnvironment ? [zh ? 'DIY 环境' : 'Custom format'] : []),
    ...(facets.vocabulary === 'independent' ? [zh ? '独立词表' : 'Independent vocabulary'] : []),
    ...(facets.vocabulary === 'core' ? [zh ? 'Core 主词表' : 'Core vocabulary'] : []), ...facets.tags];
}

export const entryOf = draft => draft?.resource ?? draft?.model;
export const releaseOf = draft => entryOf(draft)?.releases?.[0];
export const matchesVocabulary = (release, vocabulary) => Boolean(release.technical?.protocol?.cardVocabHash)
  && release.technical.protocol.cardVocabHash === vocabulary.technical?.cardVocabHash
  && release.technical.protocol.cardCount === vocabulary.technical.cardCount
  && release.technical.protocol.cardVocabSize === vocabulary.technical.capacity;

export const downloadKind = technical => technical?.kind && technical.packageFormat ? 'bundle' : technical?.kind;

export function releaseAsset(url, kind = 'model') {
  const extension = {model:'.gkg', bundle:'.gkg', vocabulary:'.json', deck:'.ydk'}[kind];
  try {
    const value = new URL(url);
    if (!extension || value.origin !== 'https://github.com' || value.username || value.password || value.search || value.hash) return null;
    const match = /^\/([A-Za-z0-9-]+)\/([A-Za-z0-9_.-]+)\/releases\/download\/([^/]+)\/([^/]+)$/i.exec(value.pathname);
    if (!match) return null;
    const [owner,repository,tag,filename] = match.slice(1).map(decodeURIComponent);
    if (!filename.toLowerCase().endsWith(extension) || [owner,repository,tag,filename].some(item => /[\\/\u0000-\u001f]/.test(item) || ['.','..'].includes(item))) return null;
    return {owner,repository,tag,filename};
  } catch { return null; }
}

// 环境版本由作者填写，仅作为可读标识，客户端不自动访问或执行
export function validateEnvironment(data) {
  requireValue(object(data) && Object.keys(data).length > 0 && Object.entries(data).every(([key,value]) =>
    ['database','scripts','banlist'].includes(key) && typeof value==='string' && value && value===value.trim() &&
    value.length<=120 && !/[\x00-\x1f\x7f]/.test(value)),
    '环境清单每项最多 120 字，请填写单行版本或提交编号','Use a single version or commit per field, up to 120 characters.');
  return data;
}
export function environmentFromFields(fields) {
  const values=Object.fromEntries(['database','scripts','banlist'].map(key=>[key,String(fields[key]??'').trim()]).filter(([,v])=>v));
  return Object.keys(values).length ? {environment:validateEnvironment(values)} : {};
}

export function vocabularyMatch(release, version) {
  if (!matchesVocabulary(release,version)) return 'different';
  const model=release.technical.protocol, bundle=version.technical.protocol;
  if (!bundle) return 'mapping';
  if (model.semanticLookupHash!==bundle.semanticLookupHash || model.semanticLookupFormatVersion!==bundle.semanticLookupFormatVersion ||
      model.semanticLookupCardCount!==bundle.semanticLookupCardCount) return 'semantic-change';
  return model.schemaHash===bundle.schemaHash && model.schemaRevision===bundle.schemaRevision ? 'exact' : 'protocol-change';
}
