import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inspectResource, facetsFromFields, vocabularyHash, matchesVocabulary, vocabularyMatch, downloadKind, releaseOf } from '../src/lib/resources.mjs';
import { buildSubmission } from '../src/lib/submission.mjs';
import { validateRegistry } from '../scripts/validate-registry.mjs';
import { mergeSubmission } from '../scripts/prepare-submission.mjs';
import { githubRelease, parseSubmission, resourceBaseline, reviewedRegistry, fingerprint, validatePublishedRegistry } from '../scripts/moderation/policy.mjs';
import { inspectGkg } from '../src/lib/gkg.mjs';
import { fixture,manifest,bundle } from './support/gkg-fixture.mjs';

const policy=JSON.parse(readFileSync(new URL('../registry/moderation-policy.json',import.meta.url)));
const actor=policy.roles.administrators[0];
const owner={id:1001,login:'TestAuthor'};
const initial={registry:{schemaVersion:1,models:[]},log:{schemaVersion:1,events:[]}};
const mapping=(cards={'12':10,'2':11})=>({
  format_version:1,capacity:20000,first_card_token_id:10,
  reserved_tokens:{PAD:0,UNK:1,HIDDEN_HAND:2,HIDDEN_SZONE:3},
  card_count:Object.keys(cards).length,cards,vocabulary_sha256:vocabularyHash(cards,20000),
});
const inspect=(value)=>inspectResource(new File([JSON.stringify(value)],'card_vocab.json'));
const fields={
  name:'Test',slug:'lab',summary:'词表',author:owner.login,releaseLabel:'v1',license:'MIT',
  releaseDate:'2026-10-12',sourceUrl:'https://github.com/TestAuthor/project/releases/tag/v1',
  downloadUrl:'https://github.com/TestAuthor/project/releases/download/v1/card_vocab.json',
  tags:'先攻, 控制 ;先攻',decks:'烙印、龙',environments:'OCG， TCG',diyCards:'on',
};
const submit=async value=>buildSubmission({
  ...fields,downloadUrl:fields.downloadUrl.replace('/v1/', '/v'+(value.card_count-1)+'/'),
},await inspect(value));
function review(state,draft,user=owner){
  const tech=releaseOf(draft).technical;
  const {sha256,sizeBytes,kind,filename,schemaVersion,...facts}=tech;
  const request={action:'publish',policy,actor,draft,issue:{author:user},expectedSha:sha256,expectedDraft:fingerprint(draft)};
  request.previous=resourceBaseline(request,state.log);
  if(request.previous)facts.prefixHash=request.previous.cardVocabHash;
  const report={status:'passed',kind,sha256,sizeBytes,policyHash:fingerprint(policy),facts,files:[{path:filename,sizeBytes,sha256}]};
  return {request,report,apply:()=>reviewedRegistry(state.registry,state.log,request,report,tech)};
}

test('词表映射按字符串键排序，排版变化只改变文件摘要',async()=>{
  const value=mapping();
  const first=await inspect(value);
  assert.equal(first.cardVocabHash,'e221e8d1ce43d08990607733a139e47d059146b36def6e129465f0d10bc5eb28');
  const other=await inspectResource(new File([JSON.stringify(value,null,2)],'v.json'));
  assert.equal(first.cardVocabHash,other.cardVocabHash);
  assert.notEqual(first.sha256,other.sha256);
  const model={technical:{protocol:{cardVocabHash:first.cardVocabHash,cardCount:2,cardVocabSize:20000}}};
  assert(matchesVocabulary(model,{technical:other}));
  assert(!matchesVocabulary(model,{technical:{...first,cardCount:3}}));
});

test('拒绝错位、非连续、重复、非标准卡密、被修改摘要和多余数据',async()=>{
  const duplicate=JSON.stringify(mapping()).replace('"12":10','"12":20,"12":10');
  await assert.rejects(inspectResource(new File([duplicate],'card_vocab.json')),{code:'resource'});
  for(const bad of [mapping({'12':11}),mapping({'1':10,'2':10}),mapping({'02':10}),
    {...mapping(),vocabulary_sha256:'b'.repeat(64)},{...mapping(),extra:{}},{...mapping(),capacity:11},
    {...mapping(),reserved_tokens:{PAD:0}},{...mapping(),card_count:3}]){
    await assert.rejects(inspect(bad),{code:'resource'});
  }
});

