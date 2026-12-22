import registry from '../../registry/models.json';
import audit from '../../registry/moderation-log.json';
import pins from '../../registry/core-vocabulary.json';
import { mainBranch, matchesVocabulary, vocabularyMatch } from './resources.mjs';
import { models, type Model, type Release, type Facets, type Environment, text, type Lang } from './catalog';

type Copy = Record<'zh'|'en',string>;
export type ResourceRelease = {
  id: string; name: string; label: string; createdAt: string; license: string; facets: Facets;
  environment?:Environment; summary: Copy; notes: Copy; sourceUrl: string; url: string; sha256: string; sizeBytes: number;
  technical: { filename:string; packageFormat?: number; modelProtocol?:number;
    assets?:{sources:boolean;staples:boolean;hashMapping:boolean;provenance:boolean;compatibility:boolean};
    protocol?:{schemaRevision:number;schemaHash:string;semanticLookupHash:string;semanticLookupCardCount:number;semanticLookupFormatVersion:number;cardVocabHash:string;cardCount:number;cardVocabSize:number};
    attachmentCounts?:Record<string,number>; cardCount?:number; capacity?:number; cardVocabHash?:string; main?:number; extra?:number; side?:number };
};
export type Resource = {
  id:string; slug:string; kind:'vocabulary'|'deck'; author:{name:string;github:string};
  updatedAt:string; releases:ResourceRelease[];
};

const core: Resource = {
  id:mainBranch, slug:mainBranch, kind:'vocabulary', updatedAt:pins[0].createdAt,
  author:{name:'Noctfom',github:'https://github.com/Noctfom'},
  releases:pins.map(({commit,createdAt,technical})=>({
    id:commit, name:'Galatea Core · main', label:commit.slice(0,8), createdAt, license:'Galatea-Core',
    summary:{zh:'主线卡密与模型编号的对应表。可按 Core 提交记录查找历史版本。', en:'Mainline card codes and model token IDs, indexed by Core commit.'},
    notes:{zh:'来自 Galatea-Core 主仓库。下载地址固定到本次提交，可用于核对模型打包时的词表。',en:'Pinned to a Galatea-Core commit for comparison with the vocabulary in a model package.'},
    facets:{decks:[],environments:[],tags:[],vocabulary:'core',diyCards:false,diyEnvironment:false},
    url:'https://raw.githubusercontent.com/Noctfom/Galatea-Core/'+commit+'/card_vocab.json',
    sourceUrl:'https://github.com/Noctfom/Galatea-Core/commit/'+commit,
    sha256:technical.sha256, sizeBytes:technical.sizeBytes, technical,
  })),
};
const community = (registry as {resources?:Resource[]}).resources ?? [];
export const resources = [core,...[...community].sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt))];
export const vocabularies = resources.filter(item=>item.kind==='vocabulary');
export const linksFor = (release:Release) => vocabularies.flatMap(branch =>
  branch.releases.filter(version=>matchesVocabulary(release,version)).map(version=>({branch,version})));
export const branchFeed = (resource:Resource) => 'branch-'+resource.id;
export const authorFeed = (resource:Resource) => 'author-'+resource.author.name.toLowerCase();

// 只从实际扫描过的附件摘要建立关联，不把完整审核记录带到前端
const decks = new Map(resources.filter(item=>item.kind==='deck').flatMap(branch=>
  branch.releases.filter(version=>!version.technical.packageFormat).map(version=>[version.sha256,{branch,version}] as const)));
type Scan = {
  action:string;sha256:string;report?:{files:{path:string;sha256:string}[];
    facts?:{codeDimension?:number;codeRows?:number;featureEncoding?:number|null;sourceDatabaseSha256?:string|null;sources?:boolean;semanticLookupHash?:string}};
};
const history = audit.events as Scan[];
const reports = new Map(history.filter(e=>e.action==='publish').map(e=>[e.sha256,e.report]));
export const withdrawn = [...new Set(history.filter(e=>e.action==='withdraw').map(e=>e.sha256))];
const deckDigests = new Map(history.filter(e=>e.action==='publish').map(event=>[
  event.sha256, new Set(event.report?.files.filter(f=>f.path.startsWith('content/decks/')).map(f=>f.sha256)),
]));
export function includedDecks(release:Release|ResourceRelease){
  return [...(deckDigests.get(release.sha256??'')??[])].flatMap(sha=>decks.has(sha)?[decks.get(sha)!]:[]);
}

