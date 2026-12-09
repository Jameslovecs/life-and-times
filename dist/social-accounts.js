export const PLATFORMS = {
  X: {label:'X / Twitter', example:'@yourname 或 https://x.com/yourname', host:'x.com', hosts:['x.com','www.x.com','twitter.com','www.twitter.com'], path:'', pattern:/^[a-z0-9_]{1,15}$/i, help:'解压 X 归档，选择 data/tweets.js 或 tweet.js。', guide:'https://help.x.com/en/managing-your-account/how-to-download-your-x-archive'},
  Instagram: {label:'Instagram', example:'@yourname 或 Instagram 个人主页链接', host:'www.instagram.com', hosts:['instagram.com','www.instagram.com'], path:'', pattern:/^[a-z0-9._]{1,30}$/i, help:'从账户中心导出 JSON 格式的帖子，解压后选择 posts_1.json 等文件。'},
  Facebook: {label:'Facebook', example:'Facebook 个人主页链接或用户名', host:'www.facebook.com', hosts:['facebook.com','www.facebook.com','m.facebook.com'], path:'', pattern:/^[a-z0-9.]{1,100}$/i, help:'从账户中心导出 JSON 格式的帖子，选择含 timestamp 与 data[].post 的文件。'},
  微博: {label:'微博', example:'https://weibo.com/u/1234567890 或主页 ID', host:'weibo.com', hosts:['weibo.com','www.weibo.com','m.weibo.cn'], path:'u/', pattern:/^[a-z0-9_\-]{1,80}$/i, help:'可粘贴正文与日期，或导入含 text_raw / created_at 的微博 JSON、通用 JSON / CSV。'},
  小红书: {label:'小红书', example:'https://www.xiaohongshu.com/user/profile/你的ID', host:'www.xiaohongshu.com', hosts:['xiaohongshu.com','www.xiaohongshu.com'], path:'user/profile/', pattern:/^[a-z0-9_\-]{1,80}$/i, help:'可粘贴正文与日期，或导入通用 JSON / CSV。请用完整个人主页链接；暂不读取分享短链或截图。'},
  Bluesky: {label:'Bluesky', example:'yourname.bsky.social 或 bsky.app/profile/…', host:'bsky.app', hosts:['bsky.app','www.bsky.app'], path:'profile/', pattern:/^(?=.{3,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/i, help:'可直接读取公开原创帖与回复，也可导入通用 JSON / CSV。不需要密码。', api:true},
};

// Accept profile identities, never a post URL, access token, or arbitrary host.
export function normalizeAccount(platform, value) {
  const config = PLATFORMS[platform];
  if (!config || typeof value !== 'string') throw Error('请选择支持的平台。');
  let handle = value.trim().replace(/^@/, ''), vanityWeibo = false;
  if (!handle || handle.length > 2048) throw Error('请填写账号用户名或完整个人主页链接。');
  // Chinese apps often copy a sentence plus the profile URL. Accept one full
  // HTTPS profile URL; short links remain unsupported instead of fetching them.
  const shared = handle.match(/https:\/\/[^\s<>"，。]+/g);
  if(shared?.length===1)handle=shared[0];
  if (/^(?:https?:\/\/|www\.)/i.test(handle) || config.hosts.some(h => handle.startsWith(h+'/'))) {
    let url;
    try {url = new URL(/^https?:\/\//i.test(handle) ? handle : 'https://'+handle);} catch {throw Error('个人主页链接格式不正确。');}
    if (url.protocol !== 'https:' || url.username || url.password || url.port || !config.hosts.includes(url.hostname)) throw Error('请使用所选平台的 HTTPS 个人主页链接。');
    const path = url.pathname.replace(/^\/+|\/+$/g, '');
    if (platform === 'Facebook' && path === 'profile.php' && /^\d+$/.test(url.searchParams.get('id') || '')) handle = url.searchParams.get('id');
    else if (platform === '微博' && /^profile\/\d+$/.test(path)) handle=path.slice('profile/'.length);
    else if (platform === '微博' && !path.includes('/')) {handle=path;vanityWeibo=true;}
    else {
      if (config.path && !path.startsWith(config.path)) throw Error('请填写个人主页链接，不是帖子或分享短链。');
      handle = path.slice(config.path.length);
    }
  }
  handle = handle.toLowerCase();
  if (!config.pattern.test(handle) || ['home','explore','search','settings','login','signup','i','intent','p','reel','reels','stories','profile.php','groups','watch','marketplace'].includes(handle)) throw Error('账号格式不正确，请复制个人主页链接或检查用户名。');
  const path = platform === '微博' && (vanityWeibo || !/^\d+$/.test(handle)) ? '' : config.path;
  const url = platform === 'Facebook' && /^\d+$/.test(handle) ? `https://${config.host}/profile.php?id=${handle}` : `https://${config.host}/${path}${handle}`;
  return {platform,handle,url};
}

export function validAccounts(accounts) {
  if (accounts === undefined) return true;
  if (!Array.isArray(accounts) || accounts.length > 20) return false;
  const ids = new Set(), identities = new Set();
  return accounts.every(a => {
    if (!a || typeof a.id !== 'string' || !a.id || a.id.length>100 || typeof a.label !== 'string' || a.label.length>80 || typeof a.addedAt !== 'string' || !Number.isFinite(Date.parse(a.addedAt))) return false;
    try {
      const canonical = normalizeAccount(a.platform,a.url), identity = `${a.platform}|${a.handle}`;
      if (canonical.handle !== a.handle || canonical.url !== a.url || ids.has(a.id) || identities.has(identity)) return false;
      if (a.actorId !== undefined && (a.platform!=='Bluesky' || typeof a.actorId!=='string' || !/^did:(plc:[a-z0-9]+|web:[a-z0-9.:%_-]+)$/i.test(a.actorId) || a.actorId.length>200)) return false;
      if (a.lastReadAt !== undefined && (typeof a.lastReadAt!=='string' || !Number.isFinite(Date.parse(a.lastReadAt)))) return false;
      ids.add(a.id); identities.add(identity); return true;
    } catch {return false;}
  });
}

export function addAccount(accounts=[], platform, input, label='', idFactory=()=>crypto.randomUUID()) {
  const identity = normalizeAccount(platform,input);
  if (accounts.some(a=>a.platform===identity.platform && a.handle===identity.handle)) throw Error('这个账号已经添加，可以直接从账号卡片导入。');
  if (accounts.length>=20) throw Error('最多保存 20 个社交账号，请先移除不再使用的账号。');
  return [...accounts, {id:idFactory(),...identity,label:label.trim().slice(0,80),addedAt:new Date().toISOString()}];
}

export function bindAccount(rows, account) {
  if (!account) return rows;
  return rows.map(row=>({...row,origin:{...row.origin,platform:account.platform,accountId:account.id,accountHandle:account.handle}}));
}

export function accountStats(account, memories) {
  const own = memories.filter(m=>m.origin?.accountId===account.id), dates = own.map(m=>m.date).sort();
  return {count:own.length, from:dates[0] || '', to:dates.at(-1) || ''};
}
