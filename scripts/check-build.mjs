import { readdir,readFile,stat } from 'node:fs/promises';
import { resolve,join,extname } from 'node:path';
import assert from 'node:assert/strict';

const root=resolve('dist');
const demo=process.argv.includes('--demo');
async function walk(dir){const entries=await readdir(dir,{withFileTypes:true});return (await Promise.all(entries.map(entry=>entry.isDirectory()?walk(join(dir,entry.name)):[join(dir,entry.name)]))).flat();}
const files=await walk(root);
const errors=[];
const exists=async file=>{try{await stat(file);return true;}catch{return false;}};
for(const file of files.filter(file=>extname(file)==='.html')){
  const html=await readFile(file,'utf8');
  for(const match of html.matchAll(/(?:href|src)="(\/[^"\s]*)"/g)){
    const target=new URL(match[1],'https://galateaygo.invalid');
    const pathname=decodeURIComponent(target.pathname);
    const candidate=join(root,pathname.replace(/^\//,''));
    if(!await exists(candidate)&&!await exists(join(candidate,'index.html')))errors.push(`${file}: ${pathname}`);
  }
  if(!demo&&html.includes('data-favorite="preview-'))errors.push(`${file}: 正式站点泄漏示例条目`);
}
for(const lang of ['zh','en']){
  const play=await readFile(join(root,lang,'play/index.html'),'utf8');
  assert.ok(play.includes('id="download"') && play.includes('id="status"'),lang+' Play 下载入口不完整');
  assert.doesNotMatch(play,/<a\b[^>]*\bhref="[^"]*win-x64\.zip"/i,'构建时不能写死下载版本');
}
assert.ok(!files.some(file=>/\.(exe|pyd|gkg|onnx|pth|zip|ydk|yrp)$/i.test(file)), '网站不能托管便携包或用户数据');
const registry=JSON.parse(await readFile(join(root,'catalog/v1.json'),'utf8'));
const resourceIndex=JSON.parse(await readFile(join(root,'catalog/resources-v1.json'),'utf8'));
assert.ok(!registry.resources && resourceIndex.resources[0].id === 'core-main');
for(const res of resourceIndex.resources){
  assert.ok(!res.example && await exists(join(root,'zh/resources',res.id,'index.html')));
  if(res.kind==='vocabulary') assert.ok(await exists(join(root,'feeds','branch-'+res.id+'.xml')));
}
const index=JSON.parse(await readFile(join(root,'catalog/subscriptions-v1.json'),'utf8'));
const active=JSON.parse(await readFile(resolve('registry/models.json'),'utf8'));
const entries=[...active.models,...(active.resources??[]),resourceIndex.resources[0]];
assert.equal(index.schemaVersion,1);
assert.equal(index.projects.length,entries.length);
assert.ok(resourceIndex.resources.every(row=>row.releases.every(version=>!version.technical.packageFormat)));
const manifests=new Set();
for(const entry of entries){
  const project=index.projects.find(p=>p.kind===(entry.kind??'model')&&p.id===entry.id);
  assert.equal(project.latestReleaseId,entry.releases[0].id);
  assert.deepEqual(project.releases.map(v=>v.id),entry.releases.map(v=>v.id));
  assert.equal(project.latestGkgReleaseId,project.releases.find(r=>r.fileType==='gkg')?.id??null);
  for(const lang of ['zh','en']) assert.ok(await exists(join(root,lang,'authors',project.author,'index.html')));
  for(const version of project.releases){
    const original=entry.releases.find(r=>r.id===version.id);
    assert.ok(!index.withdrawn.includes(version.sha256) && version.sha256===original.sha256);
    assert.ok(!manifests.has(version.manifest));
    manifests.add(version.manifest);
    const metadata=JSON.parse(await readFile(join(root,version.manifest),'utf8'));
    assert.equal(metadata.releaseId,version.id);
    assert.equal(metadata.file.sha256,version.sha256);
    assert.equal(metadata.file.url,original.url);
    assert.equal(metadata.file.type,version.fileType);
    assert.equal(metadata.projectId,entry.id);
    assert.deepEqual(metadata.vocabulary,version.vocabulary);
    assert.deepEqual(metadata.semantics,version.semantics);
    if(version.fileType==='gkg')assert.ok(metadata.protocol&&metadata.vocabulary&&metadata.semantics);
  }
}
assert.equal((await readdir(join(root,'catalog/environments'))).length,manifests.size);
assert.ok(registry.models.every(model=>!model.example),'公共目录不能包含示例模型');
assert.equal(await exists(join(root,'zh/models/example-general/index.html')),demo,'示例路由只存在于演示构建');
assert.equal(errors.length,0,errors.join('\n'));
console.log(`静态站点验证通过：${files.length} 个文件，无断开的站内链接；构建模式 ${demo?'演示':'正式'}`);
