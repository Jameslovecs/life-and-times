import {parseSocial} from './social-import.js?v=20261208-accounts';
import {bindAccount, normalizeAccount} from './social-accounts.js?v=20261208-accounts';

const BASE = 'https://public.api.bsky.app/xrpc/';
export const API_PREVIEW_LIMIT = 500;
async function request(method, parameters, fetcher, signal) {
  const url = new URL(BASE+method);
  for (const [key,value] of Object.entries(parameters)) url.searchParams.set(key,String(value));
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener('abort',abort,{once:true});
  if (signal?.aborted) controller.abort();
  const timeout = setTimeout(abort,15000);
  try {
    const response = await fetcher(url.href,{signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer'});
    if (!response.ok) throw Error(response.status===429 ? '平台请求过于频繁，请稍后重试。' : response.status===400 || response.status===404 ? '没有找到这个公开账号，或它不允许公开读取。请检查用户名。' : '平台暂时无法读取，请稍后重试或使用文件导入。');
    return await response.json();
  } catch (error) {
    if (error.name==='AbortError') throw Error(signal?.aborted ? '已取消读取。' : '读取超时，请重试；已预览的内容不会丢失。');
    if (error instanceof TypeError) throw Error('网络无法连接 Bluesky，请重试或使用文件导入。');
    throw error;
  } finally {clearTimeout(timeout);signal?.removeEventListener('abort',abort);}
}

export async function fetchBlueskyPage(account,{cursor='',actorId='',signal,fetcher=fetch}={}) {
  if (account.platform!=='Bluesky') throw Error('这个平台目前使用文件导入。');
  normalizeAccount('Bluesky',account.handle);
  if (typeof cursor!=='string' || cursor.length>2000) throw Error('分页信息无效，请重新读取。');
  let actor = actorId || account.actorId;
  // Resolve the current handle, and pin the DID: a recycled handle must not
  // silently append someone else's posts to an existing person's chronology.
  if (!cursor || !actor) {
    const identity = await request('app.bsky.actor.getProfile',{actor:account.handle},fetcher,signal);
    if (typeof identity.did!=='string' || !/^did:(plc:[a-z0-9]+|web:[a-z0-9.:%_-]+)$/i.test(identity.did) || identity.did.length>200) throw Error('平台返回的账号身份无效。');
    if (account.actorId && identity.did!==account.actorId) throw Error('这个用户名对应的身份已经改变。请检查账号，确认后移除并重新添加。');
    actor=identity.did;
  }
  const data = await request('app.bsky.feed.getAuthorFeed',{actor,limit:100,filter:'posts_with_replies',includePins:false,...(cursor?{cursor}:{})},fetcher,signal);
  if (!Array.isArray(data.feed) || data.feed.length>100) throw Error('平台返回的动态格式不正确，请稍后重试。');
  const seen = new Set(); let skipped=0;
  const posts = data.feed.flatMap(item=>{
    const p=item?.post, r=p?.record;
    if (item?.reason || p?.author?.did!==actor || r?.$type!=='app.bsky.feed.post' || typeof r.text!=='string' || typeof p.uri!=='string' || !p.uri.startsWith(`at://${actor}/app.bsky.feed.post/`)) {skipped++;return [];}
    const rkey=p.uri.split('/').at(-1);
    if (!/^[a-zA-Z0-9._~:-]+$/.test(rkey) || p.uri.length>200 || seen.has(p.uri)) {skipped++;return [];}
    seen.add(p.uri);
    return [{id:p.uri,date:r.createdAt,text:r.text,platform:'Bluesky',url:`https://bsky.app/profile/${actor}/post/${rkey}`}];
  });
  return {rows:posts.length?bindAccount(parseSocial(JSON.stringify(posts)),account):[],actorId:actor,cursor:typeof data.cursor==='string' && data.cursor.length<=2000?data.cursor:'',skipped};
}
