import { releaseOf, releaseAsset, downloadKind } from '../../src/lib/resources.mjs';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { mergeSubmission } from '../prepare-submission.mjs';

export const digest = value => createHash('sha256').update(value).digest('hex');
export const fingerprint = value => digest(JSON.stringify(value));
export const hashPattern = /^[a-f0-9]{64}$/;

export function authorize(policy, actorId, action) {
  if (policy?.schemaVersion !== 1 || policy.aiReviewEnabled !== false) throw new Error('审核策略版本无效，当前版本未启用 AI 审核');
  const role = action === 'scan' ? 'reviewers' : ['publish', 'withdraw'].includes(action) ? 'publishers' : null;
  if (!role) throw new Error('未知审核操作');
  const user = [...policy.roles.administrators, ...policy.roles[role]].find(item => String(item.id) === String(actorId));
  if (!user) throw new Error('当前 GitHub 用户 ID 没有执行此操作的权限');
  return user;
}

export function parseSubmission(body) {
  if (typeof body !== 'string' || Buffer.byteLength(body) > 256 * 1024) throw new Error('投稿内容为空或过大');
  const blocks = [...body.matchAll(/```json\s*\r?\n([\s\S]*?)\r?\n```/g)];
  if (blocks.length !== 1) throw new Error('投稿 Issue 必须包含一个完整的 JSON 代码块');
  const draft = JSON.parse(blocks[0][1]);
  mergeSubmission({ schemaVersion: 1, models: [] }, draft);
  return draft;
}

export function githubRelease(url, policy, kind) {
  const asset = releaseAsset(url, kind);
  if (!asset || !policy.downloadHosts.includes('github.com')) throw new Error('请使用 GitHub Release 固定版本的 GKG、词表 JSON 或 YDK 地址');
  return asset;
}

// 撤回后仍保留分支所有者和编号分配记录
export function resourceBaseline(request, log) {
  const resource = request.draft.resource;
  if (!resource) return null;
  const user = request.issue?.author;
  const last = log.events.filter(event => event.action === 'publish' && event.resourceId === resource.id).at(-1);
  if (!Number.isSafeInteger(user?.id) || user.login?.toLowerCase() !== resource.author.name.toLowerCase()
      || (last && (last.issue.author.id !== user.id || last.report.kind !== resource.kind))) {
    throw new Error('资源必须由分支原作者使用本人的 GitHub 账号投稿，不能更改类型');
  }
  if (!last || resource.kind !== 'vocabulary') return null;
  const {cardVocabHash, cardCount, capacity} = last.report.facts;
  return {cardVocabHash, cardCount, capacity};
}

export function validateReport(request, report, inspection) {
  const release = releaseOf(request.draft);
  if (report.policyHash !== fingerprint(request.policy)) throw new Error('审核策略已变化，需要按当前策略重新检查');
  if (report.status !== 'passed' || report.sha256 !== release.sha256 || report.sizeBytes !== release.sizeBytes) throw new Error('实际包体检查失败或摘要、大小发生变化');
  if (!isDeepStrictEqual(inspection, release.technical)) throw new Error('下载包的技术信息与投稿不符，请作者重新生成投稿');
  if (!Array.isArray(report.files) || !report.files.length || report.files.some(file => !hashPattern.test(file.sha256))) throw new Error('缺少完整包内检查记录');
  if (inspection.packageFormat) {
    const {protocol:p,assets}=inspection;
    const expected={cardCount:p.cardCount,capacity:p.cardVocabSize,cardVocabHash:p.cardVocabHash,
      semanticLookupHash:p.semanticLookupHash,deckCount:inspection.attachmentCounts.decks,...(assets?{sources:assets.sources}:{})};
    if (report.kind!==inspection.kind || report.kind!==request.draft.resource?.kind ||
        Object.entries(expected).some(([key,value])=>report.facts?.[key]!==value) ||
        report.facts?.prefixHash!==request.previous?.cardVocabHash || !report.checks?.includes('semantic-lookup') ||
        (report.facts?.sources&&!report.checks.includes('semantic-sources')) ||
        !['card_vocab.json','semantic_lookup_v1.json','semantic_lookup_v1.npz','manifest.json'].every(path=>report.files.some(row=>row.path===path))) {
      throw new Error('包体类别、语义表、词表前缀或卡组数量与复核结果不符');
    }
  } else if (request.draft.resource) {
    const keys = inspection.kind === 'deck' ? ['main','extra','side'] : ['cardVocabHash','cardCount','capacity'];
    if (report.kind !== inspection.kind || keys.some(key=>report.facts?.[key] !== inspection[key])
        || report.files.length !== 1 || report.files[0].sha256 !== report.sha256
        || report.files[0].sizeBytes !== report.sizeBytes || report.files[0].path !== inspection.filename
        || report.facts?.prefixHash !== request.previous?.cardVocabHash) throw new Error('单文件复核或词表前缀不符');
  }
  return true;
}

