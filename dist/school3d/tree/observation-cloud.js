import {firebaseConfig,adminEmail} from './observation-firebase-config.js';
import {validateEntry} from './observation-core.js?v=20261214-1';
import {validateMapPosition} from './map-core.js?v=20261214-1';
const LESSON_KEY='danan-current-tree-lesson-v1';
let service,activeSession=null;
async function sdk(){
 if(!service)service=(async()=>{
  const base='https://www.gstatic.com/firebasejs/13.2.0/';
  const [app,auth,store]=await Promise.all(['app','auth','firestore'].map(name=>import(`${base}firebase-${name}.js`)));
  const instance=app.getApps().find(a=>a.name==='tree-observations')||app.initializeApp(firebaseConfig,'tree-observations');
  const session=auth.getAuth(instance);await session.authStateReady();
  return {auth,store,session,db:store.getFirestore(instance)};
 })().catch(error=>{service=null;throw error;});
 return service;
}
function isTeacher(user){return !!user&&user.email===adminEmail&&user.emailVerified&&user.providerData.some(p=>p.providerId==='google.com');}
function lessonData(doc){const data=doc.data(),start=data.createdAt.toDate();return {code:doc.id,...data,startsAt:start.toISOString(),endsAt:new Date(+start+data.durationHours*3600000).toISOString()};}
export function lessonOpen(session=activeSession){return !!session?.lesson&&Date.now()<Date.parse(session.lesson.endsAt);}
export async function connect(){
 const s=await sdk(),user=s.session.currentUser;activeSession=null;
 if(isTeacher(user))return activeSession={uid:user.uid,isTeacher:true};
 let code;try{code=localStorage.getItem(LESSON_KEY);}catch{}
 if(!user?.isAnonymous||!code)return null;
 try{
  const [lesson,entry]=await Promise.all([s.store.getDocFromServer(s.store.doc(s.db,'treeLessons',code)),s.store.getDocFromServer(s.store.doc(s.db,'treeLessons',code,'students',user.uid))]);
  if(!lesson.exists()||!entry.exists())return null;
  return activeSession={uid:user.uid,isTeacher:false,lesson:lessonData(lesson),maskedName:entry.data().maskedName};
 }catch{return null;}
}
export async function teacherLogin(){
 const s=await sdk();
 if(!isTeacher(s.session.currentUser)){
  if(s.session.currentUser)await s.auth.signOut(s.session);
  const provider=new s.auth.GoogleAuthProvider();provider.setCustomParameters({prompt:'select_account'});await s.auth.signInWithPopup(s.session,provider);
 }
 if(!isTeacher(s.session.currentUser)){await s.auth.signOut(s.session);activeSession=null;throw Error('只有 teacher.hsieh@gmail.com 可以登入管理老師身分。');}
 return activeSession={uid:s.session.currentUser.uid,isTeacher:true};
}
export async function joinLesson(code,name){
 const entry=validateEntry(code,name),s=await sdk();
 if(isTeacher(s.session.currentUser))throw Error('目前為管理老師身分，請先離開／登出，或用另一個瀏覽器測試學生入口。');
 if(!s.session.currentUser?.isAnonymous){if(s.session.currentUser)await s.auth.signOut(s.session);await s.auth.signInAnonymously(s.session);}
 const user=s.session.currentUser,lesson=await s.store.getDocFromServer(s.store.doc(s.db,'treeLessons',entry.lessonCode));
 if(!lesson.exists())throw Error('找不到這堂課，請確認代碼與開放時間。');
 const member=s.store.doc(s.db,'treeLessons',entry.lessonCode,'students',user.uid),existing=await s.store.getDocFromServer(member);
 if(existing.exists()){
  if(existing.data().studentName!==entry.studentName)throw Error('這個裝置已使用其他姓名加入，請先按「離開／換學生」。');
 }else await s.store.setDoc(member,{studentName:entry.studentName,maskedName:entry.maskedName,joinedAt:s.store.serverTimestamp()});
 try{localStorage.setItem(LESSON_KEY,entry.lessonCode);}catch{}
 return activeSession={uid:user.uid,isTeacher:false,lesson:lessonData(lesson),maskedName:entry.maskedName};
}
export async function logout(){const s=await sdk();await s.auth.signOut(s.session);activeSession=null;try{localStorage.removeItem(LESSON_KEY);}catch{}}
export async function saveObservation(record){
 const s=await sdk(),user=s.session.currentUser;
 if(!activeSession||activeSession.isTeacher||!user?.isAnonymous||!lessonOpen())throw Error('請在老師指定時間內填寫課堂代碼與姓名後再送出。');
 const {id,...body}=record;
 const ref=await s.store.addDoc(s.store.collection(s.db,'treeObservations'),{...body,ownerId:user.uid,lessonCode:activeSession.lesson.code,maskedName:activeSession.maskedName,updatedAt:s.store.serverTimestamp()});
 return ref.id;
}
export async function listObservations(lessonCode){
 const s=await sdk(),user=s.session.currentUser;
 if(!user)throw Error('請先進入課堂。');
 const teacher=isTeacher(user);if(lessonCode&&!teacher)throw Error('只有管理老師可以查看全班紀錄。');
 const q=s.store.query(s.store.collection(s.db,'treeObservations'),s.store.where(teacher?'lessonCode':'ownerId','==',teacher?lessonCode:user.uid));
 const result=await s.store.getDocsFromServer(q),rows=result.docs.map(doc=>({id:doc.id,...doc.data(),updatedAt:doc.data().updatedAt?.toDate().toISOString()||''})).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
 if(teacher){const roster=await s.store.getDocsFromServer(s.store.collection(s.db,'treeLessons',lessonCode,'students'));const names=new Map(roster.docs.map(doc=>[doc.id,doc.data().studentName]));for(const row of rows)row.studentName=names.get(row.ownerId)||'未取得姓名';}
 return rows;
}
export async function createLesson({title,durationHours}){
 const s=await sdk();if(!isTeacher(s.session.currentUser))throw Error('請先以管理老師帳號登入。');
 if(!title.trim()||title.length>80||!Number.isInteger(durationHours)||durationHours<1||durationHours>8)throw Error('請填寫課堂名稱，並選擇 1～8 小時。');
 const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
 for(let attempt=0;attempt<5;attempt++){
  const code=Array.from(crypto.getRandomValues(new Uint8Array(8)),v=>alphabet[v%alphabet.length]).join(''),ref=s.store.doc(s.db,'treeLessons',code);
  const created=await s.store.runTransaction(s.db,async t=>{if((await t.get(ref)).exists())return false;t.set(ref,{title:title.trim(),durationHours,createdAt:s.store.serverTimestamp(),ownerId:s.session.currentUser.uid});return true;});
  if(created)return code;
 }
 throw Error('代碼產生失敗，請再試一次。');
}
export async function listLessons(){const s=await sdk();if(!isTeacher(s.session.currentUser))throw Error('請先以管理老師帳號登入。');const result=await s.store.getDocsFromServer(s.store.query(s.store.collection(s.db,'treeLessons'),s.store.orderBy('createdAt','desc'),s.store.limit(100)));return result.docs.map(lessonData);}
export async function editObservation(id,notes){const s=await sdk();if(!isTeacher(s.session.currentUser))throw Error('只有管理老師可以修改學生紀錄。');await s.store.updateDoc(s.store.doc(s.db,'treeObservations',id),{...notes,updatedAt:s.store.serverTimestamp(),teacherEditedAt:s.store.serverTimestamp()});}
export async function loadMapPositions(){const s=await sdk(),result=await s.store.getDocsFromServer(s.store.query(s.store.collection(s.db,'treeMapPositions'),s.store.limit(500)));return new Map(result.docs.map(doc=>[doc.id,doc.data()]));}
export async function saveMapPosition(treeId,input){const s=await sdk();if(!isTeacher(s.session.currentUser))throw Error('只有管理老師可以調整共用地圖位置。');const data=validateMapPosition(input);await s.store.setDoc(s.store.doc(s.db,'treeMapPositions',treeId),{...data,updatedBy:s.session.currentUser.uid,updatedAt:s.store.serverTimestamp()});return data;}