test('YDK 分区和重复卡牌按实际张数统计，拒绝错误分区和超限文件',async()=>{
  const ydk=body=>inspectResource(new File([body],'测试.ydk'));
  const info=await ydk('#created by Example\r\n#main\r\n123\n123\n#extra\n44\n!side\n');
  assert.deepEqual([info.main,info.extra,info.side],[2,1,0]);
  for(const bad of ['#main\n0','1\n#main\n2','#main\n1\n!side\n#extra','#main\n5\nabc','#extra\n1','#main\n','a'.repeat(1048577)])await assert.rejects(ydk(bad));
  const draft=buildSubmission({...fields,downloadUrl:fields.downloadUrl.replace('card_vocab.json','deck.ydk')},info);
  assert.equal(review(initial,draft).apply().registry.resources[0].kind,'deck');
  assert.throws(()=>buildSubmission(fields,info));
});

test('分支身份绑定投稿者、发布版本与文件，独立投稿不会增加模型',async()=>{
  const draft=await submit(mapping());
  const parsed=parseSubmission('```json\n'+JSON.stringify(draft)+'\n```');
  assert.equal(parsed.resource.id,'testauthor--lab');
  assert.equal(releaseOf(parsed).facets.vocabulary,'independent');
  assert.throws(()=>review(initial,draft,{...owner,login:'other'}));
  const state=review(initial,draft).apply();
  assert.equal(state.registry.models.length,0);
  validatePublishedRegistry(state.registry,state.log);
  assert.throws(()=>mergeSubmission(state.registry,draft));
  assert.throws(()=>validatePublishedRegistry(state.registry,initial.log));
  const modified=structuredClone(state.registry);
  modified.resources[0].releases[0].facets.diyCards=false;
  assert.throws(()=>validatePublishedRegistry(modified,state.log));
  const broken=structuredClone(draft);
  broken.resource.author.name='Another';
  assert.throws(()=>mergeSubmission(initial.registry,broken));
});

test('追加分支保留两个版本，撤回后仍然记住分配过的编号和作者',async()=>{
  const first=review(initial,await submit(mapping())).apply();
  const draft=await submit(mapping({'12':10,'2':11,'4':12}));
  assert.throws(()=>review(first,draft,{...owner,id:2}));
  const overwrite=structuredClone(draft);
  releaseOf(overwrite).url=fields.downloadUrl;
  assert.throws(()=>mergeSubmission(first.registry,overwrite),/固定下载地址/);
  assert.throws(()=>review(first,overwrite).apply(),/固定下载地址/);
  const bad=review(first,draft);
  bad.report.facts.prefixHash='0'.repeat(64);
  assert.throws(()=>bad.apply(),/前缀/);
  const next=review(first,draft);
  const state=next.apply();
  assert.deepEqual(validateRegistry(state.registry),[]);
  assert.equal(state.registry.resources[0].releases.length,2);
  const withdrawn=reviewedRegistry(state.registry,state.log,{...next.request,action:'withdraw',reason:'作者撤回'});
  validatePublishedRegistry(withdrawn.registry,withdrawn.log);
  assert.deepEqual(withdrawn.registry,first.registry);
  assert.equal(resourceBaseline(next.request,withdrawn.log).cardCount,3);
  assert.throws(()=>review(withdrawn,draft,{...owner,id:2}));
  assert.throws(()=>validatePublishedRegistry(state.registry,withdrawn.log));
  assert.throws(()=>mergeSubmission(first.registry,{...draft,model:{}}));
});

test('固定下载链接按数据类型隔离，控制标签大小并保留卡组和环境',()=>{
  assert.equal(githubRelease(fields.downloadUrl,policy,'vocabulary').filename,'card_vocab.json');
  assert.throws(()=>githubRelease(fields.downloadUrl,policy));
  assert.throws(()=>githubRelease(fields.downloadUrl,policy,'deck'));
  assert.throws(()=>githubRelease(fields.downloadUrl.replace('/download/v1/','/latest/download/'),policy,'vocabulary'));
  const tags=facetsFromFields(fields);
  assert.deepEqual(tags.decks,['烙印','龙']);
  assert.deepEqual(tags.environments,['OCG','TCG']);
  assert.deepEqual(tags.tags,['先攻','控制']);
  assert.throws(()=>facetsFromFields({tags:'A'.repeat(37)}));
  assert.throws(()=>facetsFromFields({tags:'a,b,c,d,e,f,g,h,i'}));
});

test('包内模型可使用较短词表，不能声称超出包内词表范围',async()=>{
  const source=manifest(5);
  const model=source.model_artifacts[0];
  model.card_vocab_card_count--;
  model.card_vocab_hash='a'.repeat(64);
  const meta=await inspectGkg(await fixture(source));
  assert.equal(meta.artifacts[0].vocabularyPrefix.cardCount,model.card_vocab_card_count);
  model.card_vocab_card_count+=2;
  await assert.rejects(inspectGkg(await fixture(source)));
});

