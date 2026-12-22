import { resources } from '../../lib/resource-catalog';
// 旧版客户端只识别 JSON 和 YDK，混合分支的 GKG 通过订阅索引提供
const singles = resources.flatMap(item=>{
  const releases=item.releases.filter(r=>!r.technical.packageFormat);
  return releases.length?[{...item,updatedAt:releases[0].createdAt,releases}]:[];
});
export const GET = () => new Response(JSON.stringify({schemaVersion:1,resources:singles}), {
  headers:{'Content-Type':'application/json; charset=utf-8','Access-Control-Allow-Origin':'*'},
});
