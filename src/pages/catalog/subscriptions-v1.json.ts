import { subscriptionIndex } from '../../lib/resource-catalog';
export const GET = () => new Response(JSON.stringify(subscriptionIndex()),{
  headers:{'Content-Type':'application/json; charset=utf-8','Access-Control-Allow-Origin':'*'},
});
