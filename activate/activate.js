(()=>{
 'use strict';
 const $=id=>document.getElementById(id),form=$('activation-form'),message=$('activation-message'),button=$('activate-button');
 const ORIGIN='https://lyvdrqilglqwkmajmbai.supabase.co';
 const params=new URLSearchParams(location.hash.slice(1));
 const app=params.get('id'),type=params.get('type');
 let hash=params.get('token_hash'),access=null,saved=false,busy=false,config=null;
 const valid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
 // Remove the bearer token from the displayed URL; never put it in browser storage.
 try{history.replaceState(null,'',location.pathname);}catch{}
 function configKey(){
  const c=window.VA_CULTURE_CONFIG;
  if(!c||c.projectUrl.replace(/\/$/,'')!==ORIGIN||typeof c.publishableKey!=='string')throw Error('config');
  const key=c.publishableKey.trim();
  if(/^sb_publishable_[A-Za-z0-9_-]+$/.test(key))return {key,jwt:false};
  const claim=JSON.parse(atob(key.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));
  if(claim.role!=='anon'||claim.ref!==new URL(ORIGIN).hostname.split('.')[0])throw Error('config');
  return {key,jwt:true};
 }
 async function request(path,body,method='POST',isRpc=false){
  const headers={apikey:config.key,'Content-Type':'application/json'};
  if(access)headers.Authorization='Bearer '+access;
  else if(config.jwt)headers.Authorization='Bearer '+config.key;
  if(isRpc){headers['Content-Profile']='va_culture_api';headers['Accept-Profile']='va_culture_api';}
  const r=await fetch(ORIGIN+path,{method,headers,body:JSON.stringify(body),credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(15000)});
  if(!r.ok){const e=Error('request');e.status=r.status;throw e;}
  if(r.status===204)return null;
  const text=await r.text();return text?JSON.parse(text):null;
 }
 function status(text){message.textContent=text;}
 function clearPassword(){$('new-password').value='';$('confirm-password').value='';}
 if(!valid.test(app||'')||!hash||!/^[A-Za-z0-9_-]{16,512}$/.test(hash)||!['invite','magiclink','signup','email'].includes(type)){
  status('Відкрийте персональне посилання з листа про схвалення заявки.');return;
 }
 try{config=configKey();}catch{status('Сервіс недоступний. Спробуйте пізніше.');return;}
 status('Вашу заявку схвалено. Встановіть власний пароль для входу до кабінету.');
 form.hidden=false;
 form.addEventListener('submit',async event=>{
  event.preventDefault();if(busy)return;
  const password=$('new-password').value;
  if(!saved&&(password.length<12||new TextEncoder().encode(password).length>72||password!==$('confirm-password').value)){
   status('Паролі мають збігатися та містити щонайменше 12 символів (до 72 байтів).');return;
  }
  busy=true;button.disabled=true;let step='verify';
  try{
   if(!access){
    status('Перевіряємо одноразове посилання…');
    const session=await request('/auth/v1/verify',{token_hash:hash,type});
    if(!session||typeof session.access_token!=='string')throw Error('invalid_session');
    access=session.access_token;hash=null;
   }
   if(!saved){
    step='check';status('Перевіряємо доступ…');
    const checked=await request('/rest/v1/rpc/check_activation',{p_id:app},'POST',true);
    if(checked?.status!=='ready')throw Error('unavailable');
    step='password';status('Зберігаємо пароль…');
    await request('/auth/v1/user',{password},'PUT');
    saved=true;clearPassword();
    // Allow repeating only the final membership operation after a network failure.
    $('new-password').required=false;$('confirm-password').required=false;
    $('new-password').disabled=true;$('confirm-password').disabled=true;
    button.textContent='Завершити активацію';
   }
   step='complete';status('Активуємо кабінет…');
   const result=await request('/rest/v1/rpc/complete_activation',{p_id:app},'POST',true);
   if(result?.status!=='connected')throw Error('unavailable');
   // No persistent browser token or password. The normal participant login follows.
   try{await request('/auth/v1/logout?scope=local',{});}catch{}
   access=null;hash=null;clearPassword();form.hidden=true;message.textContent='';$('activation-done').hidden=false;
  }catch(err){
   if(err.message==='unavailable'){status('Заявка або посилання більше не доступні. Зверніться до адміністратора VA для нового запрошення.');form.hidden=true;access=null;hash=null;clearPassword();}
   else if(step==='verify'){status('Не вдалося підтвердити посилання. Якщо воно прострочене або вже використане, попросіть адміністратора надіслати новий лист.');}
   else if(step==='password'){status('Пароль не збережено. Перевірте вимоги до пароля та повторіть спробу, не закриваючи сторінку.');}
   else{status('Не вдалося завершити активацію. Повторіть спробу, не закриваючи сторінку.');}
  }finally{busy=false;button.disabled=false;}
 });
})();
