(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  let config=null, token=null, expires=0, generation=0, expiryTimer=null, email=null;
  const roleNames={owner:'Власник організації',editor:'Редактор',viewer:'Перегляд',moderator:'Модератор міста',admin:'Адміністратор міста'};
  const statusNames={draft:'Чернетка',returned:'На доопрацюванні',submitted:'На модерації',approved:'Схвалено'};
  const msg=(id,value)=>{$(id).textContent=value;};
  const flip=(id,visible)=>{$(id).hidden=!visible;};
  function originFrom(raw) {
    const value=raw.trim();
    if(!/^https:\/\/[a-z0-9]{20}\.supabase\.co\/?$/.test(value))throw Error('Вкажіть точний Project URL у форматі https://…supabase.co.');
    return new URL(value).origin;
  }
  function publicKey(raw, origin) {
    const key=raw.trim();
    if(/^sb_publishable_[A-Za-z0-9_-]+$/.test(key))return key;
    try{
      const parts=key.split('.');
      if(parts.length!==3||parts.some(p=>!p||!/^[A-Za-z0-9_-]+$/.test(p)))throw Error();
      const claims=JSON.parse(atob(parts[1].replace(/-/g,'+').replace(/_/g,'/')));
      if(claims.role==='anon'&&claims.ref===new URL(origin).hostname.split('.')[0])return key;
    }catch{}
    throw Error('Потрібен публічний publishable key або anon key саме цього проєкту. Секретні ключі заборонені.');
  }
  function clearView(){
    $('roles').replaceChildren();$('revision-list').replaceChildren();
    msg('identity','');msg('context-message','');msg('read-message','');flip('read-panel',false);
  }
  function clearSession(message='') {
    generation++;token=null;expires=0;email=null;clearTimeout(expiryTimer);expiryTimer=null;
    $('password').value='';clearView();flip('session-panel',false);flip('login-panel',!!config);
    msg('login-message',message);
    $('sign-in').disabled=false;$('sign-out').disabled=false;$('refresh-context').disabled=false;$('load-revisions').disabled=false;
  }
  async function request(path,body,bearer=null,rpc=false, connection=config){
    if(!connection)throw Error('NO_CONFIG');
    const headers={'apikey':connection.key,'Content-Type':'application/json'};
    if(bearer)headers.Authorization='Bearer '+bearer;
    if(rpc){headers['Content-Profile']='va_culture_api';headers['Accept-Profile']='va_culture_api';}
    const res=await fetch(connection.origin+path,{method:'POST',headers,body:JSON.stringify(body),credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(15000)});
    if(!res.ok){const err=new Error('HTTP_ERROR');err.status=res.status;throw err;}
    if(res.status===204)return null;
    const text=await res.text();
    return text?JSON.parse(text):null;
  }
  function rpc(name,params={}){
    if(!token||Date.now()>=expires)throw Error('EXPIRED');
    if(!['my_context','list_revisions'].includes(name))throw Error('NOT_ALLOWED');
    return request('/rest/v1/rpc/'+name,params,token,true);
  }
  function safeError(err, phase){
    if(err.message==='EXPIRED')return 'Сеанс завершився. Увійдіть повторно.';
    if(err.status===401||err.status===403)return phase==='login'?'Вхід відхилено. Перевірте проєкт, ключ та облікові дані.':'Сервер відхилив доступ (HTTP '+err.status+').';
    if(err.status===400&&phase==='login')return 'Вхід не виконано (HTTP 400). Перевірте email, пароль і стан користувача.';
    if(err.status)return 'Запит не виконано (HTTP '+err.status+').';
    return 'Не вдалося отримати відповідь. Перевірте підключення до Інтернету та налаштування проєкту.';
  }
  function addRole(label,description){
    const article=document.createElement('article'),title=document.createElement('strong'),detail=document.createElement('p');
    title.textContent=label;detail.textContent=description;detail.className='meta';article.append(title,detail);$('roles').append(article);
  }
  async function context(){
    const g=generation;$('refresh-context').disabled=true;clearView();msg('identity',email||'');msg('context-message','Сервер перевіряє призначені права…');
    try{
      const data=await rpc('my_context');if(g!==generation)return;
      if(!data||!Array.isArray(data.organizations)||!Array.isArray(data.city_staff))throw Error('BAD_RESPONSE');
      const organizations=data.organizations,staff=data.city_staff;
      if(!organizations.length&&!staff.length){msg('context-message','Авторизація працює. Активних організацій та міських ролей не призначено. Доступ до робочих операцій закритий.');return;}
      msg('context-message','Доступ підтверджено сервером.');
      for(const o of organizations)addRole(String(o.name??'Організація'),roleNames[o.role]||'Невідома роль');
      for(const s of staff)addRole(s.city_id==='kr'?'Кривий Ріг':String(s.city_id),roleNames[s.role]||'Невідома роль');
      flip('read-panel',organizations.some(o=>o.city_id==='kr'&&['owner','editor','viewer'].includes(o.role))||staff.some(s=>s.city_id==='kr'&&['moderator','admin'].includes(s.role)));
    }catch(err){if(g!==generation)return;msg('context-message','Вхід успішний, але перевірка прав API не пройшла. '+safeError(err,'rpc'));}
    finally{if(g===generation)$('refresh-context').disabled=false;}
  }
  $('config-form').addEventListener('submit',ev=>{
    ev.preventDefault();msg('config-message','');
    try{
      if(!$('confirm-project').checked)throw Error('Підтвердіть проєкт.');
      const origin=originFrom($('project-url').value),key=publicKey($('public-key').value,origin);
      config=Object.freeze({origin,key});$('public-key').value='';
      msg('login-origin',origin);flip('config-panel',false);flip('login-panel',true);
      $('email').focus();
    }catch(err){msg('config-message',err.message);}
  });
  $('change-project').addEventListener('click',()=>{
    config=null;clearSession();$('config-form').reset();$('login-form').reset();flip('config-panel',true);flip('login-panel',false);
  });
  $('login-form').addEventListener('submit',async ev=>{
    ev.preventDefault();if(!config||$('sign-in').disabled)return;
    const g=++generation,connection=config, account=$('email').value.trim(), pwd=$('password').value;
    $('password').value='';$('sign-in').disabled=true;$('change-project').disabled=true;msg('login-message','Виконується вхід…');
    try{
      const data=await request('/auth/v1/token?grant_type=password',{email:account,password:pwd},null,false,connection);
      if(g!==generation)return;
      if(!data||typeof data.access_token!=='string'||!data.access_token||!Number.isFinite(Number(data.expires_in))||Number(data.expires_in)<=0)throw Error('BAD_RESPONSE');
      token=data.access_token;expires=Date.now()+Number(data.expires_in)*1000;email=account;
      expiryTimer=setTimeout(()=>clearSession('Строк сеансу закінчився. Увійдіть повторно.'),Math.min(Number(data.expires_in)*1000,2147483647));
      flip('login-panel',false);flip('session-panel',true);
      msg('login-message','');await context();
    }catch(err){if(g===generation)msg('login-message',safeError(err,'login'));}
    finally{$('sign-in').disabled=false;$('change-project').disabled=false;}
  });
  $('refresh-context').addEventListener('click',context);
  $('load-revisions').addEventListener('click',async()=>{
    const g=generation;$('load-revisions').disabled=true;$('revision-list').replaceChildren();msg('read-message','Завантаження…');
    try{
      const data=await rpc('list_revisions',{p_city:'kr',p_limit:50,p_offset:0});if(g!==generation)return;
      if(!Array.isArray(data))throw Error('BAD_RESPONSE');
      msg('read-message',data.length?'Отримано записів: '+data.length+(data.length===50?' (перші 50).':'.'):'Доступних подій поки немає.');
      for(const r of data){
        const article=document.createElement('article'),title=document.createElement('strong'),detail=document.createElement('p');
        title.textContent=String(r.title??'Подія');detail.textContent=(statusNames[r.status]||String(r.status??''))+(r.published?' · Опубліковано':'')+' · Версія '+String(r.revision_no??'');detail.className='meta';article.append(title,detail);$('revision-list').append(article);
      }
    }catch(err){if(g===generation)msg('read-message',safeError(err,'rpc'));}
    finally{if(g===generation)$('load-revisions').disabled=false;}
  });
  $('sign-out').addEventListener('click',async()=>{
    if($('sign-out').disabled)return;
    const access=token,connection=config;
    $('sign-out').disabled=true;
    clearSession('Локальний сеанс завершено.');$('sign-in').disabled=true;$('change-project').disabled=true;
    try{if(access&&connection)await request('/auth/v1/logout?scope=local',{},access,false,connection);}
    catch{msg('login-message','Локальний токен видалено. Серверне завершення сеансу не підтверджено.');}
    finally{$('sign-in').disabled=false;$('change-project').disabled=false;}
  });
})();
