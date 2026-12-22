import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const { site, topics, extra, hidden } = JSON.parse(readFileSync(new URL('../src/lib/site.json', import.meta.url)));
const key = '77b6796a4bd04fc891af57e92cc5e832';
const expected = ['/', ...topics.map(([slug])=>'/guide/'+slug), ...extra.map(path=>'/'+path)];
const allowed = expected.map(path=>{
  assert.match(path, /^\/[a-z0-9/-]*$/);
  assert(![...hidden,'/api/'].some(prefix=>path.startsWith(prefix)),path);
  return site+path;
});

async function request(url, options={}) {
  const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(20000),...options});
  assert(response.ok, url+' HTTP '+response.status);
  return response;
}

const xml = await (await request(site+'/sitemap.xml')).text();
const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match=>match[1]);
assert.deepEqual([...urls].sort(),[...allowed].sort());
const robots = await (await request(site+'/robots.txt')).text();
assert(robots.includes('Sitemap: '+site+'/sitemap.xml'));
for (const prefix of hidden) assert(robots.includes('Disallow: '+prefix),prefix);
for (const url of urls) {
  const response=await request(url);
  const html=await response.text();
  const canonical=html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
  assert(canonical && new URL(canonical).href===url,'Canonical URL mismatch on '+url);
  assert(!/noindex/i.test((response.headers.get('x-robots-tag')||'')+(html.match(/<meta name="robots"[^>]+>/)?.[0]||'')),url);
  assert(html.includes('<title>') && html.includes('name="description"'),url);
  if(url.endsWith('/status'))assert(!html.includes('Unable to verify'),'Service dependency unavailable');
  console.log('OK',url);
}
if(process.argv.includes('--notify')){
  const keyLocation=site+'/'+key+'.txt';
  assert.equal((await (await request(keyLocation)).text()).trim(),key);
  const result=await request('https://api.indexnow.org/indexnow',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({host:new URL(site).hostname,key,keyLocation,urlList:urls})
  });
  console.log('IndexNow',result.status,urls.length);
}
