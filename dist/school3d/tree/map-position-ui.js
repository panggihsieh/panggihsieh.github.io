import {clampMapPosition,validateMapPosition} from './map-core.js?v=20261214-1';
import {connect,saveMapPosition} from './observation-cloud.js?v=20261214-1';
import {cloudError} from './observation-core.js?v=20261214-1';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function mountPositionEditor(root,{svg,marker,treeId,placement,onSave}){
 let disposed=false,editing=false,dragging=false,busy=false,canEdit=false;
 let original=marker?{mapX:Number(marker.getAttribute('cx')),mapY:Number(marker.getAttribute('cy'))}:null,current=original?{...original}:null;
 const $=s=>root.querySelector(s);
 root.innerHTML=`<section class="map-position-panel"><h3>校園位置說明</h3><button id="map-location-description" class="location-description">${esc(placement?.locationDescription||'尚未由老師補充位置描述。點此在圖上查看標記。')}</button><p class="hint">${placement?'使用老師確認的俯視圖位置。':'目前依清冊座標近似投影。'}手動移動只調整底圖標記，不改寫原始 GPS。</p><div id="map-editor-tools" hidden><label>位置描述<textarea id="map-position-description" rows="3" maxlength="800" disabled placeholder="例如：操場旁步道邊，靠近教學大樓入口。">${esc(placement?.locationDescription)}</textarea></label><div class="tools"><button id="map-position-unlock">Unlock 解鎖調整</button><button id="map-position-lock" class="primary" disabled>確認位置並 Lock</button><button id="map-position-cancel" disabled>取消調整</button></div><p class="hint">解鎖後拖曳這棵樹、點選地圖，或用方向鍵微調；確認並 Lock 後才保存到 Firebase。</p></div><button id="map-position-login" hidden>老師登入後調整位置 →</button><p id="map-position-status" role="status" aria-live="polite">目前為 Lock 鎖定狀態。</p></section>`;
 function status(text){if(!disposed)$('#map-position-status').textContent=text;}
 function move(point){if(!marker)return;current=clampMapPosition(point.mapX,point.mapY);marker.setAttribute('cx',current.mapX);marker.setAttribute('cy',current.mapY);status(`尚未確認：圖上位置 ${current.mapX.toFixed(1)}, ${current.mapY.toFixed(1)}。`);}
 function setEditing(value){editing=value;svg.classList.toggle('position-editing',value);if(marker)marker.classList.toggle('position-unlocked',value);$('#map-position-description').disabled=!value;$('#map-position-unlock').disabled=value||busy;$('#map-position-lock').disabled=!value||busy;$('#map-position-cancel').disabled=!value||busy;}
 function point(event){const matrix=svg.getScreenCTM();if(!matrix)return null;const p=new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse());return {mapX:p.x,mapY:p.y};}
 function pointerDown(event){if(!editing||busy||!marker)return;if(event.button!==0)return;event.preventDefault();event.stopImmediatePropagation();dragging=true;svg.setPointerCapture(event.pointerId);const p=point(event);if(p)move(p);}
 function pointerMove(event){if(!editing||busy||!dragging)return;const p=point(event);if(p)move(p);}
 function pointerUp(event){if(!dragging)return;dragging=false;if(svg.hasPointerCapture(event.pointerId))svg.releasePointerCapture(event.pointerId);}
 function clicked(event){if(editing){event.preventDefault();event.stopImmediatePropagation();}}
 function keyboard(event){if(!editing||busy||!marker||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key))return;event.preventDefault();event.stopImmediatePropagation();const step=event.shiftKey?5:1;move({mapX:current.mapX+(event.key==='ArrowLeft'?-step:event.key==='ArrowRight'?step:0),mapY:current.mapY+(event.key==='ArrowUp'?-step:event.key==='ArrowDown'?step:0)});}
 svg.addEventListener('pointerdown',pointerDown,true);svg.addEventListener('pointermove',pointerMove);svg.addEventListener('pointerup',pointerUp);svg.addEventListener('pointercancel',pointerUp);svg.addEventListener('click',clicked,true);svg.addEventListener('keydown',keyboard,true);
 $('#map-location-description').onclick=()=>{if(marker){marker.scrollIntoView({behavior:'smooth',block:'center',inline:'center'});marker.focus();status(editing?'已在圖上選取調整中的樹木。':'已在圖上選取這棵樹；位置維持 Lock 鎖定。');}};
 $('#map-position-unlock').onclick=()=>{if(!canEdit||!marker)return;setEditing(true);marker.focus();status('Unlock 已解鎖。可拖曳或點選地圖，填寫描述後按確認並 Lock。');};
 $('#map-position-cancel').onclick=()=>{if(original)move(original);$('#map-position-description').value=placement?.locationDescription||'';setEditing(false);status('已取消調整，維持原位置並 Lock。');};
 $('#map-position-lock').onclick=async()=>{
  if(!canEdit||!editing||!current||busy)return;
  try{const data=validateMapPosition({...current,locationDescription:$('#map-position-description').value});busy=true;setEditing(true);$('#map-position-description').disabled=true;status('正在確認並保存位置…');const saved=await saveMapPosition(treeId,data);if(disposed)return;original={mapX:saved.mapX,mapY:saved.mapY};placement=saved;onSave(saved);$('#map-location-description').textContent=saved.locationDescription;busy=false;setEditing(false);status('位置與描述已保存到 Firebase，現在為 Lock 鎖定。');}catch(error){if(!disposed){busy=false;setEditing(true);status(cloudError(error));}}
 };
 $('#map-position-login').onclick=()=>{location.hash='classroom';};
 connect().then(user=>{if(disposed)return;canEdit=!!user?.isTeacher;$('#map-editor-tools').hidden=!canEdit;$('#map-position-login').hidden=canEdit;$('#map-position-unlock').disabled=!marker;if(canEdit&&!marker)status('這筆清冊尚無可用標記，請先確認校樹資料。');}).catch(()=>{if(!disposed)$('#map-position-login').hidden=false;});
 return ()=>{disposed=true;if(editing&&original&&marker){marker.setAttribute('cx',original.mapX);marker.setAttribute('cy',original.mapY);}svg.classList.remove('position-editing');if(marker)marker.classList.remove('position-unlocked');svg.removeEventListener('pointerdown',pointerDown,true);svg.removeEventListener('pointermove',pointerMove);svg.removeEventListener('pointerup',pointerUp);svg.removeEventListener('pointercancel',pointerUp);svg.removeEventListener('click',clicked,true);svg.removeEventListener('keydown',keyboard,true);};
}
