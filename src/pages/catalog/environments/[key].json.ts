import { projects, manifestKey, environmentManifest } from '../../../lib/resource-catalog';

export function getStaticPaths(){
  return projects.flatMap(entry=>entry.releases.map(version=>({
    params:{key:manifestKey(entry,version)},props:{manifest:environmentManifest(entry,version)},
  })));
}
export const GET = ({props}:{props:{manifest:ReturnType<typeof environmentManifest>}}) =>
  new Response(JSON.stringify(props.manifest,null,2),{
    headers:{'Content-Type':'application/json; charset=utf-8','Access-Control-Allow-Origin':'*'},
  });
