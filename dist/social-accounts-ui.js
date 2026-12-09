import {PLATFORMS, addAccount, accountStats} from './social-accounts.js?v=20261208-accounts';
import {today} from './engine.js?v=20261208-accounts';

export function setupSocialAccounts({getProfile,isDemo,commitProfile,openImport,esc,toast,confirmAction}) {
  const $=s=>document.querySelector(s), dialog=$('#account-dialog');
  function error(message='') {$('#account-error').textContent=message;$('#account-error').hidden=!message;}
  function guidance() {
    const platform=$('#account-platform').value, config=PLATFORMS[platform];
    $('#account-input').placeholder=config.example;
    $('#account-help').textContent=config.api?'添加后可按需读取公开动态，预览确认后进入编年史。':`${config.help} 添加账号只保存来源，不会登录平台或自动同步。`;
  }
  function open() {
    if (isDemo()) {toast('请先退出示例，再添加自己的社交账号。');return;}
    $('#account-form').reset();error();guidance();
    $('#account-birth-wrap').hidden=!!getProfile();$('#account-birth').required=!getProfile();$('#account-birth').max=today();
    dialog.showModal();
  }
  for (const id of ['#accounts-open','#accounts-start','#home-accounts']) $(id).onclick=open;
  $('#account-platform').onchange=guidance;
  $('#account-form').onsubmit=e=>{
    e.preventDefault();error();
    try {
      const profile=getProfile() || {name:'我',birth:$('#account-birth').value,memories:[]};
      const accounts=addAccount(profile.accounts,$('#account-platform').value,$('#account-input').value,$('#account-label').value);
      const outcome=commitProfile({...profile,accounts});
      if (!outcome.ok) throw Error(outcome.message);
      dialog.close();$('#accounts-section').scrollIntoView({behavior:'smooth',block:'center'});
      toast('账号已添加。选择粘贴动态、文件导入或可用的公开读取。');
    } catch(e) {error(e.message);}
  };
  function render() {
    const p=getProfile(), accounts=p?.accounts || [];
    $('#accounts-section').hidden=!p || isDemo();
    $('#accounts-count').textContent=`${accounts.length} 个账号 · 只保存在此浏览器`;
    $('#accounts-empty').hidden=!!accounts.length;
    $('#accounts-list').innerHTML=accounts.map(a=>{
      const stats=accountStats(a,p.memories), config=PLATFORMS[a.platform];
      return `<article class="account-card"><div class="account-card-head"><span class="account-platform">${esc(config.label)}</span><span class="account-method">${config.api?'支持公开读取':'粘贴 / 文件导入'}</span></div><h3>${esc(a.label || '@'+a.handle)}</h3><a class="account-profile" href="${esc(a.url)}" target="_blank" rel="noopener noreferrer">@${esc(a.handle)} · 查看主页</a><p>${stats.count} 条已归档${stats.count?` · ${esc(stats.from)} 至 ${esc(stats.to)}`:' · 还没有导入动态'}</p><div class="account-actions">${config.api?`<button class="primary" data-account-api="${esc(a.id)}">读取公开动态</button>`:`<button class="primary" data-account-paste="${esc(a.id)}">粘贴动态</button>`}<button class="outline" data-account-import="${esc(a.id)}">导入文件</button><button class="text-button" data-account-remove="${esc(a.id)}">移除账号</button></div>${a.lastReadAt?`<small>上次确认导入 ${esc(a.lastReadAt.slice(0,10))} · 按需读取，无后台同步</small>`:''}</article>`;
    }).join('');
  }
  $('#accounts-list').onclick=e=>{
    const b=e.target.closest('button');if(!b)return;
    const id=b.dataset.accountApi || b.dataset.accountImport || b.dataset.accountPaste || b.dataset.accountRemove;
    const a=getProfile()?.accounts?.find(a=>a.id===id);if(!a)return;
    if (b.dataset.accountRemove) confirmAction('移除这个账号？',`将移除 ${PLATFORMS[a.platform].label} @${a.handle} 的账号入口。已经导入的记忆及其来源仍然保留。`,()=>{
      const p=getProfile();const outcome=commitProfile({...p,accounts:p.accounts.filter(x=>x.id!==id)});
      toast(outcome.ok?'账号已移除，已归档的记忆仍在。':outcome.message);
    });
    else openImport(id,b.dataset.accountApi?'api':b.dataset.accountPaste?'paste':'file');
  };
  return {render,open};
}
