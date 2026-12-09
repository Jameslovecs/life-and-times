import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeAccount,addAccount,validAccounts,bindAccount,accountStats} from '../dist/social-accounts.js';
import {fetchBlueskyPage} from '../dist/social-api.js';
import {parseSocial,reviewRows,createImportedMemories} from '../dist/social-import.js';
import {validateProfile,ranked} from '../dist/engine.js';

const did='did:plc:testauthor', other='did:plc:otherauthor';
const account=addAccount([],'Bluesky','test.bsky.social','',()=> 'account-id')[0];
const post=(author=did,id='post1')=>({post:{author:{did:author},uri:`at://${author}/app.bsky.feed.post/${id}`,record:{$type:'app.bsky.feed.post',text:'去北京读大学',createdAt:'2008-09-01T12:00:00Z'}}});
const response=data=>({ok:true,json:async()=>data});

test('profile URLs normalize mobile Weibo, shared Xiaohongshu URLs and platform aliases',()=>{
  assert.equal(normalizeAccount('微博','https://m.weibo.cn/profile/1234567890').url,'https://weibo.com/u/1234567890');
  assert.equal(normalizeAccount('小红书','这是我的主页 https://www.xiaohongshu.com/user/profile/abc123?xsec_token=example&source=share').url,'https://www.xiaohongshu.com/user/profile/abc123');
  assert.equal(normalizeAccount('X','https://twitter.com/Example?lang=en').url,'https://x.com/example');
  assert.equal(normalizeAccount('Instagram','@Example').handle,'example');
  assert.equal(normalizeAccount('Facebook','https://facebook.com/profile.php?id=12345&ref=share').url,'https://www.facebook.com/profile.php?id=12345');
  assert.equal(normalizeAccount('Bluesky','bsky.app/profile/test.bsky.social').handle,'test.bsky.social');
});
test('account input rejects foreign hosts, credentials, scripts, posts and short links',()=>{
  for(const s of ['javascript:alert(1)','https://x.com.evil.test/user','https://user:password@x.com/user','http://x.com/user','https://x.com/user/status/1','https://x.com:444/user','https://x.com/home'])assert.throws(()=>normalizeAccount('X',s));
  assert.throws(()=>normalizeAccount('小红书','https://xhslink.com/a/example'));
  assert.throws(()=>normalizeAccount('Bluesky','test'));
});
test('accounts dedupe canonical identities and validate legacy and new backups',()=>{
  const accounts=addAccount([],'X','@Example','旧日账号',()=> 'x-id');
  assert.throws(()=>addAccount(accounts,'X','https://twitter.com/example'));
  const p={birth:'1990-01-01',name:'我',memories:[],accounts};
  assert.equal(validateProfile(p),true);assert.equal(validateProfile({...p,accounts:undefined}),true);
  assert.equal(validateProfile(JSON.parse(JSON.stringify(p))),true);
  assert.equal(validAccounts([...accounts,...accounts]),false);
  assert.equal(validAccounts([{...accounts[0],url:'https://evil.test'}]),false);
  assert.equal(validAccounts([{...account,actorId:'not-a-did'}]),false);
  assert.throws(()=>addAccount(Array.from({length:20},(_,i)=>({...accounts[0],handle:String(i)})),'X','newaccount'));
});
test('account-bound imports survive editing, account removal, backup and repeated import',()=>{
  const rows=bindAccount(parseSocial('[{"date":"2008-09-01","text":"去北京读大学","place":"北京"}]'),account);
  const memories=createImportedMemories(reviewRows(rows,[],'1990-01-01'),()=> 'memory-id');
  const p=JSON.parse(JSON.stringify({name:'我',birth:'1990-01-01',memories,accounts:[account]}));
  assert.equal(p.memories[0].origin.accountHandle,account.handle);
  assert.equal(accountStats(account,p.memories).count,1);
  p.accounts=[];p.memories[0].note='Edited by me';
  assert.equal(validateProfile(p),true);assert.equal(reviewRows(rows,p.memories,p.birth)[0].duplicate,true);
  assert.ok(ranked(p.birth,p.memories).find(h=>h.date==='2008-08-08').links.length);
});
test('Bluesky API reads only author posts, preserving timestamps and safe original links',async()=>{
  const calls=[];
  const result=await fetchBlueskyPage(account,{fetcher:async(url,options)=>{
    calls.push({url,options});return response(url.includes('getProfile')?{did}:{feed:[post(),post(other),{...post(did,'repost'),reason:{$type:'app.bsky.feed.defs#reasonRepost'}},post()],cursor:'next-page'});
  }});
  assert.equal(result.rows.length,1);assert.equal(result.skipped,3);assert.equal(result.rows[0].date,'2008-09-01');
  assert.equal(result.rows[0].origin.url,`https://bsky.app/profile/${did}/post/post1`);
  assert.equal(result.rows[0].origin.accountId,account.id);assert.equal(result.cursor,'next-page');
  assert.equal(result.actorId,did);
  for(const {url,options} of calls){assert.equal(new URL(url).origin,'https://public.api.bsky.app');assert.equal(options.credentials,'omit');assert.equal(options.referrerPolicy,'no-referrer');assert.equal(options.body,undefined);assert.ok(!url.includes('birth'));}
  assert.equal(new URL(calls[1].url).searchParams.get('actor'),did);
});
test('API continuation uses its resolved identity and cursor; empty feeds are valid',async()=>{
  const calls=[];
  const result=await fetchBlueskyPage(account,{cursor:'next-page',actorId:did,fetcher:async url=>{calls.push(url);return response({feed:[]});}});
  assert.equal(calls.length,1);assert.equal(new URL(calls[0]).searchParams.get('cursor'),'next-page');
  assert.deepEqual(result.rows,[]);assert.equal(result.cursor,'');
});
test('recycled handles and malformed responses cannot be imported as the saved person',async()=>{
  await assert.rejects(fetchBlueskyPage({...account,actorId:did},{fetcher:async()=>response({did:other})}),/身份已经改变/);
  await assert.rejects(fetchBlueskyPage(account,{fetcher:async()=>response({did:'javascript:bad'})}),/身份无效/);
  await assert.rejects(fetchBlueskyPage(account,{cursor:'x',actorId:did,fetcher:async()=>response({feed:'bad'})}),/格式/);
});
test('API rate limits, missing accounts, network failure and cancellation are actionable',async()=>{
  await assert.rejects(fetchBlueskyPage(account,{fetcher:async()=>({ok:false,status:429})}),/过于频繁/);
  await assert.rejects(fetchBlueskyPage(account,{fetcher:async()=>({ok:false,status:404})}),/没有找到/);
  await assert.rejects(fetchBlueskyPage(account,{fetcher:async()=>{throw TypeError('Failed to fetch');}}),/网络/);
  const controller=new AbortController();controller.abort();
  await assert.rejects(fetchBlueskyPage(account,{signal:controller.signal,fetcher:async(_,options)=>{assert.equal(options.signal.aborted,true);throw Object.assign(Error('aborted'),{name:'AbortError'});}}),/取消/);
});
test('Weibo text exports retain original timestamp and string IDs',()=>{
  const rows=parseSocial(JSON.stringify({statuses:[{mblog:{idstr:'1234567890123456789',created_at:'Mon Sep 01 12:00:00 +0800 2008',text_raw:'2008年去北京读大学',text:'<p>different markup</p>'}}]}));
  assert.equal(rows[0].origin.platform,'微博');assert.equal(rows[0].note,'2008年去北京读大学');assert.equal(rows[0].date,'2008-09-01');
  assert.equal(rows[0].origin.externalId,'1234567890123456789');
});