export type Project=Model|Resource;
export const projects:Project[]=[...resources,...models.filter(model=>!model.example)];
export const kindOf=(entry:Project)=>'kind' in entry?entry.kind:'model';
export const authorOf=(entry:Project)=>entry.author.github?new URL(entry.author.github).pathname.split('/')[1]:'';
export const ownerKey=(entry:Project)=>authorOf(entry).toLowerCase();
export const authors = [...new Set(projects.map(ownerKey).filter(Boolean))].map(key=>{
  const items=projects.filter(item=>ownerKey(item)===key).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
  return {key,login:authorOf(items[0]),items};
}).sort((a,b)=>b.items[0].updatedAt.localeCompare(a.items[0].updatedAt));
export const resourceFormat=(version:ResourceRelease)=>version.technical.packageFormat
  ?'GKG '+version.technical.packageFormat : version.technical.cardVocabHash?'JSON':'YDK';
export function matchLabel(model:Release,version:ResourceRelease,lang:Lang){
  switch(vocabularyMatch(model,version)){
    case 'exact': return text(lang,'映射、语义与协议一致','Same mapping, semantics and protocol');
    case 'mapping': return text(lang,'映射一致，未附语义','Same mapping, no semantic tables');
    case 'semantic-change':return text(lang,'映射一致，语义有差异','Same mapping, different semantics');
    case 'protocol-change':return text(lang,'语义一致，协议有差异','Same semantics, different protocol');
    default:return text(lang,'词表不同','Different vocabulary');
  }
}

// 每份清单只输出当前发布的公开字段，撤回后由构建流程移除
export const manifestKey=(entry:Project,version:Release|ResourceRelease)=>kindOf(entry)+'-'+version.id;
export const manifestUrl=(entry:Project,version:Release|ResourceRelease)=>'/catalog/environments/'+manifestKey(entry,version)+'.json';
export function environmentManifest(entry:Project,version:Release|ResourceRelease) {
  const info=version.technical;
  const protocol=info?.protocol;
  const report=entry.id===mainBranch&&'kind' in entry?undefined:reports.get(version.sha256??'');
  const facts=report?.facts;
  const mapping=protocol?.cardVocabHash??info?.cardVocabHash;
  const gkg=info?.packageFormat??('packageFormat' in version?version.packageFormat:undefined);
  const fileType=gkg?'gkg':kindOf(entry)==='vocabulary'?'json':'ydk';
  const sources=info?.assets?.sources??facts?.sources??null;
  return {
    schemaVersion:1,projectId:entry.id,kind:kindOf(entry),author:ownerKey(entry),releaseId:version.id,
    label:version.label,createdAt:version.createdAt,sourceUrl:version.sourceUrl,
    file:{type:fileType,name:info?.filename,url:version.url,sizeBytes:version.sizeBytes,sha256:version.sha256},
    protocol:protocol?{packageFormat:gkg,modelProtocol:info?.modelProtocol,schemaRevision:protocol.schemaRevision,schemaHash:protocol.schemaHash}:null,
    vocabulary:mapping?{hash:mapping,cardCount:protocol?.cardCount??info?.cardCount,capacity:protocol?.cardVocabSize??info?.capacity}:null,
    semantics:protocol?{hash:protocol.semanticLookupHash,format:protocol.semanticLookupFormatVersion,
      cardCount:protocol.semanticLookupCardCount,codeDimension:facts?.codeDimension??null,codeRows:facts?.codeRows??null,
      featureEncoding:facts?.featureEncoding??null,sources,
      verified:!!facts?.semanticLookupHash&&facts.semanticLookupHash===protocol.semanticLookupHash}:null,
    declaredDatabaseSha256:facts?.sourceDatabaseSha256??null,declared:version.environment??{},
    attachmentCounts:info?.attachmentCounts??{},assets:info?.assets??null,
    decks:(report?.files??[]).filter(file=>file.path.startsWith('content/decks/'))
      .map(file=>({path:file.path.slice('content/decks/'.length),sha256:file.sha256})),
    formats:version.facets?.environments??[],diyCards:version.facets?.diyCards??false,diyEnvironment:version.facets?.diyEnvironment??false,
  };
}
export function subscriptionIndex(){
  return {schemaVersion:1,withdrawn,projects:projects.map(entry=>({
    id:entry.id,kind:kindOf(entry),author:ownerKey(entry),name:'kind' in entry?entry.releases[0].name:entry.name,
    latestReleaseId:entry.releases[0].id,
    latestGkgReleaseId:entry.releases.find(r=>r.technical?.packageFormat)?.id??null,
    releases:entry.releases.map(version=>{
      const details=environmentManifest(entry,version);
      return {id:version.id,label:version.label,createdAt:version.createdAt,manifest:manifestUrl(entry,version),
        fileType:details.file.type,sha256:version.sha256,vocabulary:details.vocabulary,semantics:details.semantics};
    }),
  }))};
}