export function reviewedRegistry(registry, log, request, report, inspection) {
  if (request.action === 'scan') throw new Error('只读检查不能生成上架目录');
  const actor = authorize(request.policy, request.actor.id, request.action);
  if (!hashPattern.test(request.expectedSha ?? '')) throw new Error('批准或撤回时必须填写完整包 SHA256');
  if (request.action === 'withdraw') {
    if (!request.reason?.trim()) throw new Error('撤回需要填写原因');
    const next = structuredClone(registry);
    const removed = [];
    for (const model of [...next.models, ...(next.resources ?? [])]) {
      model.releases = model.releases.filter(release => {
        if (release.sha256 !== request.expectedSha) return true;
        removed.push(model.kind ? {resourceId:model.id, release} : {modelId:model.id, release});
        return false;
      });
      if (!removed.some(entry=>(entry.resourceId??entry.modelId)===model.id)) continue;
      if (model.releases.length) {
        model.updatedAt = model.releases.map(item => item.createdAt).sort().at(-1);
        if (!model.kind) model.tags = [...model.tags.filter(tag => !/^GKG\d+$/i.test(tag)), `GKG${model.releases[0].packageFormat}`];
      }
    }
    next.models = next.models.filter(model => model.releases.length);
    if (next.resources) next.resources = next.resources.filter(resource => resource.releases.length);
    if (!removed.length) throw new Error('正式目录中未找到此摘要，未执行撤回');
    return { registry: next, log: { ...log, events: [...log.events, {
      action: 'withdraw', sha256: request.expectedSha, reason: request.reason.trim(), actor,
      runUrl: request.runUrl, at: request.createdAt, removed,
    }] } };
  }
  if (request.expectedSha !== releaseOf(request.draft).sha256 || request.expectedDraft !== fingerprint(request.draft)) throw new Error('批准的包摘要或投稿摘要与当前内容不同，请重新检查');
  const release = releaseOf(request.draft);
  githubRelease(release.url, request.policy, downloadKind(release.technical));
  if (!isDeepStrictEqual(request.previous ?? null, resourceBaseline(request, log))) throw new Error('词表基准已变化，请重新检查');
  validateReport(request, report, inspection);
  if (log.events.some(event => event.action === 'withdraw' && event.sha256 === request.expectedSha)) throw new Error('该包曾被撤回，需要单独复审，不能重新自动上架');
  if (log.events.some(event => event.action === 'publish' && event.sha256 === request.expectedSha)) throw new Error('此文件已上架');
  if (log.events.some(event => event.action === 'publish' && event.downloadUrl === release.url)) throw new Error('这个下载地址已有发布记录，请使用新的固定下载地址');
  return { registry: mergeSubmission(registry, request.draft), log: { ...log, events: [...log.events, {
    action: 'publish', sha256: request.expectedSha, draftHash: request.expectedDraft,
    ...(request.draft.resource ? {resourceId:request.draft.resource.id} : {modelId:request.draft.model.id}),
    releaseId: release.id,
    releaseHash: fingerprint(release),
    policyHash: fingerprint(request.policy), actor, issue: request.issue,
    sourceUrl: release.sourceUrl, downloadUrl: release.url,
    runUrl: request.runUrl, at: request.createdAt, report,
  }] } };
}

export function validatePublishedRegistry(registry, log) {
  if (log?.schemaVersion !== 1 || !Array.isArray(log.events)) throw new Error('正式目录缺少有效审核记录');
  for (const model of [...registry.models,...(registry.resources ?? [])]) for (const release of model.releases) {
    const latest = log.events.filter(event => event.sha256 === release.sha256).at(-1);
    if (!latest || latest.action !== 'publish' || (model.kind ? latest.resourceId !== model.id ||
          latest.issue?.author?.login?.toLowerCase() !== model.author.name.toLowerCase() ||
          latest.report?.kind !== model.kind : latest.modelId !== model.id) || latest.releaseId !== release.id
        || latest.releaseHash !== fingerprint(release) || latest.report?.status !== 'passed'
        || latest.report.sha256 !== release.sha256 || !Number.isSafeInteger(latest.actor?.id)
        || !hashPattern.test(latest.policyHash ?? '') || !hashPattern.test(latest.draftHash ?? '')) {
      throw new Error(`发布 ${release.id} 缺少匹配的审核批准记录，或已被撤回`);
    }
  }
}
