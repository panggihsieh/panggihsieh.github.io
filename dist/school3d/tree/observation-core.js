export const GUIDE_VERSION='20261214-1';
export const NOTE_LIMITS={observerLabel:60,locationNotes:800,appearanceNotes:1500,identificationNotes:1500,question:1000};
export const EMPTY_NOTES={observerLabel:'',locationNotes:'',appearanceNotes:'',identificationNotes:'',question:''};

export function maskName(value){const name=[...value.trim().replace(/\s+/g,'')];if(!name.length)return '';if(name.length===1)return 'o';if(name.length===2)return name[0]+'o';return name[0]+'o'.repeat(name.length-2)+name.at(-1);}
export function validateEntry(code,name){
 const lessonCode=String(code).trim().toUpperCase(),studentName=String(name).trim();
 if(!/^[A-HJ-NP-Z2-9]{8}$/.test(lessonCode))throw Error('請輸入老師提供的 8 碼課堂代碼。');
 if(!studentName||studentName.length>30)throw Error('請填寫姓名，最多 30 字。');
 return {lessonCode,studentName,maskedName:maskName(studentName)};
}

export function guideFor(plant,facts={}){
 const shape=plant.leafShape||facts.leafShape||'';
 const order=(plant.description||facts.description||'').match(/葉序：([^；。]+)/)?.[1]||'';
 let comparison='先看一整片葉子的輪廓，試著用自己的話說說它像什麼。';
 if(/鱗片/.test(shape))comparison='找找像小鱗片一樣、貼在細枝上的小葉。';
 else if(/(^|[,、，]\s*)針形|鑿形/.test(shape))comparison='找找像細針或小尖片的葉子，觀察它們在枝條上怎麼排列。';
 else if(/三裂/.test(shape))comparison='找找葉片邊緣分成幾個尖角，看起來像伸出幾根手指。';
 else if(/線形|細長/.test(shape))comparison='找找細細長長、像緞帶的葉片，看看邊緣與葉尖。';
 else if(/倒卵/.test(shape))comparison='找找像倒過來的雞蛋、靠近葉尖比較寬的葉片。';
 else if(/披針/.test(shape))comparison='找找細長、像小船的葉片，看看兩端與中間哪裡比較寬。';
 else if(/卵形/.test(shape))comparison='找找像雞蛋輪廓的葉片，看看靠近葉柄與葉尖哪一端比較寬。';
 else if(/橢圓/.test(shape))comparison='找找像橢圓形小鏡子的葉片，看看葉尖與邊緣。';
 const appearance=(shape?`清冊的葉形記錄是「${shape}」。`:'這個樹種的葉形資料待補。')+comparison+'再觀察樹冠像傘、圓球，還是其他形狀；樹皮的顏色與紋路要以眼前這棵樹為準。';
 const orderHint=order?`清冊的葉序記錄是「${order}」。先分清一整片葉子與小葉，再找葉子連到枝條的位置。`:'觀察葉子連到枝條的位置，是輪流長、成對長，還是一圈長好幾片？';
 const identification=`先核對編號 ${plant.label||plant.id} 與樹名「${plant.species}」。${orderHint}比較葉形、葉緣與樹皮三種線索；沒有看到花果，也可以寫「這次沒看到」。有不一樣的地方請記下來，交給老師一起確認。`;
 return {version:GUIDE_VERSION,appearance,identification,sourceUrl:plant.sourceUrl||facts.sourceUrl||'',sourceDate:plant.retrievedAt||facts.retrievedAt||''};
}

export function validateNotes(input){
 const notes={};
 for(const [key,max] of Object.entries(NOTE_LIMITS)){
  if(typeof input[key]!=='string'||input[key].length>max)throw Error(`觀察欄位格式不正確，請勿超過 ${max} 字。`);
  notes[key]=input[key].trim();
 }
 if(!notes.locationNotes)throw Error('請用自己的話填寫位置說明。');
 if(!notes.appearanceNotes&&!notes.identificationNotes)throw Error('請至少補充一項外形觀察或辨識線索。');
 return notes;
}

export function makeObservation(plant,input,guide,{id,date}={}){
 if(!plant?.id||!plant?.label||!plant?.species)throw Error('請先從地圖選擇一棵校樹。');
 if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)throw Error('請填寫有效的觀察日期。');
 if(typeof id!=='string'||!/^[a-zA-Z0-9-]{1,80}$/.test(id))throw Error('觀察紀錄編號不正確。');
 return {id,schemaVersion:1,treeId:plant.id,treeLabel:plant.label,species:plant.species,observedDate:date,...validateNotes(input),aiDraft:{version:guide.version,appearance:guide.appearance,identification:guide.identification,sourceUrl:guide.sourceUrl}};
}

export function restoreDraft(raw,treeId){
 const data=JSON.parse(raw);
 if(data?.version!==1||data.treeId!==treeId||typeof data.id!=='string'||!/^[a-zA-Z0-9-]{1,80}$/.test(data.id))throw Error('草稿格式不符');
 for(const [key,max] of Object.entries(NOTE_LIMITS))if(typeof data.notes?.[key]!=='string'||data.notes[key].length>max)throw Error('草稿欄位格式不符');
 return data;
}

export function cloudError(error){
 const code=error?.code||'';
 if(code.includes('permission-denied'))return '課堂已結束或沒有這項操作的權限。學生只能新增，修改請找管理老師；本機草稿仍保留。';
 if(code.includes('popup-blocked'))return '登入視窗被瀏覽器阻擋，請允許彈出視窗後重試。';
 if(code.includes('popup-closed')||code.includes('cancelled-popup'))return '已取消登入，仍可填寫與下載本機草稿。';
 if(code.includes('unauthorized-domain'))return '此網站網域尚未加入 Firebase 登入授權，請老師確認設定。';
 if(code.includes('network')||code.includes('unavailable'))return '網路暫時無法連線；本機草稿仍保留，連線後可再儲存。';
 return error?.message||'操作未完成，本機草稿仍保留。';
}
