import test from 'node:test';
import assert from 'node:assert/strict';
import {fragmentDrafts,mergeFragments,validHometown,hometownContext,publicQueries,lookupPublicContext,normalizeSearch,contextMarkdown} from '../dist/hometown-model.js';
import {validateProfile} from '../dist/engine.js';
const hometown=()=>({place:'北京',from:1998,to:2008,people:'外婆',details:'桂花香',fragments:[],readings:[]});
const profile=()=>({birth:'1990-06-15',name:'测试',memories:[{id:'old',date:'2008-09-01',title:'上大学',note:'在北京读书',place:'北京',category:'升学'}],hometown:hometown()});
test('memory paragraphs retain verbatim text and only anchor unambiguous years',()=>{
  let i=0;const drafts=fragmentDrafts('1999年，我放学去外婆家。\n巷口有桂花香。\n2001年到2008年，我搬了两次家。','我的讲述',()=>String(i++));
  assert.deepEqual(drafts.map(f=>f.year),[1999,null,null]);assert.equal(drafts[2].text,'2001年到2008年，我搬了两次家。');
  assert.equal(fragmentDrafts('2099年，未来的故乡。')[0].year,null);
});
test('duplicate fragments merge without destroying existing notes or IDs',()=>{
  const old=fragmentDrafts('1999年，回家。','原文',()=> 'old');
  const merged=mergeFragments(old,fragmentDrafts('1999年，回家。\n2000年，上学。'));
  assert.equal(merged.length,2);assert.equal(merged[0].id,'old');assert.equal(old.length,1);
});
test('hometown survives complete backup round-trip and old profiles still validate',()=>{
  const p=profile();p.hometown.fragments=fragmentDrafts('1999年，回家。');
  assert.equal(validateProfile(JSON.parse(JSON.stringify(p))),true);
  delete p.hometown;assert.equal(validateProfile(p),true);
  assert.equal(validHometown({...hometown(),from:2010,to:2000}),false);
  assert.equal(validHometown({...hometown(),to:2999}),false);
  assert.equal(validHometown({...hometown(),place:''}),false);
});
test('personal context reuses imports and keeps world events distinct',()=>{
  const p=profile();p.memories[0].origin={platform:'X'};p.hometown.fragments=fragmentDrafts('1999年，走过小巷。\n没有年份的回忆。\n2015年，后来回去。');
  const c=hometownContext(p);assert.equal(c.memories.length,1);assert.equal(c.imported,1);assert.equal(c.fragments.length,2);assert.equal(c.outside,1);
  assert.ok(c.events.find(e=>e.date==='2008-08-08').local);
  assert.ok(c.events.every(e=>+e.date.slice(0,4)>=1998&&+e.date.slice(0,4)<=2008));
});
test('follow-up prompts react to known people and sensory context',()=>{
  const p=profile();let c=hometownContext(p);assert.ok(c.prompts.every(q=>!['people','details'].includes(q.field)));
  p.hometown.people='';p.hometown.details='';c=hometownContext(p);assert.ok(c.prompts.some(q=>q.field==='people'));assert.ok(c.prompts.some(q=>q.field==='details'));
});
test('public lookup transmits only place and era; partial failures remain usable',async()=>{
  const p=profile();p.hometown.people='Private Person';p.hometown.details='Secret childhood details';const requests=[];
  const fetcher=async(url,options)=>{requests.push(url);assert.equal(options.credentials,'omit');if(requests.length===2)throw Error('network');return {ok:true,json:async()=>({query:{search:[{title:'北京历史',snippet:'历史 <span>线索</span>'}]}})};};
  const result=await lookupPublicContext(p.hometown,fetcher);assert.equal(result.failed,1);assert.equal(result.readings.length,1);
  assert.ok(requests.every(url=>!url.includes('Private')&&!url.includes('Secret')&&!url.includes('1990-06-15')));
  assert.equal(result.readings[0].excerpt,'历史 线索');assert.equal(publicQueries(p.hometown).length,3);
});
test('complete lookup failure yields an empty reading list and failure count',async()=>{
  const result=await lookupPublicContext(hometown(),async()=>{throw Error('offline');});assert.equal(result.failed,3);assert.deepEqual(result.readings,[]);
  assert.throws(()=>normalizeSearch({error:'bad'},'北京'));
});
test('reading validation rejects unsafe origins; export labels uncertainty and sources',()=>{
  const p=profile();p.hometown.fragments=fragmentDrafts('小巷里，有桂花香。');
  p.hometown.readings=[{title:'北京',url:'https://zh.wikipedia.org/wiki/北京',excerpt:'公开资料',query:'北京 历史'}];
  assert.equal(validHometown(p.hometown),true);
  assert.match(contextMarkdown(p),/年份待补充/);assert.match(contextMarkdown(p),/时代背景（非个人经历）/);assert.match(contextMarkdown(p),/收藏的公开资料（待核对）/);
  p.hometown.readings[0].url='javascript:alert(1)';assert.equal(validHometown(p.hometown),false);
});
