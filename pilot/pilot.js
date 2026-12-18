(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const EXPECTED_ORIGIN='https://lyvdrqilglqwkmajmbai.supabase.co';
  let config=null, token=null, expires=0, generation=0, expiryTimer=null, email=null;
  let rights=null, options=null, selectedDraft=null, selectedReview=null, busy=false;
  let workspaces=[],activeWorkspace=null,workspaceLoading=false;
  let directory=null, directoryOffset=0, orgEdit=null, venueEdit=null, memberOrg=null;
  const roleNames={owner:'Власник організації',editor:'Редактор',viewer:'Перегляд',moderator:'Модератор міста',admin:'Адміністратор міста'};
  const statusNames={draft:'Чернетка',returned:'На доопрацюванні',submitted:'На модерації',approved:'Схвалено',withdrawn:'Знято з публікації'};
  const msg=(id,value)=>{$(id).textContent=value;};
  const flip=(id,visible)=>{$(id).hidden=!visible;};
  function originFrom(raw) {
    const value=raw.trim();
    if(!/^https:\/\/[a-z0-9]{20}\.supabase\.co\/?$/.test(value))throw Error('Вкажіть точний Project URL у форматі https://…supabase.co.');
    const origin=new URL(value).origin;
    if(origin!==EXPECTED_ORIGIN)throw Error('Неправильний проєкт VA.');
    return origin;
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
    workspaces=[];activeWorkspace=null;workspaceLoading=false;
    $('roles').replaceChildren();$('revision-list').replaceChildren();
    msg('identity','');msg('context-message','');msg('read-message','');flip('read-panel',false);resetWorkspace();
    flip('cabinet-choice',false);flip('cabinet-nav',false);flip('switch-cabinet',false);
    setCabinetHeading('Вхід до кабінетів','Кабінет учасника та адміністратора міста. Доступ визначається після входу.','login');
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
    if(!res.ok){
      const err=new Error('HTTP_ERROR');err.status=res.status;
      // Only known intake error codes are shown. Never expose raw database errors.
      if(rpc&&/\/admin_(review_application|connect_application|create_application_link|revoke_application_link)$/.test(path)){
        try{const body=await res.json();if(typeof body.message==='string'&&/^VA_INTAKE_[A-Z_]+$/.test(body.message))err.intakeCode=body.message;}catch{}
      }
      throw err;
    }
    if(res.status===204)return null;
    const text=await res.text();
    return text?JSON.parse(text):null;
  }
  function rpc(name,params={}){
    if(!token||Date.now()>=expires)throw Error('EXPIRED');
    if(!['my_context','list_revisions','workspace_options','save_draft','submit_revision','review_revision','publish_revision','withdraw_publication','public_catalog','admin_directory','admin_save_organization','admin_save_organization_v2','admin_save_venue','admin_set_member','admin_set_public_visibility','admin_create_application_link','admin_revoke_application_link','admin_applications','admin_review_application','admin_connect_application'].includes(name))throw Error('NOT_ALLOWED');
    return request('/rest/v1/rpc/'+name,params,token,true);
  }
  function safeError(err, phase){
    if(err.message==='EXPIRED')return 'Сеанс завершився. Увійдіть повторно.';
    if(err.status===401||err.status===403)return phase==='login'?'Вхід відхилено. Перевірте проєкт, ключ та облікові дані.':'Сервер відхилив доступ (HTTP '+err.status+').';
    if(err.status===400&&phase==='login')return 'Вхід не виконано (HTTP 400). Перевірте email, пароль і стан користувача.';
    if(err.status)return 'Запит не виконано (HTTP '+err.status+').';
    return 'Не вдалося отримати відповідь. Перевірте підключення до Інтернету та налаштування проєкту.';
  }
  function setCabinetHeading(title,description,kind){
    msg('cabinet-title',title);msg('cabinet-description',description);
    msg('cabinet-bar',kind==='city'?'VA · Міське управління':kind==='participant'?'VA · Кабінет учасника':'VA · Особистий вхід');
    document.body.dataset.cabinet=kind;
    document.title=title+' — VA Культурний простір';
  }
  function clearActiveWorkspace(){
    activeWorkspace=null;flip('read-panel',false);flip('cabinet-nav',false);flip('switch-cabinet',false);
    $('revision-list').replaceChildren();msg('read-message','');resetWorkspace();
    $('nav-events').hidden=true;$('nav-intake').hidden=true;$('nav-directory').hidden=true;$('nav-catalog').hidden=true;
  }
  function showWorkspaceChoice(){
    clearActiveWorkspace();
    setCabinetHeading('Мої кабінети','Оберіть робочий простір, до якого вам надано доступ.','login');
    flip('cabinet-choice',true);$('roles').replaceChildren();
    for(const w of workspaces){
      const card=make('article',undefined,'cabinet-card');
      card.dataset.kind=w.kind;
      card.append(make('h3',w.title),make('p',w.subtitle,'role-detail'),
        button('Відкрити кабінет',()=>activateWorkspace(w),'action'));
      $('roles').append(card);
    }
  }
  async function activateWorkspace(w){
    if(workspaceLoading||busy||intakeBusy||!workspaces.includes(w))return;
    const g=++generation;clearActiveWorkspace();workspaceLoading=true;activeWorkspace=w;
    rights={organizations:w.kind==='participant'?[w.record]:[],staff:w.kind==='city'?[w.record]:[]};
    flip('cabinet-choice',false);flip('switch-cabinet',workspaces.length>1);
    setCabinetHeading(w.title,w.subtitle,w.kind);
    msg('events-heading',w.kind==='city'?'Події міста та модерація':'Мої події');
    flip('read-panel',true);flip('editor-panel',writableOrgs().length>0);flip('catalog-panel',isModerator());
    flip('nav-events',true);flip('nav-catalog',isModerator());
    if(isAdmin()){
      flip('admin-directory-panel',true);flip('intake-panel',true);
      flip('nav-intake',true);flip('nav-directory',true);
    }
    flip('cabinet-nav',true);
    try{
      await loadWorkspace();
      if(g===generation&&isAdmin()){await loadDirectory();if(g===generation)await loadIntake();}
    }finally{
      if(g===generation){workspaceLoading=false;$('refresh-context').disabled=false;}
    }
  }
  $('switch-cabinet').addEventListener('click',()=>{
    if(workspaceLoading||busy||intakeBusy)return;
    generation++;showWorkspaceChoice();window.scrollTo({top:0,behavior:'smooth'});
  });
  async function context(){
    if(workspaceLoading||busy||intakeBusy)return;
    const g=++generation;clearView();workspaceLoading=true;
    $('refresh-context').disabled=true;msg('identity',email||'');msg('context-message','Сервер перевіряє призначені права…');
    try{
      const data=await rpc('my_context');if(g!==generation)return;
      if(!data||!Array.isArray(data.organizations)||!Array.isArray(data.city_staff))throw Error('BAD_RESPONSE');
      const organizations=data.organizations,staff=data.city_staff;
      workspaces=[
        ...staff.filter(r=>r.city_id==='kr'&&['admin','moderator'].includes(r.role)).map(r=>({kind:'city',record:r,title:roleNames[r.role]+' — Кривий Ріг',subtitle:r.role==='admin'?'Заявки, учасники простору, модерація та публікація подій.':'Модерація та перевірка подій міста.'})),
        ...organizations.filter(r=>r.city_id==='kr'&&['owner','editor','viewer'].includes(r.role)).map(r=>({kind:'participant',record:r,title:'Кабінет учасника',subtitle:String(r.name??'Організація')+' · '+roleNames[r.role]}))
      ];
      if(!workspaces.length){
        setCabinetHeading('Доступ очікує підключення','Для цього облікового запису ще немає активного кабінету.','login');
        msg('context-message','Авторизація працює. Активних організацій та міських ролей не призначено. Доступ до робочих операцій закритий.');return;
      }
      msg('context-message','Доступ підтверджено сервером.');
      workspaceLoading=false;
      if(workspaces.length===1){await activateWorkspace(workspaces[0]);return;}
      showWorkspaceChoice();
    }catch(err){if(g!==generation)return;msg('context-message','Вхід успішний, але перевірка прав API не пройшла. '+safeError(err,'rpc'));}
    finally{if(g===generation){workspaceLoading=false;$('refresh-context').disabled=false;}}
  }
  $('login-form').addEventListener('submit',async ev=>{
    ev.preventDefault();if(!config||$('sign-in').disabled)return;
    const g=++generation,connection=config, account=$('email').value.trim(), pwd=$('password').value;
    $('password').value='';$('sign-in').disabled=true;msg('login-message','Виконується вхід…');
    try{
      const data=await request('/auth/v1/token?grant_type=password',{email:account,password:pwd},null,false,connection);
      if(g!==generation)return;
      if(!data||typeof data.access_token!=='string'||!data.access_token||!Number.isFinite(Number(data.expires_in))||Number(data.expires_in)<=0)throw Error('BAD_RESPONSE');
      token=data.access_token;expires=Date.now()+Number(data.expires_in)*1000;email=account;
      expiryTimer=setTimeout(()=>clearSession('Строк сеансу закінчився. Увійдіть повторно.'),Math.min(Number(data.expires_in)*1000,2147483647));
      flip('login-panel',false);flip('session-panel',true);
      msg('login-message','');await context();
    }catch(err){if(g===generation)msg('login-message',safeError(err,'login'));}
    finally{$('sign-in').disabled=false;}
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
    rights=null;options=null;selectedDraft=null;selectedReview=null;busy=false;resetDirectory();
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
  async function visibilityAction(kind,record,show){
    if(busy||!isAdmin())return;
    const id=kind==='event'?record.event_id:record.id;
    const noun=kind==='organization'?'профіль учасника':kind==='venue'?'картку майданчика':'подію';
    const question=show?'Дозволити публічний показ «'+(record.name||record.title)+'»? Перевірте, що дані призначені для відкритого доступу.':'Приховати '+noun+' з публічного сайту?'+(kind==='organization'||kind==='venue'?' Пов’язані події також не відображатимуться.':'');
    if(!confirm(question))return;
    const target=kind==='event'?'read-message':'directory-message';
    const success=show?'Дозвіл на публічний показ надано.':'Публічний показ вимкнено.';
    if(await mutation('admin_set_public_visibility',{p_city:'kr',p_kind:kind,p_id:id,p_public:show},target,success)){
      closeReview();
      if(kind!=='event')await loadDirectory(success);
      await loadWorkspace(kind==='event'?success:'');
    }
  }
  function visibilityButton(kind,record){
    return button(record.is_public?'Приховати з сайту':'Дозволити показ на сайті',()=>visibilityAction(kind,record,!record.is_public),'action secondary');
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
      node.append(make('strong',r.title),make('p',(statusNames[r.status]||r.status)+(r.published?' · Опубліковано в пілоті':'')+(r.is_public?' · Дозволено показ на сайті':'')+' · Версія '+r.revision_no,'meta'),
        make('p',(venue?.name||'Майданчик')+' · '+r.genre,'meta'),make('p',r.description,'revision-details'));
      if(r.last_return_note)node.append(make('p','Коментар: '+r.last_return_note,'review-banner'));
      for(const s of r.sessions||[])node.append(make('p',dateLabel(s.starts_at)+' · '+s.duration_minutes+' хв · '+(kinds[s.participation_kind]||s.participation_kind)+(s.action_url?' · '+(s.action_verified?'Посилання підтверджено':'Посилання не перевірено'):'') ,'meta'));
      const actions=make('div',undefined,'hero-actions');
      if(canEdit(r)&&['draft','returned'].includes(r.status)){
        actions.append(button('Редагувати',()=>openDraft(r)),button('На модерацію',()=>submitRevision(r),'action'));
      }
      if(canEdit(r)&&['approved','withdrawn'].includes(r.status))actions.append(button('Нова версія',()=>openDraft(r,true)));
      if(isModerator()&&(r.status==='submitted'||r.status==='approved'||r.published))actions.append(button('Рішення модератора',()=>openReview(r),'action'));
      if(isAdmin()&&r.published&&r.status==='approved'&&typeof r.is_public==='boolean'){
        actions.append(visibilityButton('event',r));
        if(!r.is_public)node.append(make('p','Для публічного показу спочатку відкрийте профіль організатора і майданчик.','meta'));
      }
      if(actions.children.length)node.append(actions);$('revision-list').append(node);
    }
  }
  async function loadWorkspace(success=''){
    if(busy||!rights)return;
    const g=generation;$('load-revisions').disabled=true;$('refresh-context').disabled=true;msg('read-message','Завантаження…');
    try{
      const opt=await rpc('workspace_options',{p_city:'kr'});if(g!==generation)return;
      let data=[],offset=0,more=false;
      while(true){
        const page=await rpc('list_revisions',{p_city:'kr',p_limit:50,p_offset:offset});
        if(g!==generation)return;
        if(!Array.isArray(page))throw Error('BAD_RESPONSE');
        data.push(...(activeWorkspace?.kind==='participant'?page.filter(r=>r.organization_id===activeWorkspace.record.id):page));
        more=page.length===50;
        if(!more||data.length>=50||activeWorkspace?.kind!=='participant'||offset>=950)break;
        offset+=50;
      }
      data=data.slice(0,50);
      if(!opt||!Array.isArray(opt.venues)||!Array.isArray(opt.districts))throw Error('BAD_RESPONSE');
      options=opt;
      $('new-event').disabled=!options.venues.length;
      renderRevisions(data);
      msg('read-message',(typeof success==='string'&&success?success+' ':'')+(data.length?'Записів: '+data.length+(more?' (перегляд обмежено першими результатами).':'.'):(more?'У завантаженій частині списку подій цього учасника немає.':'Доступних подій поки немає.'))+(!options.venues.length?' Активних майданчиків поки немає.':''));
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
    clearSession('Локальний сеанс завершено.');$('email').value='';$('sign-in').disabled=true;
    try{if(access&&connection)await request('/auth/v1/logout?scope=local',{},access,false,connection);}
    catch{msg('login-message','Локальний токен видалено. Серверне завершення сеансу не підтверджено.');}
    finally{$('sign-in').disabled=false;}
  });
  const groupLabels={culture:'Культурні установи',education:'Мистецька освіта',creative:'Творчі учасники',professional:'Професійні послуги',media:'Медіа та спільноти'};
  const orgStatuses={pending:'Очікує підтвердження',active:'Активна',suspended:'Призупинена'};
  const isAdmin=()=>!!rights?.staff.some(s=>s.city_id==='kr'&&s.role==='admin');
  function resetDirectory(){
    resetIntake();directory=null;directoryOffset=0;orgEdit=null;venueEdit=null;memberOrg=null;
    flip('admin-directory-panel',false);
    for(const id of ['organization-form','venue-form','member-form']){flip(id,false);$(id).reset();}
    $('directory-list').replaceChildren();$('organization-types').replaceChildren();$('organization-styles').replaceChildren();$('directory-search').value='';
    for(const id of ['directory-message','organization-message','venue-message','member-message'])msg(id,'');
    $('directory-refresh').disabled=false;$('organization-new').disabled=true;$('directory-prev').disabled=true;$('directory-next').disabled=true;
  }
  function closeDirectoryForms(){
    orgEdit=null;venueEdit=null;memberOrg=null;
    for(const id of ['organization-form','venue-form','member-form'])flip(id,false);
  }
  function openOrganization(org=null){
    if(busy||!isAdmin()||!directory)return;
    closeDirectoryForms();orgEdit=org?.id||null;$('organization-form').reset();
    msg('organization-heading',org?'Редагування організації':'Нова організація');$('organization-name').value=org?.name||'';$('organization-status').value=org?.status||'pending';
    $('organization-types').replaceChildren();let group=null;
    for(const t of directory.types){
      if(group!==t.group_code){group=t.group_code;$('organization-types').append(make('h4',groupLabels[group]||group));}
      const label=make('label'),check=make('input');check.type='checkbox';check.value=t.code;check.checked=org?.types?.includes(t.code)||false;
      label.append(check,make('span',t.name));$('organization-types').append(label);
    }
    $('organization-styles').replaceChildren();
    for(const style of (directory.music_styles||[])){
      const label=make('label'),check=make('input');check.type='checkbox';check.value=style.code;check.checked=org?.music_styles?.includes(style.code)||false;
      label.append(check,make('span',style.name));$('organization-styles').append(label);
    }
    msg('organization-message','');flip('organization-form',true);$('organization-form').scrollIntoView({block:'start',behavior:'smooth'});
  }
  function openVenue(org,v=null){
    if(busy||!isAdmin()||!directory)return;
    closeDirectoryForms();venueEdit={org:org.id,id:v?.id||null};$('venue-form').reset();
    msg('venue-heading',v?'Редагування майданчика':'Новий майданчик');msg('venue-org',org.name);
    setOptions($('venue-district'),directory.districts.map(d=>[d.code,d.name]));setOptions($('venue-type'),directory.venue_types.map(t=>[t.code,t.name]));
    $('venue-name').value=v?.name||'';$('venue-address').value=v?.address||'';$('venue-status').value=v?.status||'pending';
    if(v){$('venue-district').value=v.district_code;$('venue-type').value=v.type_code;}
    msg('venue-message','');flip('venue-form',true);$('venue-form').scrollIntoView({block:'start',behavior:'smooth'});
  }
  function openMember(org,m=null){
    if(busy||!isAdmin()||!directory)return;
    closeDirectoryForms();memberOrg=org.id;$('member-form').reset();msg('member-org',org.name);
    $('member-email').value=m?.email||'';$('member-uid').value=m?.user_id||'';$('member-role').value=m?.role||'editor';
    msg('member-message','');flip('member-form',true);$('member-form').scrollIntoView({block:'start',behavior:'smooth'});
  }
  function renderDirectory(){
    $('directory-list').replaceChildren();if(!directory)return;
    const search=$('directory-search').value.trim().toLocaleLowerCase('uk');
    for(const o of directory.organizations){
      const names=o.types.map(t=>directory.types.find(x=>x.code===t)?.name||t);
      const musicNames=(o.music_styles||[]).map(t=>directory.music_styles?.find(x=>x.code===t)?.name||t);
      if(search&&!(o.name+' '+names.join(' ')+' '+musicNames.join(' ')).toLocaleLowerCase('uk').includes(search))continue;
      const node=make('article');node.append(make('strong',o.name),make('p',(orgStatuses[o.status]||o.status)+' · '+(names.join(' · ')||'Напрями ще не задані'),'meta'));
      if(musicNames.length)node.append(make('p','Музичні стилі: '+musicNames.join(' · '),'meta'));
      if(typeof o.is_public==='boolean')node.append(make('p',o.is_public?'Публічний показ дозволено':'Приховано з публічного каталогу','meta'));
      const bar=make('div',undefined,'hero-actions');
      bar.append(button('Редагувати',()=>openOrganization(o)),button('+ Майданчик',()=>openVenue(o)),button('+ Представник',()=>openMember(o)));
      if(typeof o.is_public==='boolean'&&(o.is_public||(o.status==='active'&&o.types.length)))bar.append(visibilityButton('organization',o));
      node.append(bar);
      node.append(make('p','Майданчики: '+o.venues.length,'meta'));
      for(const v of o.venues){
        const row=make('div',undefined,'directory-row');row.append(make('span',v.name+' · '+(directory.districts.find(x=>x.code===v.district_code)?.name||v.district_code)+' · '+(orgStatuses[v.status]||v.status)+(typeof v.is_public==='boolean'?(v.is_public?' · Дозвіл показу':' · Приховано'):'')),button('Редагувати',()=>openVenue(o,v),'link-button'));
        if(typeof v.is_public==='boolean'&&(v.is_public||(v.status==='active'&&o.is_public)))row.append(visibilityButton('venue',v));
        node.append(row);
      }
      node.append(make('p','Представники: '+o.members.length,'meta'));
      for(const m of o.members){
        const row=make('div',undefined,'directory-row');
        row.append(make('span',(m.email||m.user_id)+' · '+(roleNames[m.role]||m.role)+(m.active?'':' · Неактивний')),button('Змінити',()=>openMember(o,m),'link-button'));
        if(m.active)row.append(button('Вимкнути доступ',async()=>{
          if(!isAdmin()||busy||!confirm('Вимкнути доступ цього представника до організації?'))return;
          if(await mutation('admin_set_member',{p_city:'kr',p_org:o.id,p_user:m.user_id,p_email:null,p_role:m.role,p_active:false},'directory-message','Доступ вимкнено.'))await loadDirectory('Доступ вимкнено.');
        },'link-button'));
        node.append(row);
      }
      $('directory-list').append(node);
    }
    if(!$('directory-list').children.length)$('directory-list').append(make('p','Організацій за цими параметрами немає.','meta'));
  }
  async function loadDirectory(success=''){
    if(busy||!isAdmin())return;
    const g=generation;$('directory-refresh').disabled=true;$('organization-new').disabled=true;msg('directory-message','Завантаження учасників…');
    try{
      const data=await rpc('admin_directory',{p_city:'kr',p_limit:100,p_offset:directoryOffset});
      if(g!==generation)return;
      if(!data||!Array.isArray(data.organizations)||!Array.isArray(data.types)||!Array.isArray(data.districts)||!Array.isArray(data.venue_types))throw Error('BAD_RESPONSE');
      directory=data;renderDirectory();$('organization-new').disabled=false;
      $('directory-prev').disabled=directoryOffset===0;$('directory-next').disabled=directoryOffset+data.organizations.length>=Number(data.total);
      msg('directory-message',(typeof success==='string'&&success?success+' ':'')+'Організацій: '+data.total+'.');
    }catch(err){if(g===generation){directory=null;$('directory-list').replaceChildren();closeDirectoryForms();msg('directory-message','Довідник недоступний. Перевірте міграції 005–007. '+safeError(err,'rpc'));}}
    finally{if(g===generation)$('directory-refresh').disabled=false;}
  }
  $('directory-refresh').addEventListener('click',loadDirectory);
  $('directory-search').addEventListener('input',renderDirectory);
  $('directory-prev').addEventListener('click',()=>{if(!busy&&directoryOffset>0){directoryOffset=Math.max(0,directoryOffset-100);closeDirectoryForms();loadDirectory();}});
  $('directory-next').addEventListener('click',()=>{if(!busy&&directory&&directoryOffset+100<Number(directory.total)){directoryOffset+=100;closeDirectoryForms();loadDirectory();}});
  $('organization-new').addEventListener('click',()=>openOrganization());
  for(const id of ['organization','venue','member'])$(id+'-cancel').addEventListener('click',()=>{if(!busy)closeDirectoryForms();});
  $('organization-form').addEventListener('submit',async ev=>{
    ev.preventDefault();if(busy||!isAdmin())return;
    const types=[...$('organization-types').querySelectorAll('input:checked')].map(x=>x.value);
    const styles=[...$('organization-styles').querySelectorAll('input:checked')].map(x=>x.value);
    if(types.length<1||types.length>10){msg('organization-message','Оберіть від 1 до 10 напрямів.');return;}
    if(await mutation('admin_save_organization_v2',{p_city:'kr',p_org:orgEdit,p_name:$('organization-name').value.trim(),p_types:types,p_status:$('organization-status').value,p_music_styles:styles},'organization-message','Організацію збережено.')){closeDirectoryForms();directoryOffset=0;await loadDirectory('Організацію збережено.');await loadWorkspace();}
  });
  $('venue-form').addEventListener('submit',async ev=>{
    ev.preventDefault();if(busy||!isAdmin()||!venueEdit)return;
    if(await mutation('admin_save_venue',{p_city:'kr',p_org:venueEdit.org,p_venue:venueEdit.id,p_name:$('venue-name').value.trim(),p_district:$('venue-district').value,p_type:$('venue-type').value,p_address:$('venue-address').value.trim(),p_status:$('venue-status').value},'venue-message','Майданчик збережено.')){closeDirectoryForms();await loadDirectory('Майданчик збережено.');await loadWorkspace();}
  });
  $('member-form').addEventListener('submit',async ev=>{
    ev.preventDefault();if(busy||!isAdmin()||!memberOrg)return;
    if(await mutation('admin_set_member',{p_city:'kr',p_org:memberOrg,p_user:$('member-uid').value.trim(),p_email:$('member-email').value.trim(),p_role:$('member-role').value,p_active:true},'member-message','Доступ призначено.')){closeDirectoryForms();await loadDirectory('Доступ призначено.');}
  });
  // Intake administration. Private contact data is rendered as text and
  // cleared on sign-out or context change. No Auth credentials are created here.
  let intake=null,intakeOffset=0,intakeBusy=false,flowId=null,flowSnapshot=null;
  const intakeLabels={pending:'Очікує розгляду',approved:'Схвалено · очікує доступу',rejected:'Відхилено',connected:'Підключено'};
  const cooperationNames={free:'Безоплатні події',va_tickets:'Продаж квитків VA',external_tickets:'Інший квитковий оператор',professional:'Професійні послуги',consultation:'Консультація'};
  const localDateTime=x=>new Intl.DateTimeFormat('uk-UA',{timeZone:'Europe/Kyiv',dateStyle:'medium',timeStyle:'short'}).format(new Date(x));
  function resetIntake(){
    intake=null;intakeOffset=0;intakeBusy=false;flowId=null;flowSnapshot=null;flip('intake-panel',false);$('intake-create-details').open=false;flip('intake-link-result',false);
    $('intake-link').value='';$('intake-link-form').reset();$('intake-status').value='pending';
    $('intake-list').replaceChildren();$('intake-invites').replaceChildren();msg('intake-message','');
    for(const id of ['intake-refresh','intake-create','intake-prev','intake-next','intake-status'])$(id).disabled=false;
    syncIntakeSteps();
  }
  const intakeErrors={
    VA_INTAKE_ORGANIZATION_EXISTS:'Організація вже існує. Оберіть її у списку, замість створення нової.',
    VA_INTAKE_ACCOUNT_UNAVAILABLE:'Цей акаунт уже має несумісну роль (зокрема міську адміністрацію або інший контур VA). Потрібен окремий обліковий запис представника.',
    VA_INTAKE_MEMBER_DISABLED:'Доступ цього представника раніше вимкнено. Перевірте права в картці учасника.',
    VA_INTAKE_NOT_PENDING:'Заявку вже розглянуто. Оновіть список.',
    VA_INTAKE_NOT_APPROVED:'Заявка змінила статус. Оновіть список.',
    VA_INTAKE_ORGANIZATION_UNAVAILABLE:'Організація недоступна. Перевірте її статус.',
    VA_INTAKE_INVALID:'Перевірте заповнені поля.'
  };
  function syncIntakeSteps(){
    const selected=$('intake-create-details').open?'invite':$('intake-status').value;
    for(const step of ['invite','pending','approved','connected']){
      const node=$('intake-step-'+step);
      node.setAttribute('aria-pressed',String(step===selected));
    }
  }
  function chooseIntakeStage(stage){
    if(intakeBusy||busy||!isAdmin())return;
    flowId=null;flowSnapshot=null;
    $('intake-create-details').open=stage==='invite';
    if(stage==='invite'){syncIntakeSteps();$('intake-label').focus();return;}
    $('intake-status').value=stage;intakeOffset=0;syncIntakeSteps();loadIntake();
  }
  function advanceApplication(a,status,extra={}){
    flowId=a.id;
    flowSnapshot={...a,...extra,status};
    $('intake-create-details').open=false;
    $('intake-status').value=status;intakeOffset=0;
    syncIntakeSteps();
    if(intake){intake.applications=[flowSnapshot,...intake.applications.filter(x=>x.id!==a.id&&x.status===status)];renderIntake();}
  }
  async function intakeAction(name,args,success,after,localStatus=null){
    if(intakeBusy||busy||!isAdmin())return;
    const g=generation;intakeBusy=true;$('intake-status').disabled=true;$('intake-create').disabled=true;msg('intake-message','Виконується запит…');
    if(localStatus)localStatus.textContent='Виконується запит…';
    try{
      const r=await rpc(name,{p_city:'kr',...args});if(g!==generation)return;
      if(after&&await after(r)===false)return;if(g!==generation)return;
      msg('intake-message',success);await loadIntake(success,true);
    }catch(err){if(g===generation){
      const message=intakeErrors[err.intakeCode]||'Операцію не виконано. '+safeError(err,'rpc')+' Оновіть заявки перед повторною спробою.';
      msg('intake-message',message);if(localStatus)localStatus.textContent=message;
    }}
    finally{if(g===generation){intakeBusy=false;$('intake-status').disabled=false;$('intake-create').disabled=false;}}
  }
  function renderIntake(){
    $('intake-invites').replaceChildren();$('intake-list').replaceChildren();if(!intake)return;
    for(const inv of intake.invites){
      const card=make('article',undefined,'directory-card');
      const inactive=!!inv.revoked_at||Date.parse(inv.expires_at)<=Date.now()||Number(inv.used_count)>=Number(inv.max_requests);
      card.append(make('h3',inv.label),make('p',inv.used_count+' / '+inv.max_requests+' заявок · до '+localDateTime(inv.expires_at)+(inv.revoked_at?' · Закрито':inactive?' · Неактивне':' · Активне'),'meta'));
      if(!inactive)card.append(button('Закрити посилання',()=>{if(confirm('Закрити це запрошення для нових заявок?'))intakeAction('admin_revoke_application_link',{p_id:inv.id},'Посилання закрито.');},'action secondary'));
      $('intake-invites').append(card);
    }
    if(!intake.invites.length)$('intake-invites').append(make('p','Запрошень ще немає.','meta'));
    let rows=intake.applications;
    if(flowId){
      const actual=rows.find(x=>x.id===flowId);
      if(actual){flowSnapshot=actual;rows=[actual,...rows.filter(x=>x.id!==flowId)];}
      else if(flowSnapshot&&flowSnapshot.status===$('intake-status').value){rows=[flowSnapshot,...rows];}
    }
    for(const a of rows){
      const card=make('article',undefined,'directory-card intake-card'),typeNames=a.types.map(t=>directory?.types.find(x=>x.code===t)?.name||t);
      if(a.id===flowId)card.className+=' intake-current';
      const headline=make('div',undefined,'intake-card-heading');
      headline.append(make('h3',a.organization_name),make('p',intakeLabels[a.status]+' · '+localDateTime(a.created_at),'meta'));
      card.append(headline,make('p',typeNames.join(' · ')),make('p',cooperationNames[a.cooperation]||a.cooperation),
        make('p',a.representative_name+' · '+a.position,'meta'),make('p',a.email,'intake-email'));
      if(a.website)card.append(make('p',a.website,'meta'));if(a.notes)card.append(make('p',a.notes));
      if(a.review_note)card.append(make('p','Рішення: '+a.review_note,'meta'));
      const status=make('p','','intake-local-status');status.setAttribute('role','status');
      if(a.status==='pending'){
        const label=make('label','Організація','field'),select=make('select');
        const orgs=(directory?.organizations||[]).filter(o=>o.status==='active');
        setOptions(select,[['','Створити нову організацію (приховану)'],...orgs.map(o=>[o.id,o.name])]);
        const matches=orgs.filter(o=>o.name.trim().toLocaleLowerCase('uk')===a.organization_name.trim().toLocaleLowerCase('uk'));
        if(matches.length===1)select.value=matches[0].id;
        label.append(select);card.append(label);
        if(matches.length===1)card.append(make('p','Знайдено організацію з такою назвою. Перевірте, чи це той самий учасник.','meta'));
        const note=make('textarea');note.maxLength=1000;note.rows=2;note.placeholder='Коментар адміністратора (для відхилення — обов’язково)';note.setAttribute('aria-label','Коментар адміністратора');card.append(note);
        const buttons=make('div',undefined,'hero-actions');
        buttons.append(button('Схвалити та перейти до доступу →',()=>{
          if(!confirm('Підтверджуєте, що перевірили представника та організацію? Публічний доступ не відкривається.'))return;
          intakeAction('admin_review_application',{p_id:a.id,p_decision:'approve',p_note:note.value.trim()||null,p_existing_org:select.value||null},'Заявку схвалено. Надайте доступ представнику.',async r=>{
            if(r?.status!=='approved'||typeof r.organization_id!=='string')throw Error('BAD_RESPONSE');
            advanceApplication(a,'approved',{organization_id:r.organization_id,review_note:note.value.trim()||null});
            directoryOffset=0;await loadDirectory();return true;
          },status);
        },'action'),button('Відхилити',()=>{
          if(!note.value.trim()){status.textContent='Вкажіть причину відхилення.';return;}
          if(confirm('Відхилити цю заявку?'))intakeAction('admin_review_application',{p_id:a.id,p_decision:'reject',p_note:note.value.trim(),p_existing_org:null},'Заявку відхилено.',r=>{
            if(r?.status!=='rejected')throw Error('BAD_RESPONSE');advanceApplication(a,'rejected',{review_note:note.value.trim()});return true;
          },status);
        },'action secondary'));
        card.append(buttons);
      }else if(a.status==='approved'){
        if(String(a.email).trim().toLowerCase()===String(email).trim().toLowerCase()){
          card.append(make('p','Це email поточного адміністратора міста. Для представника потрібен окремий акаунт. Доступ адміністратора не змінено.','intake-warning'));
        }else{
          card.append(make('p','Підключіть окремий підтверджений акаунт за вказаним email. Якщо акаунт ще не створено, підготуйте його в Auth.','meta'));
          card.append(button('Підключити акаунт →',()=>{
            if(!confirm('Призначити доступ редактора підтвердженому акаунту '+a.email+'?'))return;
            intakeAction('admin_connect_application',{p_id:a.id},'Представника підключено.',async r=>{
              if(r?.status==='account_required'){
                const m='Обліковий запис ще не підтверджено або не створено. Після його підготовки повторіть цей крок.';
                msg('intake-message',m);status.textContent=m;return false;
              }
              if(r?.status!=='connected')throw Error('BAD_RESPONSE');
              advanceApplication(a,'connected');await loadDirectory();return true;
            },status);
          },'action'));
        }
      }else if(a.status==='connected'){
        card.append(make('p','Готово. Представник може увійти до кабінету зі своїм email та паролем. Публікація профілю — окремий дозвіл.','intake-success'));
        card.append(button('До нових заявок',()=>chooseIntakeStage('pending'),'action secondary'));
      }
      card.append(status);$('intake-list').append(card);
    }
    if(!rows.length)$('intake-list').append(make('p','Заявок за цим статусом немає.','meta'));
    $('intake-prev').disabled=intakeOffset===0;$('intake-next').disabled=intakeOffset+intake.applications.length>=Number(intake.total);
  }
  async function loadIntake(success='',internal=false){
    if(!isAdmin()||(!internal&&intakeBusy))return;
    const g=generation;if(!internal)intakeBusy=true;$('intake-refresh').disabled=true;$('intake-status').disabled=true;
    try{
      const data=await rpc('admin_applications',{p_city:'kr',p_status:$('intake-status').value,p_limit:50,p_offset:intakeOffset});
      if(g!==generation)return;if(!data||!Array.isArray(data.applications)||!Array.isArray(data.invites))throw Error('BAD_RESPONSE');
      intake=data;renderIntake();syncIntakeSteps();if(flowId&&internal)$('intake-list').children[0]?.scrollIntoView({block:'nearest',behavior:'smooth'});msg('intake-message',(typeof success==='string'&&success?success+' ':'')+'Заявок: '+data.total+'.');
    }catch(err){if(g===generation){intake=null;$('intake-list').replaceChildren();$('intake-invites').replaceChildren();msg('intake-message','Черга недоступна. Перевірте міграцію 008. '+safeError(err,'rpc'));}}
    finally{if(g===generation){if(!internal){intakeBusy=false;$('intake-status').disabled=false;}$('intake-refresh').disabled=false;}}
  }
  $('intake-refresh').addEventListener('click',()=>{if(!intakeBusy){flowId=null;flowSnapshot=null;loadIntake();}});
  $('intake-status').addEventListener('change',()=>{if(!intakeBusy){flowId=null;flowSnapshot=null;intakeOffset=0;$('intake-create-details').open=false;syncIntakeSteps();loadIntake();}});
  for(const step of ['invite','pending','approved','connected'])$('intake-step-'+step).addEventListener('click',()=>chooseIntakeStage(step));
  $('intake-create-details').addEventListener('toggle',syncIntakeSteps);
  $('intake-to-applications').addEventListener('click',()=>{chooseIntakeStage('pending');$('intake-queue').scrollIntoView({block:'start',behavior:'smooth'});});
  $('intake-prev').addEventListener('click',()=>{if(!intakeBusy&&intakeOffset){flowId=null;flowSnapshot=null;intakeOffset=Math.max(0,intakeOffset-50);loadIntake();}});
  $('intake-next').addEventListener('click',()=>{if(!intakeBusy&&intake&&intakeOffset+50<Number(intake.total)){flowId=null;flowSnapshot=null;intakeOffset+=50;loadIntake();}});
  $('intake-link-form').addEventListener('submit',ev=>{
    ev.preventDefault();if(intakeBusy||!isAdmin())return;
    intakeAction('admin_create_application_link',{p_label:$('intake-label').value.trim(),p_max:Number($('intake-limit').value),p_days:Number($('intake-days').value)},'Посилання створено.',r=>{
      if(!r||typeof r.token!=='string'||!/^[0-9a-f]{64}$/.test(r.token))throw Error('BAD_RESPONSE');
      const url=new URL('../apply/index.html',location.href);url.hash='invite='+r.token;$('intake-link').value=url.href;flip('intake-link-result',true);return true;
    });
  });
  $('intake-copy').addEventListener('click',async()=>{
    const field=$('intake-link');if(!field.value)return;
    try{await navigator.clipboard.writeText(field.value);msg('intake-message','Посилання скопійовано.');}
    catch{field.focus();field.select();msg('intake-message','Скопіюйте виділене посилання (Ctrl+C).');}
  });
  try{
    const c=window.VA_CULTURE_CONFIG;
    if(!c||typeof c.projectUrl!=='string'||typeof c.publishableKey!=='string')throw Error('NO_CONFIG');
    const origin=originFrom(c.projectUrl),key=publicKey(c.publishableKey,origin);
    config=Object.freeze({origin,key});
    msg('login-origin',origin);flip('config-panel',false);flip('login-panel',true);
  }catch{
    config=null;flip('login-panel',false);
    msg('config-message','Технічне підключення ще не налаштовано. Зверніться до адміністратора VA. Не вводьте пароль до інших форм.');
  }
})();