const pack=async(version,kind,options)=>inspectResource(await bundle(version,options),{filename:'test.gkg',resourceKind:kind});
const full={overrides:{includes_kb:true,includes_code_semantics:true},files:['knowledge_base.json','code_embeddings.npy','code_embeddings_idx.json']};
const postPackage=(inspection,tag)=>buildSubmission({
  ...fields,releaseLabel:tag,downloadUrl:fields.downloadUrl.replace('/v1/card_vocab.json','/'+tag+'/test.gkg'),
  database:'Custom',scripts:'example rev 1',banlist:'OCG',
},inspection);
function reviewPackage(state,draft){
  const staged=review(state,draft);
  const {report}=staged;
  report.facts={...report.facts,semanticLookupHash:report.facts.protocol.semanticLookupHash,
    deckCount:report.facts.attachmentCounts.decks,sources:report.facts.assets.sources};
  report.files=['manifest.json','card_vocab.json','semantic_lookup_v1.json','semantic_lookup_v1.npz']
    .map(path=>({path,sha256:report.sha256}));
  report.checks=['semantic-lookup',...(report.facts.sources?['semantic-sources']:[])];
  return staged;
}
test('无模型 GKG 允许语义源和多类资源，模型与卡组分类严格区分',async()=>{
  const compiled=await pack(4,'vocabulary');
  assert.equal(downloadKind(compiled),'bundle');
  assert.equal(compiled.assets.sources,false);
  assert.equal(compiled.modelId,undefined);
  assert.deepEqual(compiled.artifacts,[]);
  const source=await pack(5,'vocabulary',full);
  assert.equal(source.assets.sources,true);
  const reviewed=reviewPackage(initial,postPackage(source,'source'));
  assert.equal(reviewed.apply().registry.resources[0].kind,'vocabulary');
  reviewed.report.checks=['semantic-lookup'];
  assert.throws(()=>reviewed.apply(),/复核结果/);
  const deck=await pack(5,'deck');
  assert.equal(deck.attachmentCounts.decks,1);
  assert.equal(reviewPackage(initial,postPackage(deck,'d1')).apply().registry.resources[0].kind,'deck');
  assert.throws(()=>buildSubmission(fields,deck));
  await assert.rejects(pack(4,'deck'));
  await assert.rejects(inspectResource(await fixture(),{filename:'weighted.gkg',resourceKind:'vocabulary'}));
  await assert.rejects(pack(4,'vocabulary',{files:['extra.pth']}));
  await assert.rejects(pack(4,'vocabulary',{files:['knowledge_base.json']}));
  await assert.rejects(pack(4,'vocabulary',{missing:['semantic_lookup_v1.npz']}));
  await assert.rejects(pack(4,'vocabulary',{overrides:{models_included:['model.pth']}}));
});

test('同一分支可只变更语义，审核复核真实语义摘要并校验旧编号',async()=>{
  const one=await pack(4,'vocabulary');
  const two=await pack(4,'vocabulary',{overrides:{semantic_lookup_hash:'e'.repeat(64)}});
  const initialDraft=postPackage(one,'s1');
  const state=reviewPackage(initial,initialDraft).apply();
  const next=postPackage(two,'s2');
  assert.equal(releaseOf(next).environment.scripts,'example rev 1');
  assert.equal(reviewPackage(state,next).apply().registry.resources[0].releases.length,2);
  const bad=reviewPackage(state,next);
  bad.report.facts.semanticLookupHash=one.protocol.semanticLookupHash;
  assert.throws(bad.apply,/复核/);
  const moved=await pack(4,'vocabulary',{overrides:{card_vocab_hash:'c'.repeat(64)}});
  assert.throws(()=>mergeSubmission(state.registry,postPackage(moved,'s3')),/同映射/);
  const wrong=structuredClone(next);
  releaseOf(wrong).environment={scripts:'a'.repeat(121)};
  assert.throws(()=>mergeSubmission(state.registry,wrong),/120/);
  const model={technical:await inspectGkg(await fixture())};
  assert.equal(vocabularyMatch(model,{technical:one}),'exact');
  assert.equal(vocabularyMatch(model,{technical:two}),'semantic-change');
  assert.equal(vocabularyMatch(model,{technical:moved}),'different');
  assert.equal(vocabularyMatch(model,{technical:{...one,protocol:undefined}}),'mapping');
  assert.equal(vocabularyMatch(model,{technical:{...one,protocol:{...one.protocol,schemaRevision:10}}}),'protocol-change');
});
