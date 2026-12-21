const BASE='https://panggihsieh.github.io/school3d-site/';
let modules;
function dependencies(){return modules??=Promise.all([
 import(BASE+'tree/layer-renderer.js?v=fast-map-1'),
 import(BASE+'tree/layer-feed.js?v=4'),
 import(BASE+'tree/layer-published-default.js?v=4'),
 import(BASE+'tree/layer-view.js?v=field-aerial-1'),
 import(BASE+'aerial-coordinates.js'),
 import(BASE+'tree/station-editor.js?v=4'),
 import(BASE+'tree/boundary-editor.js?v=3'),
 import(BASE+'tree/layer-data.js?v=fast-map-1'),
 import(BASE+'map-object-state.js')
]).catch(error=>{modules=null;throw error;});}
const NS='http://www.w3.org/2000/svg';
const layerVisibility={base:true,crowns:true,mask:true,points:true,family:true,stations:true};
function node(tag,attrs={},text){const el=document.createElementNS(NS,tag);for(const [k,v]of Object.entries(attrs))el.setAttribute(k,v);if(text!==undefined)el.textContent=text;return el;}

export function mountMasterMap(root,{rows,onSelect,transparency=0,selectedId=null}){
 let disposed=false,frame=null,images,renderer,api,timer,loading=false,opacity=1-transparency/100;
 const flags=layerVisibility;
 const controls=document.createElement('div');controls.className='master-layer-controls';
 for(const [key,name]of Object.entries({base:'地表示意（AI）',crowns:'原始空拍樹冠',mask:'校界遮罩',points:'校樹資料點',family:'科別色彩',stations:'拍攝站點'})){
  const label=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.checked=flags[key];input.onchange=()=>{flags[key]=input.checked;draw();};label.append(input,name);controls.append(label);
 }
 const status=document.createElement('p');status.className='hint';status.setAttribute('role','status');status.textContent='正在讀取主站空拍圖層…';
 const scroll=document.createElement('div');scroll.className='master-map-scroll';scroll.tabIndex=0;scroll.setAttribute('aria-label','主站空拍圖層，可捲動查看');
 const stage=document.createElement('div');stage.className='master-map-stage';const canvas=document.createElement('canvas'),svg=node('svg',{'aria-label':'主站空拍上的校樹與拍攝站點'});canvas.setAttribute('aria-hidden','true');stage.append(canvas,svg);scroll.append(stage);
 const legend=document.createElement('div');legend.className='legend';root.append(controls,status,scroll,legend);
 function select(id){selectedId=id;svg.querySelectorAll('.map-marker').forEach(el=>{el.classList.toggle('selected',el.dataset.tree===id);el.setAttribute('aria-pressed',String(el.dataset.tree===id));});}
 function draw(){
  if(disposed||!frame)return;
  const [renderApi,,,viewApi,coordinates,stations,boundary]=api,s=frame.settings,view=viewApi.viewBounds(s);
  // Keep the master crop fixed while toggling layers; toggles never re-register trees.
  renderer.render(images,{...s,visibility:{...s.visibility,showTrees:true,showMask:false,showColors:false}});
  canvas.width=view.width;canvas.height=view.height;svg.setAttribute('viewBox',`0 0 ${view.width} ${view.height}`);
  const ctx=canvas.getContext('2d');ctx.save();ctx.translate(-view.x,-view.y);ctx.globalAlpha=opacity;
  if(flags.mask&&s.visibility.showMask)ctx.clip(new Path2D(boundary.pathData(s.boundarySegments)));
  if(flags.base)ctx.drawImage(images.base,renderApi.PAD,renderApi.PAD,1604,1345);
  if(flags.crowns&&s.visibility.showTrees)ctx.drawImage(renderer.layer,0,0);ctx.restore();
  svg.replaceChildren();legend.replaceChildren();
  const byId=new Map(api[7].trees.map(t=>[t.id,t])),categories=new Map();
  for(const r of rows){const id=r.platform?r.id:r.platformId,t=byId.get(id);if(!t)continue;
   const p=coordinates.treePoint(t,view,s.objectState);if(![p.x,p.y].every(Number.isFinite)||p.x<0||p.x>100||p.y<0||p.y>100)continue;
   const family=t.displayCategory||'其他科',color=flags.family?(t.displayColor||'#555d72'):(r.co2Kg===null?'#8497a3':r.co2Kg>=500?'#1766bf':r.co2Kg>=200?'#229b73':'#d48029');
   categories.set(family,{color:t.displayColor||'#555d72',count:(categories.get(family)?.count||0)+1});
   if(!flags.points)continue;
   const size=(5+Math.min(11,Math.sqrt(Math.max(0,r.co2Kg||0))/10))*view.width/600;
   const circle=node('circle',{cx:p.x*view.width/100,cy:p.y*view.height/100,r:size,fill:color,'stroke-width':view.width/600,tabindex:0,role:'button','aria-label':r.name+'，'+(r.co2Kg??'缺值')+' 公斤',class:'map-marker','data-tree':r.id});
   circle.append(node('title',{},r.name));circle.onclick=()=>{select(r.id);onSelect(r);};circle.onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();circle.onclick();}};svg.append(circle);
  }
  if(flags.stations&&s.visibility.showStations){
   const boxes=stations.stationBoxes(s.stationState,renderApi.W,renderApi.H);
   for(const [id,box] of boxes){
    const shift=api[8].objectOffset(s.objectState,'station:'+id);
    const group=node('g',{'pointer-events':'none'}),x=box.x-view.x+shift.dx,y=box.y-view.y+shift.dy;
    group.append(node('rect',{x:x-box.width/2,y:y-box.height/2,width:box.width,height:box.height,rx:8,fill:'#fffdf1',stroke:'#7a9583','stroke-width':2}));
    box.lines.forEach((line,i)=>group.append(node('text',{x,y:y+(i-(box.lines.length-1)/2)*box.style.fontSize*1.15+box.style.fontSize*.35,'text-anchor':'middle','font-size':box.style.fontSize,fill:'#24483c'},line)));svg.prepend(group);
   }
  }
  if(flags.family)for(const [name,value]of categories){const item=document.createElement('span');item.style.setProperty('--color',value.color);item.textContent=name+'（'+value.count+'）';legend.append(item);}
  else legend.textContent='藍 ≥500 kg · 綠 200–500 kg · 橘 <200 kg · 灰 缺值';
  select(selectedId);
  status.textContent=(frame.provisional?'主站內建圖層備份（雲端設定暫無法讀取）':frame.revision?'主站全站圖層第 '+frame.revision+' 版':'主站內建預設圖層')+(frame.offline?'（雲端暫離線，保留上次讀取版）':'')+' · 位置及樹冠範圍待現場核對；色點大小表示碳儲存量。';
 }
 async function refresh(){
  if(disposed||loading||document.hidden)return;loading=true;
  try{api??=await dependencies();if(disposed)return;
   // layer-data is a published script setting a namespaced read-only inventory.
   if(!api[7].trees)api[7]={trees:window.CAMPUS_TREE_LAYER_DATA.trees,...window.CAMPUS_TREE_LAYER_DATA};
   images??=await api[0].loadImages(api[7]);if(disposed)return;
   renderer??=api[0].createRenderer(api[7].trees);
   try{frame=await api[1].readPublication();}catch{if(!frame)frame={revision:0,settings:api[2].DEFAULT_SHARED_SETTINGS,provisional:true};else frame={...frame,offline:true};}
   draw();
  }catch{if(!disposed)status.textContent='主站空拍圖層暫時無法載入。可切換原示意圖；不使用舊座標假裝空拍已對位。';}
  finally{loading=false;}
 }
 void refresh();timer=setInterval(refresh,30000);
 return {setTransparency(value){opacity=1-value/100;draw();},expand(value){stage.classList.toggle('expanded',value);},select,dispose(){disposed=true;clearInterval(timer);}};
}
