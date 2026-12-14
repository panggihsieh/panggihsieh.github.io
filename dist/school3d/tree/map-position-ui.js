import {clampMapPosition,dragMapPosition,validateMapPosition} from './map-core.js?v=20261214-drag-2';
import {connect,saveMapPosition} from './observation-cloud.js?v=20261214-1';
import {cloudError} from './observation-core.js?v=20261214-1';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function mountPositionEditor(root,{svg,marker,treeId,placement,onSave},api={connect,saveMapPosition}){
 let disposed=false,editing=false,dragging=false,busy=false,canEdit=false;
 let handle=null,dragLabel=null,dragPointer=null,grabOffset=null,dragStart=null,ignoreClick=false;
 let original=marker?{mapX:Number(marker.getAttribute('cx')),mapY:Number(marker.getAttribute('cy'))}:null,current=original?{...original}:null;
 const $=s=>root.querySelector(s);
 root.innerHTML=`<section class="map-position-panel"><h3>校園位置說明</h3><button id="map-location-description" class="location-description">${esc(placement?.locationDescription||'尚未由老師補充位置描述。點此在圖上查看標記。')}</button><p class="hint" id="map-position-provenance">${placement?'使用老師確認的俯視圖位置。':'目前依清冊座標近似投影。'}手動移動只調整底圖標記，不改寫原始 GPS。</p><div id="map-editor-tools" hidden><label>位置描述<textarea id="map-position-description" rows="3" maxlength="800" disabled placeholder="例如：操場旁步道邊，靠近教學大樓入口。">${esc(placement?.locationDescription)}</textarea></label><div class="tools"><button id="map-position-unlock">Unlock 解鎖調整</button><button id="map-position-lock" class="primary" disabled>確認位置並 Lock</button><button id="map-position-cancel" disabled>取消調整</button></div><p class="hint">解鎖後用滑鼠按住橘色樹木標記拖曳，放開預覽；可用方向鍵微調。確認並 Lock 後才保存到 Firebase。</p></div><button id="map-position-login" hidden>老師登入後調整位置 →</button><p id="map-position-status" role="status" aria-live="polite">目前為 Lock 鎖定狀態。</p></section>`;
 function status(text){if(!disposed)$('#map-position-status').textContent=text;}
 function updateHandle(){
  if(!editing||!marker){handle?.remove();dragLabel?.remove();handle=null;dragLabel=null;return;}
  if(!handle){handle=document.createElementNS('http://www.w3.org/2000/svg','circle');handle.classList.add('map-drag-handle');handle.setAttribute('aria-hidden','true');svg.append(handle);dragLabel=document.createElementNS('http://www.w3.org/2000/svg','text');dragLabel.classList.add('map-drag-label');dragLabel.textContent='按住拖曳';dragLabel.setAttribute('aria-hidden','true');svg.append(dragLabel);}
  const matrix=svg.getScreenCTM(),scale=matrix?Math.hypot(matrix.a,matrix.b):1;
  handle.setAttribute('cx',current.mapX);handle.setAttribute('cy',current.mapY);handle.setAttribute('r',22/Math.max(scale,.1));dragLabel.setAttribute('x',current.mapX+28/Math.max(scale,.1));dragLabel.setAttribute('y',current.mapY-12/Math.max(scale,.1));
 }
 function move(point){if(!marker)return;current=clampMapPosition(point.mapX,point.mapY);marker.setAttribute('cx',current.mapX);marker.setAttribute('cy',current.mapY);updateHandle();status(`${dragging?'拖曳中':'尚未確認'}：圖上位置 ${current.mapX.toFixed(1)}, ${current.mapY.toFixed(1)}。`);}
 function stopDrag(){const id=dragPointer;dragging=false;dragPointer=null;svg.classList.remove('position-dragging');if(id!==null&&svg.hasPointerCapture(id))svg.releasePointerCapture(id);}
 function setEditing(value){if(!value)stopDrag();editing=value;svg.classList.toggle('position-editing',value);if(marker)marker.classList.toggle('position-unlocked',value);updateHandle();$('#map-position-description').disabled=!value;$('#map-position-unlock').disabled=value||busy;$('#map-position-lock').disabled=!value||busy;$('#map-position-cancel').disabled=!value||busy;}
 function point(event){const matrix=svg.getScreenCTM();if(!matrix)return null;const p=new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse());return {mapX:p.x,mapY:p.y};}
 function pointerDown(event){
  if(!editing||busy||!marker||dragging||event.button!==0||event.isPrimary===false||![marker,handle].includes(event.target))return;
  const p=point(event);if(!p)return;event.preventDefault();event.stopImmediatePropagation();grabOffset={mapX:p.mapX-current.mapX,mapY:p.mapY-current.mapY};dragStart={...current};dragging=true;dragPointer=event.pointerId;svg.setPointerCapture(event.pointerId);svg.classList.add('position-dragging');status('拖曳中，放開滑鼠可預覽位置；按確認並 Lock 才保存。');
 }
 function pointerMove(event){if(!editing||busy||!dragging||event.pointerId!==dragPointer)return;const p=point(event);if(p)move(dragMapPosition(p,grabOffset));}
 function pointerUp(event){if(!dragging||event.pointerId!==dragPointer)return;const cancel=event.type==='pointercancel',p=point(event);if(cancel)move(dragStart);else if(p)move(dragMapPosition(p,grabOffset));stopDrag();ignoreClick=!cancel;status(cancel?'已取消這次拖曳，仍為 Unlock 狀態。':'已放開滑鼠，位置尚未保存。確認位置描述後按「確認位置並 Lock」。');}
 function lostCapture(){if(dragging){stopDrag();move(dragStart);status('拖曳中斷，已回到這次拖曳前的位置。');}}
 function clicked(event){if(editing){event.preventDefault();event.stopImmediatePropagation();if(ignoreClick){ignoreClick=false;return;}if(event.target!==marker&&event.target!==handle)status('請按住橘色樹木標記拖曳；點擊空白處不會改變位置。');}}
 function keyboard(event){if(!editing||busy||!marker||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key))return;event.preventDefault();event.stopImmediatePropagation();const step=event.shiftKey?5:1;move({mapX:current.mapX+(event.key==='ArrowLeft'?-step:event.key==='ArrowRight'?step:0),mapY:current.mapY+(event.key==='ArrowUp'?-step:event.key==='ArrowDown'?step:0)});}
 svg.addEventListener('pointerdown',pointerDown,true);svg.addEventListener('pointermove',pointerMove);svg.addEventListener('pointerup',pointerUp);svg.addEventListener('pointercancel',pointerUp);svg.addEventListener('lostpointercapture',lostCapture);svg.addEventListener('click',clicked,true);svg.addEventListener('keydown',keyboard,true);window.addEventListener('resize',updateHandle);
 $('#map-location-description').onclick=()=>{if(marker){marker.scrollIntoView({behavior:'smooth',block:'center',inline:'center'});marker.focus();status(editing?'已在圖上選取調整中的樹木。':'已在圖上選取這棵樹；位置維持 Lock 鎖定。');}};
 $('#map-position-unlock').onclick=()=>{if(!canEdit||!marker)return;setEditing(true);marker.scrollIntoView({behavior:'smooth',block:'center',inline:'center'});marker.focus();status('Unlock 已解鎖。請按住橘色樹木標記拖曳，放開後填寫描述，再按確認並 Lock。');};
 $('#map-position-cancel').onclick=()=>{if(original)move(original);$('#map-position-description').value=placement?.locationDescription||'';setEditing(false);status('已取消調整，維持原位置並 Lock。');};
 $('#map-position-lock').onclick=async()=>{
  if(!canEdit||!editing||!current||busy)return;
  try{stopDrag();const data=validateMapPosition({...current,locationDescription:$('#map-position-description').value});busy=true;setEditing(true);$('#map-position-description').disabled=true;status('正在確認並保存位置…');const saved=await api.saveMapPosition(treeId,data);if(disposed)return;original={mapX:saved.mapX,mapY:saved.mapY};placement=saved;onSave(saved);$('#map-position-provenance').textContent='使用老師確認的俯視圖位置。手動移動只調整底圖標記，不改寫原始 GPS。';$('#map-location-description').textContent=saved.locationDescription;busy=false;setEditing(false);status('位置與描述已保存到 Firebase，現在為 Lock 鎖定。');}catch(error){if(!disposed){busy=false;setEditing(true);status(cloudError(error));}}
 };
 $('#map-position-login').onclick=()=>{location.hash='classroom';};
 api.connect().then(user=>{if(disposed)return;canEdit=!!user?.isTeacher;$('#map-editor-tools').hidden=!canEdit;$('#map-position-login').hidden=canEdit;$('#map-position-unlock').disabled=!marker;if(canEdit&&!marker)status('這筆清冊尚無可用標記，請先確認校樹資料。');}).catch(()=>{if(!disposed)$('#map-position-login').hidden=false;});
 return ()=>{disposed=true;stopDrag();if(editing&&original&&marker){marker.setAttribute('cx',original.mapX);marker.setAttribute('cy',original.mapY);}editing=false;updateHandle();svg.classList.remove('position-editing');if(marker)marker.classList.remove('position-unlocked');svg.removeEventListener('pointerdown',pointerDown,true);svg.removeEventListener('pointermove',pointerMove);svg.removeEventListener('pointerup',pointerUp);svg.removeEventListener('pointercancel',pointerUp);svg.removeEventListener('lostpointercapture',lostCapture);svg.removeEventListener('click',clicked,true);svg.removeEventListener('keydown',keyboard,true);window.removeEventListener('resize',updateHandle);};
}
