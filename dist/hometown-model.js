import {HISTORY} from './history.js?v=20261208-accounts';

export const currentYear = () => new Date().getFullYear();
const isText = (s, max) => typeof s === 'string' && s.length <= max;
export function validHometown(h) {
  if (h === undefined) return true;
  if (!h || !isText(h.place,80) || !h.place.trim() || !Number.isInteger(h.from) || !Number.isInteger(h.to) || h.from<1900 || h.to>currentYear() || h.from>h.to || !isText(h.people,1000) || !isText(h.details,2000)) return false;
  if (!Array.isArray(h.fragments) || h.fragments.length>200 || !Array.isArray(h.readings) || h.readings.length>50) return false;
  return h.fragments.every(f=>f && isText(f.id,100) && f.id && isText(f.text,3000) && f.text.trim() && isText(f.source,80) && (f.year===null || (Number.isInteger(f.year)&&f.year>=1900&&f.year<=currentYear()))) &&
    new Set(h.fragments.map(f=>f.id)).size===h.fragments.length && h.readings.every(r=>r && isText(r.title,200) && isText(r.url,2000) && wikiURL(r.url) && isText(r.excerpt,1000) && isText(r.query,200));
}
export function wikiURL(url) {
  try {const u=new URL(url);return u.protocol==='https:' && u.hostname==='zh.wikipedia.org' && !u.username && !u.password && u.pathname.startsWith('/wiki/');} catch{return false;}
}
export function fragmentDrafts(text, source='我的讲述', idFactory=()=>crypto.randomUUID()) {
  if (typeof text!=='string'||text.length>20000) throw Error('一次最多整理 20,000 字，请分批添加。');
  return text.split(/\n+/).map(s=>s.trim()).filter(Boolean).map(s=>{
    if(s.length>3000)throw Error('单段超过 3,000 字，请用换行分段。');
    // Only one unambiguous, explicit year is an anchor. A range stays undated.
    const years=[...new Set((s.match(/(?<!\d)(?:19|20)\d{2}(?!\d)/g)||[]).map(Number))];
    const year=years.length===1 && years[0]<=currentYear()?years[0]:null;
    return {id:idFactory(),text:s,year,source};
  });
}
const norm=s=>s.normalize('NFKC').replace(/\s+/g,' ').trim();
export function mergeFragments(existing,drafts){
  const seen=new Set(existing.map(f=>norm(f.text))),result=[...existing];
  for(const f of drafts)if(!seen.has(norm(f.text))){result.push(f);seen.add(norm(f.text));}
  if(result.length>200)throw Error('最多保留 200 段故乡回忆，请先整理现有条目。');
  return result;
}
export function hometownContext(profile){
  const h=profile.hometown;
  if(!h)return null;
  const memories=profile.memories.filter(m=>+m.date.slice(0,4)>=h.from&&+m.date.slice(0,4)<=h.to);
  const fragments=h.fragments.filter(f=>f.year===null||(f.year>=h.from&&f.year<=h.to));
  const text=[h.details,...fragments.map(f=>f.text),...memories.map(m=>m.title+' '+m.note)].join(' ');
  const events=HISTORY.filter(e=>+e.date.slice(0,4)>=h.from&&+e.date.slice(0,4)<=h.to).map(e=>{
    const local=e.place!=='全球'&&e.place.split(' ').some(p=>h.place.includes(p));
    const tags=e.tags.filter(t=>text.includes(t));
    return {...e,reason:local?'地点与故乡相符':tags.length?`同期背景 · 文字提到「${tags[0]}」`:'同一时期的时代背景',local};
  });
  const prompts=[];
  if(!h.people.trim())prompts.push({field:'people',title:'那时，你最常和谁在一起？',hint:'家人、同桌、邻居，记一个称呼就好。'});
  if(!h.details.trim())prompts.push({field:'details',title:'闭上眼，你先想起什么声音或气味？',hint:'楼下的叫卖声、雨后的泥土，或某顿饭的味道。'});
  if(!/学校|路|街|巷|河|桥|院|school|street/i.test(text))prompts.push({field:'story',title:'从家到学校，你会经过哪里？',hint:'想起一条路、一个转角，或者一家小店。'});
  if(!/电视|歌|收音机|游戏|音乐|电影|music|game/i.test(text))prompts.push({field:'story',title:'那几年，你反复听的歌或玩的游戏是什么？',hint:'不知道名字也没关系，写下记得的片段。'});
  if(!prompts.length)prompts.push({field:'story',title:'离开之前，你最后看了一眼什么？',hint:'或写下后来回去时，发现已经改变的一处地方。'});
  return {memories,fragments,events,prompts,imported:memories.filter(m=>m.origin).length,outside:h.fragments.length-fragments.length};
}
export function publicQueries(h){
  const decade=Math.floor(h.from/10)*10;
  return [{label:'故乡的旧事',text:`${h.place} 历史`},{label:'那时的生活',text:`${h.place} ${decade}年代`},{label:'年代背景',text:`${h.from}年`}];
}
export function wikiSearchURL(query){return 'https://zh.wikipedia.org/w/index.php?search='+encodeURIComponent(query);}
export function wikiApiURL(query){
  return 'https://zh.wikipedia.org/w/api.php?'+new URLSearchParams({action:'query',list:'search',srsearch:query,srlimit:'4',format:'json',origin:'*',utf8:'1'});
}
export function normalizeSearch(data,query){
  if(!Array.isArray(data?.query?.search))throw Error('资料服务没有返回可读取的结果。');
  return data.query.search.slice(0,4).filter(r=>typeof r.title==='string'&&typeof r.snippet==='string').map(r=>({title:r.title.slice(0,200),url:'https://zh.wikipedia.org/wiki/'+encodeURIComponent(r.title),excerpt:r.snippet.replace(/<[^>]*>/g,'').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&amp;/g,'&').slice(0,1000),query}));
}
export async function lookupPublicContext(h,fetcher=fetch){
  const queries=publicQueries(h);
  const results=await Promise.allSettled(queries.map(async q=>{
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
    try{const response=await fetcher(wikiApiURL(q.text),{signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer'});if(!response.ok)throw Error('资料服务暂不可用');return normalizeSearch(await response.json(),q.text);}finally{clearTimeout(timer);}
  }));
  const seen=new Set(),readings=[];
  for(const r of results)if(r.status==='fulfilled')for(const article of r.value)if(!seen.has(article.url)){seen.add(article.url);readings.push(article);}
  return {readings,failed:results.filter(r=>r.status==='rejected').length};
}
export function contextMarkdown(profile){
  const h=profile.hometown,c=hometownContext(profile);
  if(!h)return '';
  return [`# ${h.place} · 记忆中的故乡`,`${h.from}—${h.to} 年`,'','> 欲买桂花同载酒，终不似，少年游。','','## 我记得的人',h.people||'尚未补充','','## 声音、气味与日常',h.details||'尚未补充','','## 我的回忆',...h.fragments.map(f=>`\n### ${f.year||'年份待补充'} · ${f.source}\n${f.text}`),'','## 同期已有记录（不保证都发生在故乡）',...c.memories.map(m=>`\n### ${m.date} · ${m.title}\n${m.note}\n地点：${m.place||'未记录'}`),'','## 时代背景（非个人经历）',...c.events.map(e=>`- ${e.date} ${e.title} · ${e.reason}\n  ${e.url}`),'','## 收藏的公开资料（待核对）',...h.readings.map(r=>`- ${r.title}\n  ${r.url}\n  检索词：${r.query}`),'','个人回忆来自用户记录；公开资料不证明个人经历。'].join('\n');
}
