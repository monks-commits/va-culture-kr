(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  let config=null, token=null, expires=0, generation=0, expiryTimer=null, email=null;
  let rights=null, options=null, selectedDraft=null, selectedReview=null, busy=false;
  const roleNames={owner:'Власник організації',editor:'Редактор',viewer:'Перегляд',moderator:'Модератор міста',admin:'Адміністратор міста'};
  const statusNames={draft:'Чернетка',returned:'На доопрацюванні',submitted:'На модерації',approved:'Схвалено',withdrawn:'Знято з публікації'};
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
    msg('identity','');msg('context-message','');msg('read-message','');flip('read-panel',false);resetWorkspace();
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
    if(!['my_context','list_revisions','workspace_options','save_draft','submit_revision','review_revision','publish_revision','withdraw_publication','public_catalog'].includes(name))throw Error('NOT_ALLOWED');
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
    const g=generation;clearView();$('refresh-context').disabled=true;msg('identity',email||'');msg('context-message','Сервер перевіряє призначені права…');
    try{
      const data=await rpc('my_context');if(g!==generation)return;
      if(!data||!Array.isArray(data.organizations)||!Array.isArray(data.city_staff))throw Error('BAD_RESPONSE');
      const organizations=data.organizations,staff=data.city_staff;
      if(!organizations.length&&!staff.length){msg('context-message','Авторизація працює. Активних організацій та міських ролей не призначено. Доступ до робочих операцій закритий.');return;}
      msg('context-message','Доступ підтверджено сервером.');
      for(const o of organizations)addRole(String(o.name??'Організація'),roleNames[o.role]||'Невідома роль');
      for(const s of staff)addRole(s.city_id==='kr'?'Кривий Ріг':String(s.city_id),roleNames[s.role]||'Невідома роль');
      rights={organizations,staff};
      const allowed=organizations.some(o=>o.city_id==='kr'&&['owner','editor','viewer'].includes(o.role))||isModerator();
      flip('read-panel',allowed);
      flip('editor-panel',writableOrgs().length>0);
      flip('catalog-panel',isModerator());
      if(allowed)await loadWorkspace();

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
  const kinds={open_entry:'Вільний вхід',va_ticket:'Квитки VA',va_registration:'Безоплатна реєстрація VA',external:'Інший сервіс'};
  const writableOrgs=()=>rights?.organizations.filter(o=>o.city_id==='kr'&&['owner','editor'].includes(o.role))||[];
  const isModerator=()=>!!rights?.staff.some(s=>s.city_id==='kr'&&['admin','moderator'].includes(s.role));
  const canEdit=r=>writableOrgs().some(o=>o.id===r.organization_id);
  const make=(tag,text,cls)=>{
    const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;
  };
  const button=(label,fn,cls='action secondary')=>{
    const b=make('button',label,cls);b.type='button';b.addEventListener('click',fn);return b;
  };
  const setOptions=(node,values)=>{
    node.replaceChildren();
    for(const [value,label] of values){const o=make('option',label);o.value=value;node.append(o);}
  };
  const dateLabel=value=>{
    try{return new Intl.DateTimeFormat('uk-UA',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Kyiv'}).format(new Date(value));}catch{return 'Невірний час';}
  };
  function resetWorkspace(){
    rights=null;options=null;selectedDraft=null;selectedReview=null;busy=false;
    flip('draft-form',false);flip('editor-panel',false);flip('review-panel',false);flip('catalog-panel',false);
    $('draft-form').reset();$('review-note').value='';$('sessions').replaceChildren();$('catalog-list').replaceChildren();
    msg('draft-message','');msg('review-message','');msg('catalog-message','');
    for(const id of ['save-draft','sign-out','refresh-context','load-revisions','review-return','review-approve','review-publish','review-withdraw','catalog'])$(id).disabled=false;
  }
  function closeDraft(){
    flip('draft-form',false);selectedDraft=null;$('draft-form').reset();$('sessions').replaceChildren();msg('draft-message','');
  }
  function closeReview(){
    selectedReview=null;flip('review-panel',false);$('review-note').value='';msg('review-message','');
  }
  function localInput(iso){
    const date=iso?new Date(iso):new Date(Date.now()+86400000);
    if(!Number.isFinite(date.getTime()))return '';
    const pad=n=>String(n).padStart(2,'0');
    return date.getFullYear()+'-'+pad(date.getMonth()+1)+'-'+pad(date.getDate())+'T'+pad(date.getHours())+':'+pad(date.getMinutes());
  }
  function addSession(s={}){
    if($('sessions').children.length>=12){msg('draft-message','Максимум 12 сеансів.');return;}
    const row=make('div',undefined,'session-form');
    const field=(label,control)=>{
      const group=make('label',undefined,'field');group.append(make('span',label),control);row.append(group);
    };
    const starts=make('input');starts.type='datetime-local';starts.required=true;starts.value=localInput(s.starts_at);starts.dataset.field='starts';field('Дата і час',starts);
    const duration=make('input');duration.type='number';duration.min='1';duration.max='720';duration.required=true;duration.value=String(s.duration_minutes||60);duration.dataset.field='duration';field('Тривалість, хв',duration);
    const kind=make('select');kind.dataset.field='kind';setOptions(kind,Object.entries(kinds));kind.value=s.participation_kind||'open_entry';field('Умови участі',kind);
    const url=make('input');url.type='url';url.maxLength=1000;url.dataset.field='url';url.value=s.action_url||'';field('Посилання іншого сервісу (неперевірене)',url);
    const update=()=>{url.parentElement.hidden=kind.value!=='external';url.disabled=kind.value!=='external';};kind.addEventListener('change',update);update();
    row.append(button('Прибрати сеанс',()=>{if($('sessions').children.length>1)row.remove();else msg('draft-message','Потрібен хоча б один сеанс.');},'link-button'));
    $('sessions').append(row);
  }
  function openDraft(r=null,copy=false){
    if(busy||!writableOrgs().length||!options?.venues.length)return;
    if(r&&!canEdit(r))return;
    closeReview();closeDraft();selectedDraft=r?{event:r.event_id,revision:copy?null:r.revision_id}:null;
    msg('draft-heading',r?(copy?'Нова версія події':'Редагування чернетки'):'Нова подія');
    setOptions($('org'),writableOrgs().map(o=>[o.id,o.name]));
    setOptions($('venue'),options.venues.map(v=>[v.id,v.name+' · '+(options.districts.find(d=>d.code===v.district_code)?.name||v.district_code)]));
    $('org').disabled=!!r;
    if(r){
      $('org').value=r.organization_id;$('venue').value=r.venue_id;$('title').value=r.title;$('genre').value=r.genre;$('age').value=r.age_rating||'';$('description').value=r.description;$('marketing').value=r.marketing_request;
      for(const s of r.sessions||[])addSession(s);
    }
    if(!$('sessions').children.length)addSession();
    flip('draft-form',true);$('draft-form').scrollIntoView({block:'start',behavior:'smooth'});
  }
  function readPayload(){
    const timezone=Intl.DateTimeFormat().resolvedOptions().timeZone;
    if(!['Europe/Kiev','Europe/Kyiv'].includes(timezone))throw Error('Встановіть часовий пояс Києва на пристрої перед збереженням.');
    const sessions=[...$('sessions').children].map(row=>{
      const f=name=>row.querySelector('[data-field="'+name+'"]').value;
      const starts=f('starts'),date=new Date(starts);
      if(!Number.isFinite(date.getTime())||localInput(date.toISOString())!==starts)throw Error('Перевірте дату та час сеансу.');
      const kind=f('kind'),duration=Number(f('duration')),url=f('url').trim();
      if(!Number.isInteger(duration)||duration<1||duration>720)throw Error('Некоректна тривалість сеансу.');
      if(kind==='external'&&url&&!/^https:\/\/[^\s]+$/.test(url))throw Error('Зовнішнє посилання має використовувати HTTPS.');
      return {starts_at:date.toISOString().replace(/\.\d{3}Z$/,'Z'),duration_minutes:duration,participation_kind:kind,action_url:kind==='external'?(url||null):null};
    });
    if(new Set(sessions.map(s=>s.starts_at)).size!==sessions.length)throw Error('Сеанси не можуть починатися одночасно.');
    return {title:$('title').value.trim(),venue_id:$('venue').value,genre:$('genre').value.trim(),description:$('description').value.trim(),age_rating:$('age').value.trim(),marketing_request:$('marketing').value,sessions};
  }
  async function mutation(name,params,target,success){
    if(busy)return false;
    busy=true;const g=generation;
    for(const id of ['save-draft','sign-out','refresh-context','load-revisions','review-return','review-approve','review-publish','review-withdraw','catalog'])$(id).disabled=true;
    msg(target,'Запит на сервер…');
    try{
      await rpc(name,params);
      if(g!==generation)return false;
      msg(target,success);return true;
    }catch(err){if(g===generation)msg(target,err.status?'Сервер відхилив операцію (HTTP '+err.status+'). Перевірте права, стан події та сеанси.':safeError(err,'rpc')+' Оновіть список перед повторною операцією.');return false;}
    finally{
      if(g===generation){busy=false;for(const id of ['save-draft','sign-out','refresh-context','load-revisions','review-return','review-approve','review-publish','review-withdraw','catalog'])$(id).disabled=false;}
    }
  }
  function openReview(r){
    if(busy||!isModerator())return;
    closeDraft();selectedReview=r;msg('review-title',r.title+' · Версія '+r.revision_no);$('review-note').value='';msg('review-message','');
    flip('review-approve',r.status==='submitted');flip('review-return',r.status==='submitted');
    flip('review-publish',r.status==='approved'&&!r.published);flip('review-withdraw',r.published);
    flip('review-panel',true);$('review-panel').scrollIntoView({block:'start',behavior:'smooth'});
  }
  async function submitRevision(r){
    if(!canEdit(r)||busy||!confirm('Надіслати цю версію на модерацію?'))return;
    if(await mutation('submit_revision',{p_revision:r.revision_id},'read-message','Надіслано на модерацію.')){closeDraft();await loadWorkspace('Надіслано на модерацію.');}
  }
  function renderRevisions(data){
    $('revision-list').replaceChildren();
    for(const r of data){
      const node=make('article'),venue=options?.venues.find(v=>v.id===r.venue_id);
      node.append(make('strong',r.title),make('p',(statusNames[r.status]||r.status)+(r.published?' · Опубліковано в пілоті':'')+' · Версія '+r.revision_no,'meta'),
        make('p',(venue?.name||'Майданчик')+' · '+r.genre,'meta'),make('p',r.description,'revision-details'));
      if(r.last_return_note)node.append(make('p','Коментар: '+r.last_return_note,'review-banner'));
      for(const s of r.sessions||[])node.append(make('p',dateLabel(s.starts_at)+' · '+s.duration_minutes+' хв · '+(kinds[s.participation_kind]||s.participation_kind)+(s.action_url?' · '+(s.action_verified?'Посилання підтверджено':'Посилання не перевірено'):'') ,'meta'));
      const actions=make('div',undefined,'hero-actions');
      if(canEdit(r)&&['draft','returned'].includes(r.status)){
        actions.append(button('Редагувати',()=>openDraft(r)),button('На модерацію',()=>submitRevision(r),'action'));
      }
      if(canEdit(r)&&['approved','withdrawn'].includes(r.status))actions.append(button('Нова версія',()=>openDraft(r,true)));
      if(isModerator()&&(r.status==='submitted'||r.status==='approved'||r.published))actions.append(button('Рішення модератора',()=>openReview(r),'action'));
      if(actions.children.length)node.append(actions);$('revision-list').append(node);
    }
  }
  async function loadWorkspace(success=''){
    if(busy||!rights)return;
    const g=generation;$('load-revisions').disabled=true;$('refresh-context').disabled=true;msg('read-message','Завантаження…');
    try{
      const opt=await rpc('workspace_options',{p_city:'kr'});if(g!==generation)return;
      const data=await rpc('list_revisions',{p_city:'kr',p_limit:50,p_offset:0});
      if(g!==generation)return;
      if(!opt||!Array.isArray(opt.venues)||!Array.isArray(opt.districts)||!Array.isArray(data))throw Error('BAD_RESPONSE');
      options=opt;
      $('new-event').disabled=!options.venues.length;
      renderRevisions(data);
      msg('read-message',(typeof success==='string'&&success?success+' ':'')+(data.length?'Записів: '+data.length+(data.length===50?' (перші 50).':'.'):'Доступних подій поки немає.')+(!options.venues.length?' Активних майданчиків поки немає.':''));
    }catch(err){if(g===generation){options=null;closeDraft();closeReview();$('revision-list').replaceChildren();$('new-event').disabled=true;msg('read-message',safeError(err,'rpc'));}}
    finally{if(g===generation){$('load-revisions').disabled=false;$('refresh-context').disabled=false;}}
  }
  $('new-event').addEventListener('click',()=>openDraft());
  $('add-session').addEventListener('click',()=>addSession());
  $('cancel-draft').addEventListener('click',()=>{if(!busy)closeDraft();});
  $('draft-form').addEventListener('submit',async ev=>{
    ev.preventDefault();if(busy)return;
    let payload;try{payload=readPayload();}catch(err){msg('draft-message',err.message);return;}
    if(await mutation('save_draft',{p_city:'kr',p_org:$('org').value,p_event:selectedDraft?.event||null,p_revision:selectedDraft?.revision||null,p_payload:payload},'draft-message','Чернетку збережено.')){
      closeDraft();await loadWorkspace('Чернетку збережено.');
    }
  });
  $('review-cancel').addEventListener('click',()=>{if(!busy)closeReview();});
  async function reviewAction(action){
    const r=selectedReview;if(!r||!isModerator()||busy)return;
    const note=$('review-note').value.trim();
    if(['return','withdraw'].includes(action)&&!note){msg('review-message','Введіть обов’язковий коментар.');return;}
    if(action==='publish'&&!confirm('Опублікувати схвалену версію у внутрішньому каталозі пілота?'))return;
    const args=action==='publish'?['publish_revision',{p_revision:r.revision_id}]:action==='withdraw'?['withdraw_publication',{p_event:r.event_id,p_note:note}]:['review_revision',{p_revision:r.revision_id,p_decision:action,p_note:note||null}];
    if(await mutation(...args,'review-message','Операція виконана.')){closeReview();await loadWorkspace('Операція виконана.');$('catalog-list').replaceChildren();msg('catalog-message','');}
  }
  for(const a of ['approve','return','publish','withdraw'])$('review-'+a).addEventListener('click',()=>reviewAction(a));
  $('catalog').addEventListener('click',async()=>{
    if(busy||!isModerator())return;
    const g=generation;$('catalog').disabled=true;msg('catalog-message','Завантаження…');$('catalog-list').replaceChildren();
    try{
      const now=new Date(),end=new Date(now.getTime()+30*86400000);
      const data=await rpc('public_catalog',{p_city:'kr',p_from:now.toISOString(),p_to:end.toISOString(),p_limit:200,p_offset:0});
      if(g!==generation)return;
      if(!Array.isArray(data))throw Error('BAD_RESPONSE');
      msg('catalog-message',data.length?'Сеансів у пілотній афіші: '+data.length:'На найближчі 30 днів опублікованих сеансів немає.');
      for(const r of data){const node=make('article');node.append(make('strong',r.title),make('p',dateLabel(r.starts_at)+' · '+r.venue_name,'meta'),make('p',r.district_name+' · '+(kinds[r.participation_kind]||r.participation_kind),'meta'));$('catalog-list').append(node);}
    }catch(err){if(g===generation)msg('catalog-message',safeError(err,'rpc'));}
    finally{if(g===generation)$('catalog').disabled=false;}
  });
  $('load-revisions').addEventListener('click',loadWorkspace);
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
