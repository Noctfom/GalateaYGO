import { branchFeed, authorFeed, vocabularies, type Resource } from '../../lib/resource-catalog';

export function getStaticPaths() {
  const feeds = new Map<string,Resource[]>();
  for (const item of vocabularies) {
    feeds.set(branchFeed(item),[item]);
    const key = authorFeed(item);
    feeds.set(key,[...(feeds.get(key) ?? []),item]);
  }
  return [...feeds].map(([key,items])=>({params:{key},props:{items}}));
}
const xml = (s:string) => s.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,'')
  .replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
export function GET({params,props}:{params:{key:string};props:{items:Resource[]}}) {
  const url = 'https://galateaygo.link';
  const self = url+'/feeds/'+params.key+'.xml';
  const entries = props.items.flatMap(item=>item.releases.map(release=>({
    href:url+'/zh/resources/'+item.id+'/?version='+release.id, release,
    title:release.name+' · '+release.label, date:release.createdAt+'T00:00:00Z',
  }))).sort((a,b)=>b.date.localeCompare(a.date));
  const title = params.key.startsWith('author-') ? '@'+props.items[0].author.name : props.items[0].releases[0].name;
  return new Response([
    '<?xml version="1.0" encoding="utf-8"?>',
    '<feed xmlns="http://www.w3.org/2005/Atom"><title>GalateaYGO · '+xml(title)+'</title>',
    '<link rel="self" href="'+self+'"/><id>'+self+'</id><updated>'+entries[0].date+'</updated>',
    '<author><name>'+xml(props.items[0].author.name)+'</name></author>',
    ...entries.map(({href,release,title,date})=>'<entry><title>'+xml(title)+'</title><id>'+href+'</id><link href="'+href+'"/><updated>'+date+'</updated><summary>'+xml(release.notes.zh)+'</summary></entry>'),
    '</feed>',
  ].join('\n'),{headers:{'Content-Type':'application/atom+xml; charset=utf-8'}});
}
