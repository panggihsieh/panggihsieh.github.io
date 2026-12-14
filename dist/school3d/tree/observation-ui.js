import {EMPTY_NOTES,NOTE_LIMITS,guideFor,makeObservation,restoreDraft,cloudError} from './observation-core.js?v=20261214-1';
import * as cloud from './observation-cloud.js?v=20261214-1';
import {mountAccess} from './classroom-ui.js?v=20261214-1';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const today=()=>new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Taipei'});
const download=(name,content)=>{const a=document.createElement('a'),url=URL.createObjectURL(new Blob([content],{type:'application/json;charset=utf-8'}));a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};

export function mountObservation(root,{plants,selectedId,toast,onMeasure}){
 const plant=plants.find(p=>p.id===selectedId),$=s=>root.querySelector(s);
 let disposed=false,session=null,guide=null,blocked=false,busy=false,records=[];
 const empty=()=>({version:1,treeId:plant.id,id:crypto.randomUUID(),date:today(),notes:{...EMPTY_NOTES},submittedFingerprint:''});
 let draft=plant?empty():null;
 if(!plant){root.innerHTML='<section class="panel"><h1>先選一棵校樹</h1><p>到地圖點選樹木，再按「調查這棵樹」。</p><a class="button primary" href="#map">前往校樹地圖 →</a></section>';return ()=>{disposed=true;};}
 const key=()=>`danan-student-observation-v1:${session.uid}:${session.lesson.code}:${plant.id}`;
 const fingerprint=()=>JSON.stringify([draft.date,draft.notes]);
 const active=()=>session&&!session.isTeacher&&cloud.lessonOpen(session);
 function status(text){if(!disposed)$('#observation-status').textContent=text;}
 function persist(message=true){if(!session?.lesson||blocked)return;try{localStorage.setItem(key(),JSON.stringify(draft));if(message)status('已暫存本機草稿，尚未送出至 Firebase。');}catch{status('裝置無法暫存，請先下載草稿備份。');}}
 function controls(){
  if(disposed)return;const allowed=active();$('#observation-inputs').disabled=!allowed||busy;
  $('#observation-save').disabled=!allowed||!guide||busy||draft.submittedFingerprint===fingerprint();
  $('#observation-load').disabled=!session?.lesson||busy;
  $('#student-signature').textContent=session?.maskedName?`觀察者：${session.maskedName}`:'';
  $('#observation-deadline').textContent=session?.lesson?(allowed?'課堂開放中。學生每次送出皆新增一筆；已送出的內容只能由管理老師修改。':'課堂已結束，無法再加入或送出；本機草稿仍可下載。'):'';
 }
 function fill(){for(const k of Object.keys(NOTE_LIMITS))$('#note-'+k).value=draft.notes[k];$('#observation-date').value=draft.date;}
 root.innerHTML=`<div class="section-head"><div><p class="eyebrow">TREE FRIEND / MY OBSERVATION</p><h1>和這棵樹做朋友</h1><p class="muted">先參考 AI 提示，再用生活經驗寫下自己的觀察。</p></div><a class="button" href="#map">← 回校樹地圖</a></div><div class="observation-tree"><span class="badge">地圖選取的校樹</span><h2>${esc(plant.label)}｜${esc(plant.species)}</h2><p>請在現場核對編號與外形；底圖與清冊點位尚未精準現勘對位。</p></div><div id="observation-access"></div><p id="observation-teacher-note" hidden>管理老師請到「課堂管理」查看與修改學生紀錄。</p><form id="student-observation" hidden><fieldset id="observation-inputs"><div class="observation-meta"><label>觀察日期<input type="date" id="observation-date" required></label><label>組別或座號（選填）<input id="note-observerLabel" maxlength="60" placeholder="例如：第 3 組"></label></div><section class="panel observation-step"><h2><span>1</span> 我在哪裡找到這棵樹？</h2><p class="hint">位置由你填寫。用旁邊的建築、步道或其他地標說明，讓同學也找得到。</p><label for="note-locationNotes">我的位置說明（必填）</label><textarea id="note-locationNotes" rows="3" maxlength="800" required placeholder="例如：操場旁的步道邊，面向教學大樓時在我的左手邊。請填自己看到的位置。"></textarea></section><div class="observation-columns"><section class="panel observation-step"><h2><span>2</span> 核對編號與外形</h2><div class="ai-guide"><span class="badge">AI 預寫・外形描述</span><p id="appearance-guide">正在準備外形提示…</p></div><label for="note-appearanceNotes">我的外形觀察與補充</label><textarea id="note-appearanceNotes" rows="5" maxlength="1500" placeholder="我看到葉子像……；樹皮有……紋路；和 AI 提示不同的是……"></textarea></section><section class="panel observation-step"><h2><span>3</span> 找出辨識重點</h2><div class="ai-guide"><span class="badge">AI 預寫・辨識重點</span><p id="identification-guide">正在準備辨識提示…</p></div><label for="note-identificationNotes">我的辨識線索與補充</label><textarea id="note-identificationNotes" rows="5" maxlength="1500" placeholder="我核對的編號是……；我用葉形和……確認；我還不確定……"></textarea></section></div><p class="hint" id="guide-source"></p><section class="panel"><label for="note-question">我還想問的問題（選填）</label><textarea id="note-question" rows="2" maxlength="1000" placeholder="例如：為什麼新葉和老葉顏色不一樣？"></textarea><p class="hint">問題會與觀察一起保存，供老師與同學討論。這裡提供預寫提示，沒有即時 AI 對話或照片辨識。</p></section></fieldset><section class="panel observation-storage"><h2>送出我的觀察</h2><p id="student-signature" class="student-signature"></p><p id="observation-deadline"></p><div class="tools"><button type="submit" id="observation-save" class="primary" disabled>新增一筆觀察至 Firebase</button><button type="button" id="observation-download">下載本機草稿 JSON</button><button type="button" id="observation-original" hidden>下載無法讀取的原始備份</button><button type="button" id="observation-load" disabled>讀取我已送出的觀察</button></div><p id="observation-status" role="status" aria-live="polite">AI 提示與學生補充分開保存。填寫內容先暫存於這個瀏覽器。</p><p class="hint">學生只可新增自己的紀錄，無法覆蓋或刪除。完整姓名另存於老師可管理的課堂名冊，不放入觀察公開文字。</p></section></form><section id="observation-records" aria-live="polite"></section><div class="row"><button id="observation-measure">繼續量樹高與碳匯 →</button><p class="hint">觀察筆記與碳儲量分開保存。</p></div>`;
 fill();controls();
 const disposeAccess=mountAccess($('#observation-access'),{onSession:user=>{
  session=user;records=[];$('#observation-records').innerHTML='';$('#student-observation').hidden=!user?.lesson;$('#observation-teacher-note').hidden=!user?.isTeacher;draft=empty();blocked=false;
  if(user?.lesson){try{const raw=localStorage.getItem(key());if(raw)draft=restoreDraft(raw,plant.id);}catch{blocked=true;toast('原有草稿無法讀取，未覆寫；可下載原始備份。');}}
  fill();$('#observation-original').hidden=!blocked;controls();
 }});
 for(const k of Object.keys(NOTE_LIMITS))$('#note-'+k).oninput=e=>{draft.notes[k]=e.target.value;persist();controls();};
 $('#observation-date').oninput=e=>{draft.date=e.target.value;persist();controls();};
 $('#student-observation').onsubmit=async e=>{
  e.preventDefault();if(busy||!active())return;busy=true;controls();
  try{if(!guide)throw Error('辨識提示仍在準備，請稍候。');const row=makeObservation(plant,draft.notes,guide,{id:draft.id,date:draft.date}),sent=fingerprint();status('正在新增到 Firebase…');await cloud.saveObservation(row);if(disposed)return;draft.submittedFingerprint=sent;persist(false);status(`已新增一筆觀察至 Firebase。觀察者：${session.maskedName}。已送出內容由老師管理，補充時會再新增一筆。`);}catch(error){status(cloudError(error));}finally{busy=false;controls();}
 };
 $('#observation-download').onclick=()=>download(`${plant.label}-學生觀察草稿.json`,JSON.stringify({...draft,maskedName:session?.maskedName,lessonCode:session?.lesson?.code,aiDraft:guide},null,2));
 $('#observation-original').onclick=()=>{try{download('學生觀察原始備份.json',localStorage.getItem(key())||'');}catch{status('無法讀取原始備份。');}};
 $('#observation-load').onclick=async()=>{const owner=session?.uid;try{status('正在讀取 Firebase 紀錄…');const rows=await cloud.listObservations();if(disposed||owner!==session?.uid)return;records=rows;$('#observation-records').innerHTML='<h2>我已送出的觀察</h2><p class="hint">這裡可查看已送出的觀察，修改請找管理老師。</p>'+rows.map(r=>`<details class="observation-record"><summary>${esc(r.treeLabel)} · ${esc(r.species)} · ${esc(r.observedDate)} · ${esc(r.maskedName)}${r.teacherEditedAt?' · 老師已修改':''}</summary><dl>${[['locationNotes','位置說明'],['appearanceNotes','外形觀察'],['identificationNotes','辨識重點'],['question','問題']].map(([k,label])=>`<dt>${label}</dt><dd>${esc(r[k])||'未填寫'}</dd>`).join('')}</dl><p class="student-signature">觀察者：${esc(r.maskedName)}</p></details>`).join('');status(`已讀取 ${records.length} 筆。`);}catch(error){status(cloudError(error));}};
 $('#observation-measure').onclick=()=>onMeasure(plant);
 (async()=>{
  let facts={};try{const response=await fetch('./observation-traits.json');if(response.ok)facts=(await response.json()).species[plant.species]||{};}catch{}
  if(disposed)return;guide=guideFor(plant,facts);$('#appearance-guide').textContent=guide.appearance;$('#identification-guide').textContent=guide.identification;
  const link=guide.sourceUrl.startsWith('https://edutreemap.moe.edu.tw/')?` <a href="${esc(guide.sourceUrl)}" target="_blank" rel="noopener">查看清冊來源 ↗</a>`:'';
  $('#guide-source').innerHTML=`AI 預寫提示依清冊特徵改寫${guide.sourceDate?'（擷取 '+esc(guide.sourceDate)+'）':''}；花果是否出現、現場樹形與樹種仍需觀察確認。${link}`;controls();
 })();
 const timer=setInterval(controls,1000);
 return ()=>{disposed=true;clearInterval(timer);disposeAccess();records=[];};
}
