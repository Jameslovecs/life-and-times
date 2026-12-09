import {validHometown, fragmentDrafts, mergeFragments, hometownContext, publicQueries, wikiSearchURL, lookupPublicContext, contextMarkdown, currentYear} from './hometown-model.js?v=20261208-accounts';

export function setupHometown({getProfile,isDemo,commitProfile,confirmAction,esc,toast}) {
  const $=s=>document.querySelector(s);
  let pending=null,resources=[],lookupToken=0,selectedYear='',showAll=false,editingId=null,contextIdentity='',fileToken=0;
  const dialog=$('#home-dialog');
  function error(s=''){$('#home-error').textContent=s;$('#home-error').hidden=!s;}
  function open(field=''){
    if(isDemo()){toast('请先退出示例，再建立自己的故乡档案。');return;}
    const p=getProfile(),h=p?.hometown;
    pending=null;editingId=null;fileToken++;$('#home-preview').hidden=true;error();$('#home-form').reset();$('#home-story').dataset.source='我的讲述';
    $('#home-birth-wrap').hidden=!!p;$('#home-birth').required=!p;
    $('#home-birth').max=new Date().toLocaleDateString('en-CA');
    for(const key of ['place','from','to','people','details'])$('#home-'+key).value=h?.[key]??'';
    $('#home-from').max=currentYear();$('#home-to').max=currentYear();
    $('#home-dialog-title').textContent=h?'再拾起一段旧时光':'从哪里，开始回家？';
    dialog.showModal();if(field)$('#home-'+field)?.focus();
  }
  $('#home-start').onclick=()=>open();$('#home-nav').onclick=()=>{if(getProfile()?.hometown)$('#hometown').scrollIntoView({behavior:'smooth'});else open();};
  $('#home-edit').onclick=()=>open();$('#home-more').onclick=()=>open('story');
  $('#home-import').onclick=()=>$('#social-import').click();
  $('#home-timeline').onclick=()=>$('#workspace').scrollIntoView({behavior:'smooth'});
  $('#home-form').addEventListener('input',()=>{pending=null;$('#home-preview').hidden=true;error();});
  dialog.addEventListener('close',()=>{fileToken++;pending=null;$('#home-text-file').value='';});
  $('#home-text-file').onchange=async e=>{
    const file=e.target.files[0];e.target.value='';if(!file)return;const token=++fileToken;
    try{
      if(file.size>100000||! /\.(txt|md)$/i.test(file.name))throw Error('请选择小于 100 KB 的 TXT 或 Markdown 文本。');
      const text=await file.text();if(!dialog.open||token!==fileToken)return;
      if(text.length>20000)throw Error('文本超过 20,000 字，请分批添加。');
      $('#home-story').value=text;$('#home-story').dataset.source='文本文件';pending=null;$('#home-preview').hidden=true;error();
      toast('文字已放入输入框；整理并确认后才会保存。');
    }catch(e){error(e.message);}
  };
  $('#home-form').onsubmit=e=>{
    e.preventDefault();error();
    try{
      const p=getProfile(),old=p?.hometown;
      const drafts=fragmentDrafts($('#home-story').value,$('#home-story').dataset.source||'我的讲述');
      const home={place:$('#home-place').value.trim(),from:Number($('#home-from').value),to:Number($('#home-to').value),people:$('#home-people').value.trim(),details:$('#home-details').value.trim(),fragments:mergeFragments((old?.fragments||[]).filter(f=>f.id!==editingId),drafts),readings:old?.readings||[]};
      if(!validHometown(home))throw Error('请检查地点与年代；起止年份应在 1900 年至今年之间，且结束不早于开始。');
      pending={...(p||{name:'我',birth:$('#home-birth').value,memories:[]}),hometown:home};
      const added=home.fragments.length-(old?.fragments.length||0);
      $('#home-preview').hidden=false;
      $('#home-preview-content').innerHTML=`<h3>${esc(home.place)} · ${home.from}—${home.to}</h3><p>${editingId?'更新这段回忆':`新增 ${added} 段回忆`}，保留已有的 ${p?.memories.length||0} 条人生记录。明确写出单一年份的段落会按年整理，其余标为「年份待补充」。</p>${drafts.slice(0,5).map(f=>`<blockquote><small>${f.year||'年份待补充'}</small><p>${esc(f.text.slice(0,250))}${f.text.length>250?'…':''}</p></blockquote>`).join('')}<p class="form-note">此步仅整理你提供的文字，不会补写未知经历。重复段落自动跳过。</p>`;
      $('#home-preview').scrollIntoView({block:'nearest',behavior:'smooth'});
    }catch(e){error(e.message);}
  };
  $('#home-confirm').onclick=()=>{
    if(!pending)return;const result=commitProfile(pending);
    if(!result.ok){error(result.message);return;}
    resources=[];lookupToken++;selectedYear='';showAll=false;dialog.close();render();$('#hometown').scrollIntoView({behavior:'smooth'});toast('你的故乡档案已保存。');
  };
  $('#home-year').onchange=e=>{selectedYear=e.target.value;render();};
  $('#home-expand').onclick=()=>{showAll=!showAll;render();};
  $('#home-prompts').onclick=e=>{const button=e.target.closest('[data-home-field]');if(button)open(button.dataset.homeField);};
  $('#home-export').onclick=()=>{
    const content=contextMarkdown(getProfile()),url=URL.createObjectURL(new Blob([content],{type:'text/markdown;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download='cisheng-hometown.md';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  $('#home-search').onclick=async()=>{
    const h=getProfile()?.hometown;if(!h)return;
    const token=++lookupToken;$('#home-search').disabled=true;$('#home-search-status').textContent='正在寻找公开资料，通常需要几秒钟…';
    try{
      const result=await lookupPublicContext(h);
      if(token!==lookupToken||getProfile()?.hometown!==h)return;
      resources=result.readings;
      $('#home-search-status').textContent=resources.length?`找到 ${resources.length} 条资料线索${result.failed?'，部分检索暂不可用':''}。摘要可能描述其他年代，请打开来源核对。`: '暂未取得资料。可以重试，或使用下方检索链接；本地回忆和历史仍可使用。';
      renderResources();
    }catch{if(token===lookupToken)$('#home-search-status').textContent='暂时无法连接资料服务，请使用下方检索链接。';}
    finally{if(token===lookupToken)$('#home-search').disabled=false;}
  };
  $('#home-readings').onclick=e=>{
    const button=e.target.closest('button');if(!button)return;
    const p=getProfile(),h=p.hometown;let readings;
    if(button.dataset.saveReading!==undefined){const r=resources[Number(button.dataset.saveReading)];if(!r)return;readings=h.readings.some(x=>x.url===r.url)?h.readings:[...h.readings,r];}
    else if(button.dataset.removeReading!==undefined)readings=h.readings.filter((_,i)=>i!==Number(button.dataset.removeReading));else return;
    const result=commitProfile({...p,hometown:{...h,readings}});if(!result.ok){toast(result.message);return;}render();
  };
  $('#home-fragments').onclick=e=>{
    const b=e.target.closest('button');if(!b)return;
    const p=getProfile(),h=p.hometown,id=b.dataset.editFragment||b.dataset.removeFragment;
    const f=h.fragments.find(x=>x.id===id);if(!f)return;
    if(b.dataset.removeFragment){
      confirmAction('移除这段故乡回忆？','移除后无法撤销，可先导出故乡手记或完整 JSON 备份。',()=>{
        const latest=getProfile();if(!latest?.hometown)return;
        const result=commitProfile({...latest,hometown:{...latest.hometown,fragments:latest.hometown.fragments.filter(x=>x.id!==id)}});
        if(!result.ok)toast(result.message);
      });return;
    }
    open('story');editingId=id;$('#home-story').value=f.text;$('#home-story').dataset.source=f.source;
  };
  function renderResources(){
    const h=getProfile()?.hometown;if(!h)return;
    $('#home-readings').innerHTML=[...h.readings.map((r,i)=>`<article class="reading"><small>已收藏 · 待核对</small><h4><a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${esc(r.title)}</a></h4><p>${esc(r.excerpt)}</p><button class="text-button" data-remove-reading="${i}">移出收藏</button></article>`),...resources.filter(r=>!h.readings.some(s=>s.url===r.url)).map(r=>`<article class="reading"><small>维基百科 · 检索线索</small><h4><a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${esc(r.title)}</a></h4><p>${esc(r.excerpt)}</p><button class="text-button" data-save-reading="${resources.indexOf(r)}">收藏这条资料</button></article>`)].join('');
  }
  function render(){
    const p=getProfile(),h=p?.hometown;
    $('#hometown').hidden=!h;
    if(!h){contextIdentity='';resources=[];lookupToken++;$('#home-search').disabled=false;return;}
    const identity=JSON.stringify([h.place,h.from,h.to]);if(identity!==contextIdentity){contextIdentity=identity;resources=[];lookupToken++;$('#home-search').disabled=false;$('#home-search-status').textContent='';selectedYear='';}
    const c=hometownContext(p);
    $('#home-title').textContent=h.place+'，我们回来了。';$('#home-period').textContent=`${h.from}—${h.to} · 我的故乡档案`;
    $('#home-summary').textContent=`${h.fragments.length} 段讲述 · ${c.memories.length} 条同期记录（其中 ${c.imported} 条来自导入） · ${c.events.length} 个时代节点`;
    $('#home-people').setAttribute('aria-label','那时身边的人');
    $('#home-persons-display').textContent=h.people||'还没有记下。谁会第一个出现在你的回忆里？';
    $('#home-details-display').textContent=h.details||'一首歌、一种气味、一条回家的路，都可以成为入口。';
    $('#home-year').innerHTML='<option value="">那几年 · 全部</option>'+Array.from({length:h.to-h.from+1},(_,i)=>`<option value="${h.from+i}">${h.from+i} 年</option>`).join('');$('#home-year').value=selectedYear;
    const fragments=c.fragments.filter(f=>!selectedYear||f.year===Number(selectedYear));
    const memories=c.memories.filter(m=>!selectedYear||m.date.startsWith(selectedYear));
    const entries=[...fragments.map(f=>({year:f.year,title:f.year?`${f.year} 年的片段`:'年份待补充',text:f.text,source:f.source,id:f.id})),...memories.map(m=>({year:+m.date.slice(0,4),title:m.title,text:m.note||m.title,source:m.origin?'导入记录 · '+m.origin.platform:'已有的人生记录',place:m.place}))].sort((a,b)=>(a.year??9999)-(b.year??9999));
    $('#home-fragments').innerHTML=entries.slice(0,showAll?entries.length:8).map(f=>`<article class="home-memory"><small>${esc(f.source)}${f.place?' · '+esc(f.place):''}</small><h4>${esc(f.title)}</h4><p>${esc(f.text)}</p>${f.id?`<button class="text-button" data-edit-fragment="${esc(f.id)}">修改这段</button><button class="text-button" data-remove-fragment="${esc(f.id)}">移除</button>`:''}</article>`).join('')||'<p class="empty-note">这一年还没有记录。写下一幕，让它成为回家的路标。</p>';
    $('#home-expand').hidden=entries.length<=8;$('#home-expand').textContent=showAll?'收起部分回忆':`展开全部 ${entries.length} 条`;
    $('#home-undated').textContent=selectedYear?'只显示明确属于这一年的记录；未定年片段可切回「全部」查看。':`仅按你明确写出的年份定位，未定年的回忆单独保留。${c.outside?`另有 ${c.outside} 段在所选年代之外，可调整年代查看。`:''} 同期人生记录可能来自其他地点。`;
    const events=c.events.filter(e=>!selectedYear||e.date.startsWith(selectedYear));
    $('#home-history').innerHTML=events.map(e=>`<article class="era-event"><small>${e.date} · ${esc(e.reason)}</small><h4>${esc(e.title)}</h4><p>${esc(e.text)}</p><a href="${e.url}" target="_blank" rel="noopener noreferrer">来源：${esc(e.source)}</a></article>`).join('')||'<p class="empty-note">精选历史库在这段时间暂无条目。可以继续查找公开资料，空白不代表那时没有历史。</p>';
    $('#home-prompts').innerHTML=c.prompts.slice(0,3).map(q=>`<button class="memory-prompt" data-home-field="${q.field}"><strong>${q.title}</strong><span>${q.hint}</span></button>`).join('');
    $('#home-search-links').innerHTML=publicQueries(h).map(q=>`<a href="${wikiSearchURL(q.text)}" target="_blank" rel="noopener noreferrer">${esc(q.label)}：${esc(q.text)}</a>`).join('');
    renderResources();
  }
  return {render,open};
}
