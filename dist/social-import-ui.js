import {CATEGORIES, MAX_BYTES, parseSocial, reviewRows, createImportedMemories, safeUrl} from './social-import.js?v=20261208-accounts';
import {PLATFORMS, bindAccount} from './social-accounts.js?v=20261208-accounts';
import {fetchBlueskyPage, API_PREVIEW_LIMIT} from './social-api.js?v=20261208-accounts';
import {today} from './engine.js?v=20261208-accounts';

export function setupSocialImport({getProfile, isDemo, commit, esc, toast}) {
  const $ = s => document.querySelector(s);
  const dialog = $('#social-dialog');
  let rows = [], page = 0, revision = 0, mode='file', cursor='', actorId='', controller=null, fetched=0, skipped=0;
  const PAGE_SIZE = 20;
  function error(message = '') { $('#social-error').textContent = message; $('#social-error').hidden = !message; }
  function invalidate() {
    revision++; controller?.abort();controller=null;rows = []; page = 0; cursor='';actorId='';fetched=0;skipped=0;error(); $('#social-review').hidden = true;
    $('#social-fetch').disabled=false;$('#social-fetch-more').hidden=true;$('#social-fetch-status').textContent='';
    $('#social-preview').disabled = false;
  }
  const account=()=>getProfile()?.accounts?.find(a=>a.id===$('#social-account').value);
  function updateMode(next=mode) {
    invalidate();mode=next;
    const a=account(), config=a && PLATFORMS[a.platform];
    if(mode==='api'&&!config?.api)mode='file';
    $('#social-platform').value=a?.platform || 'auto';$('#social-platform').disabled=!!a;
    $('#social-account-help').textContent=a?`${config.label} @${a.handle} · ${config.help}`:'可选择已添加的账号，让动态保留账号来源。';
    $('#social-mode-api').hidden=!config?.api;
    $('#social-file-inputs').hidden=mode!=='file';$('#social-simple-inputs').hidden=mode!=='paste';$('#social-api-panel').hidden=mode!=='api';$('#social-parse-controls').hidden=mode==='api';
    for(const m of ['file','paste','api']) {$('#social-mode-'+m).setAttribute('aria-pressed',String(mode===m));}
    $('#social-post-date').min=getProfile().birth;$('#social-post-date').max=today();
  }
  function open(accountId='',next='file') {
    if (isDemo()) {toast('请先退出示例，建立自己的生日档案，再导入社交动态。'); return;}
    if(!getProfile())return;
    $('#social-account').innerHTML='<option value="">不关联账号</option>'+(getProfile().accounts||[]).map(a=>`<option value="${esc(a.id)}">${esc(PLATFORMS[a.platform].label)} · @${esc(a.handle)}${a.label?' · '+esc(a.label):''}</option>`).join('');
    $('#social-account').value=accountId;
    for(const id of ['social-paste','social-file','social-post-date','social-post-text','social-post-place','social-post-url']) $('#'+id).value='';
    updateMode(next);dialog.showModal();
  }
  $('#social-import').onclick = () => open();
  $('#social-account').onchange=()=>updateMode();
  for(const m of ['file','paste','api'])$('#social-mode-'+m).onclick=()=>updateMode(m);
  for(const id of ['social-post-date','social-post-text','social-post-place','social-post-url'])$('#'+id).oninput=invalidate;
  dialog.addEventListener('close', invalidate);
  $('#social-file').onchange = () => {$('#social-paste').value = ''; invalidate();};
  $('#social-paste').oninput = () => {$('#social-file').value = ''; invalidate();};
  $('#social-platform').onchange = invalidate;
  function reviewed() {return reviewRows(rows, getProfile().memories, getProfile().birth);}
  function updateSummary(review) {
    const ready = review.filter(r => r.ready).length;
    const invalid = review.filter(r => r.error).length;
    const duplicates = review.filter(r => r.duplicate).length;
    const unselected = review.filter(r => !r.error && !r.duplicate && !r.selected).length;
    const free = 1000 - getProfile().memories.length;
    $('#social-summary').textContent = `${rows.length} 条动态 · 待导入 ${ready} · 待修正 ${invalid} · 重复 ${duplicates} · 未选择 ${unselected}。还可保存 ${free} 条。`;
    $('#social-save').textContent = `确认导入 ${ready} 条`;
    $('#social-save').disabled = !ready || ready > free;
    if (ready > free) error('选择的条目超过剩余容量，请取消选择部分条目后再导入。');
    else error();
  }
  function render() {
    const review = reviewed(); updateSummary(review);
    $('#social-review').hidden = false;
    $('#social-rows').innerHTML = review.slice(page*PAGE_SIZE, (page+1)*PAGE_SIZE).map(r => `
      <article class="import-row" data-row="${r.index}">
        <div class="import-row-head"><label class="import-check"><input type="checkbox" data-select="${r.index}" ${r.selected?'checked':''} aria-label="选择第 ${r.index+1} 条动态"><span>${esc(r.title || '没有文案的动态')}</span></label><span class="import-status ${r.error?'invalid':''}">${esc(r.error || (r.duplicate?'重复，将跳过':r.selected?'待导入':'未选择'))}</span></div>
        <p class="import-row-meta">${esc(r.date || '待补充日期')} · ${esc(r.origin.platform)} · ${esc(r.category)}${r.place?' · '+esc(r.place):''}</p>
        <details ${r.error?'open':''}><summary>查看正文与修改</summary><div class="import-edit">
          <label>日期<input type="date" data-field="date" min="${getProfile().birth}" max="${today()}" value="${esc(r.date)}"></label>
          <label>主题 · 可修改<select data-field="category">${CATEGORIES.map(c=>`<option ${c===r.category?'selected':''}>${c}</option>`).join('')}</select></label>
          <label class="wide">标题<input data-field="title" value="${esc(r.title)}" maxlength="80"></label>
          <label class="wide">正文<textarea data-field="note" rows="3" maxlength="2000">${esc(r.note)}</textarea></label>
          <label class="wide">地点<input data-field="place" value="${esc(r.place)}" maxlength="80"></label>
        </div><p class="form-note">原始时间：${esc(r.origin.timestamp || '未提供')} · ${r.origin.url?`<a href="${esc(r.origin.url)}" target="_blank" rel="noopener noreferrer">查看原帖</a>`:'未提供原帖链接'}</p></details>
      </article>`).join('');
    const pages = Math.max(1,Math.ceil(rows.length/PAGE_SIZE));
    $('#social-page').textContent = `${page+1} / ${pages} 页`;
    $('#social-prev').disabled = page===0; $('#social-next').disabled = page+1>=pages;
  }
  $('#social-preview').onclick = async () => {
    invalidate(); const version = revision;
    $('#social-preview').disabled = true;
    try {
      const file = mode==='file' && $('#social-file').files[0];
      if (file && (!/\.(json|csv|js)$/i.test(file.name) || file.size>MAX_BYTES)) throw Error('请选择小于 5 MB 的 JSON、CSV 或 X tweets.js 文件。ZIP 请先解压；截图暂不支持。');
      let text;
      if(mode==='paste') {
        const url=$('#social-post-url').value.trim();
        if(url&&!safeUrl(url))throw Error('原帖链接应为不含登录信息的 HTTPS 链接。');
        text=JSON.stringify([{date:$('#social-post-date').value,text:$('#social-post-text').value,place:$('#social-post-place').value,url,platform:account()?.platform || '粘贴动态'}]);
      } else text = file ? await file.text() : $('#social-paste').value;
      if (version !== revision || !dialog.open) return;
      rows = bindAccount(parseSocial(text, file?.name || '', $('#social-platform').value),account());
      render();
    } catch (e) { if (version === revision) error(e.message || '读取失败，请重试。'); }
    finally {if (version === revision) $('#social-preview').disabled=false;}
  };
  async function fetchPage(more=false) {
    if(controller)return;
    if(!more)invalidate();
    const a=account();if(!a)return;
    const version=revision, previousCursor=cursor;
    controller=new AbortController();$('#social-fetch').disabled=true;$('#social-fetch-more').disabled=true;
    $('#social-fetch-status').textContent='正在读取公开动态…';error();
    try {
      const result=await fetchBlueskyPage(a,{cursor:more?cursor:'',actorId,signal:controller.signal});
      if(version!==revision || !dialog.open)return;
      const ids=new Set(rows.map(r=>r.origin.externalId));
      rows.push(...result.rows.filter(r=>!ids.has(r.origin.externalId)));
      rows=rows.slice(0,API_PREVIEW_LIMIT).map((r,index)=>({...r,index}));
      actorId=result.actorId;cursor=result.cursor;fetched+=100;skipped+=result.skipped;
      const canMore=!!cursor && cursor!==previousCursor && fetched<API_PREVIEW_LIMIT;
      $('#social-fetch-more').hidden=!canMore;
      $('#social-fetch-status').textContent=`已读取 ${rows.length} 条原创帖 / 回复，跳过 ${skipped} 条转发或无效记录。${canMore?'可继续读取更早动态。':cursor?'本轮已达到读取上限；更早内容请使用文件导入。':'已读到公开动态末尾。'}${rows.length?'确认导入前不会保存动态。':'没有可导入的文字动态。'}`;
      if(rows.length)render();
    } catch(e) {if(version===revision) {error(e.message);$('#social-fetch-status').textContent=rows.length?'读取失败，之前的预览仍然保留，可重试或确认已有条目。':'读取失败，可重试或切换文件导入。';}}
    finally {if(version===revision){controller=null;$('#social-fetch').disabled=false;$('#social-fetch-more').disabled=false;}}
  }
  $('#social-fetch').onclick=()=>fetchPage();$('#social-fetch-more').onclick=()=>fetchPage(true);
  $('#social-rows').onchange = event => {
    const element = event.target, container = element.closest('[data-row]');
    if (!container) return;
    const row = rows[Number(container.dataset.row)];
    if (element.hasAttribute('data-select')) {row.selected = element.checked; render();}
    else if (element.dataset.field) {
      row[element.dataset.field] = element.value;
      // Keep the editor mounted so changing a field does not lose keyboard focus.
      const review = reviewed(); updateSummary(review);
      for (const card of $('#social-rows').querySelectorAll('[data-row]')) {
        const r = review[Number(card.dataset.row)], badge = card.querySelector('.import-status');
        badge.textContent = r.error || (r.duplicate?'重复，将跳过':r.selected?'待导入':'未选择');
        badge.classList.toggle('invalid', !!r.error);
      }
      container.querySelector('.import-check span').textContent = row.title || '没有文案的动态';
      container.querySelector('.import-row-meta').textContent = `${row.date || '待补充日期'} · ${row.origin.platform} · ${row.category}${row.place?' · '+row.place:''}`;
    }
  };
  $('#social-select-all').onclick = () => {rows.forEach(r=>r.selected=true); render();};
  $('#social-select-none').onclick = () => {rows.forEach(r=>r.selected=false); render();};
  $('#social-prev').onclick = () => {page--; render();};
  $('#social-next').onclick = () => {page++; render();};
  $('#social-save').onclick = () => {
    const memories = createImportedMemories(reviewed());
    if (!memories.length) {render(); return;}
    const outcome = commit(memories,mode==='api'?{accountId:account()?.id,actorId}:null);
    if (!outcome.ok) {error(outcome.message); return;}
    dialog.close(); toast(`已导入 ${memories.length} 条动态，历史关联已更新。`);
  };
  return {open};
}
