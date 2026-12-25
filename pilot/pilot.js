(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const entry=document.body.dataset.entry;
  const onlyCity=entry==='city',onlyParticipant=entry==='participant';
  // The city overview is an optional UI enhancement. Participant and old city
  // markup keep their original behavior; no permissions are added here.
  const shopEnabled=!!$('shop-panel');
  const saleEnabled=!!$('sale-panel');
  const eventTermsEnabled=!!$('event-mode');
  const profileEnabled=!!$('profile-panel')&&!!$('nav-profile');
  const cityOverview=onlyCity&&!!$('admin-count-org');
  const cityServiceRoadmap=cityOverview&&!!$('admin-services-planned');
  function cityMetric(id,value,note){
    if(!cityOverview)return;
    const valid=value!==null&&value!==''&&Number.isSafeInteger(Number(value))&&Number(value)>=0;
    msg('admin-count-'+id,valid?String(value):'—');
    msg('admin-'+id+'-note',note);
  }
  const entryTitle=onlyCity?'Кабінет адміністратора':'Кабінет учасника';
  const entryDescription=onlyCity?'Управління заявками, учасниками та подіями Кривого Рогу.':'Увійдіть або подайте заявку на реєстрацію.';
  const EXPECTED_ORIGIN='https://lyvdrqilglqwkmajmbai.supabase.co';
  let config=null, token=null, expires=0, generation=0, expiryTimer=null, email=null;
  let rights=null, options=null, selectedDraft=null, selectedReview=null, busy=false;
  let workspaces=[],activeWorkspace=null,workspaceLoading=false;
  let visitCabinet=null,helpInbox=null;
  let adCabinet=null,adOpenAfterLogin=new URLSearchParams(location.search).get('view')==='announcements';
  let directory=null, directoryOffset=0, orgEdit=null, venueEdit=null, memberOrg=null;
  const roleNames={owner:'Власник організації',editor:'Редактор',viewer:'Перегляд',moderator:'Модератор Простору',admin:'Адміністратор Простору'};
  const statusNames={draft:'Чернетка',returned:'На доопрацюванні',submitted:'На модерації',approved:'Схвалено',withdrawn:'Знято з публікації'};
  const msg=(id,value)=>{$(id).textContent=value;};
  const dialogs=new Map();
  const formIds=new Set(['draft-form','review-panel','organization-form','venue-form','member-form']);
  const flip=(id,visible)=>{
    $(id).hidden=!visible;
    const d=dialogs.get(id);
    if(d){
      if(!visible&&d.open)d.close();
      else if(visible&&formIds.has(id)&&!d.open)openDialog(id);
    }
  };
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
    closeAllDialogs();
    workspaces=[];activeWorkspace=null;workspaceLoading=false;
    $('roles').replaceChildren();$('revision-list').replaceChildren();
    msg('identity','');msg('context-message','');msg('read-message','');flip('read-panel',false);resetWorkspace();
    flip('cabinet-choice',false);flip('cabinet-nav',false);flip('switch-cabinet',false);flip('workspace-switch',false);$('workspace-select').replaceChildren();
    setCabinetHeading(entryTitle,entryDescription,'login');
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
      if(rpc&&/\/admin_(review_application|connect_application|create_application_link|revoke_application_link|resolve_application|request_activation)$/.test(path)){
        try{const body=await res.json();if(typeof body.message==='string'&&/^VA_INTAKE_[A-Z_]+$/.test(body.message))err.intakeCode=body.message;}catch{}
      }
      if(rpc&&/\/(participant_(submit|cancel)_directory|participant_submit_profile_card|participant_submit_venue_card|admin_review_directory)$/.test(path)){
        try{const data=await res.json();if(typeof data.message==='string'&&/^(VA_DIRECTORY_[A-Z_]+|VA019_(URL|IMAGE|INVALID)|VA024_(IMAGE|INVALID))$/.test(data.message))err.directoryCode=data.message;}catch{}
      }
      if(rpc&&/\/(save_draft|submit_revision|review_revision|publish_revision|admin_set_public_visibility|admin_confirm_event_terms|admin_publish_event|admin_record_free_violation|admin_release_free_hold)$/.test(path)){
        try{const data=await res.json();if(typeof data.message==='string'&&/^(VA_EVENT_[A-Z_]+|VA018_POSTER_[A-Z_]+|VA_CULTURE_(?:ACTION_NOT_VERIFIED|FUTURE_SESSION_REQUIRED|VENUE_UNAVAILABLE|NEWER_REVISION_PUBLISHED|BAD_TRANSITION))$/.test(data.message))err.eventCode=data.message;}catch{}
      }
      if(rpc&&/\/announcement_[a-z_]+$/.test(path)){try{const data=await res.json();if(typeof data.message==='string'&&/^VA_AD_[A-Z_]+$/.test(data.message))err.adCode=data.message;}catch{}}
      if(rpc&&/\/sale_[a-z_]+$/.test(path)){try{const data=await res.json();if(typeof data.message==='string'&&/^VA_SALE_[A-Z_]+$/.test(data.message))err.saleCode=data.message;}catch{}}
      if(rpc&&/\/shop_[a-z0-9_]+$/.test(path)){
        try{const data=await res.json();if(typeof data.message==='string'&&/^VA_SHOP_[A-Z_]+$/.test(data.message))err.shopCode=data.message;}catch{}
      }
      throw err;
    }
    if(res.status===204)return null;
    const text=await res.text();
    return text?JSON.parse(text):null;
  }
  function rpc(name,params={}){
    if(!token||Date.now()>=expires)throw Error('EXPIRED');
    if(!['venue_card_read','participant_submit_venue_card','my_context','list_revisions','workspace_options','save_draft','save_draft_with_poster','event_get_poster','submit_revision','review_revision','publish_revision','withdraw_publication','public_catalog','admin_directory','admin_save_organization','admin_save_organization_v2','admin_save_organization_v3','admin_save_venue','admin_set_member','admin_set_public_visibility','admin_create_application_link','admin_revoke_application_link','admin_applications','admin_review_application','admin_connect_application','admin_resolve_application','admin_request_activation','participant_profile','participant_card','directory_card_preview','participant_submit_profile_card','participant_submit_directory','participant_cancel_directory','admin_directory_changes','admin_review_directory','admin_confirm_event_terms','admin_publish_event','admin_record_free_violation','admin_release_free_hold','shop_catalog','shop_admin_catalog','shop_admin_save_service','shop_admin_save_tariff','shop_admin_prepare_orders','shop_create_order_v2','shop_admin_save_discount','shop_orders','shop_admin_orders','shop_cancel_order','sale_submit_request','sale_list_requests','sale_get_poster','sale_review_request','sale_cancel_request','announcement_list','announcement_submit','announcement_withdraw','announcement_moderate','admin_visit_report','admin_help_list','admin_help_reply','admin_help_close'].includes(name))throw Error('NOT_ALLOWED');
    return request('/rest/v1/rpc/'+name,params,token,true);
  }
  function safeError(err, phase){
    if(err.message==='EXPIRED')return 'Сеанс завершився. Увійдіть повторно.';
    if(err.status===401||err.status===403)return phase==='login'?'Вхід відхилено. Перевірте проєкт, ключ та облікові дані.':'Сервер відхилив доступ (HTTP '+err.status+').';
    if(err.status===400&&phase==='login')return 'Не вдалося увійти. Перевірте email та пароль.';
    if(err.status)return 'Запит не виконано (HTTP '+err.status+').';
    return 'Не вдалося отримати відповідь. Перевірте підключення до Інтернету та налаштування проєкту.';
  }
  function setCabinetHeading(title,description,kind){
    msg('cabinet-title',cityOverview&&kind==='city'?'VA · '+title:title);msg('cabinet-description',description);
    msg('cabinet-bar',kind==='city'?'VA · Управління Простором':kind==='participant'?'VA · Кабінет учасника':'VA · '+entryTitle);
    document.body.dataset.cabinet=kind;
    document.title=title+' — VA Культурний простір';
  }
  function clearActiveWorkspace(){
    closeAllDialogs();
    activeWorkspace=null;flip('read-panel',false);flip('cabinet-nav',false);flip('switch-cabinet',false);flip('workspace-switch',false);$('workspace-select').replaceChildren();
    $('revision-list').replaceChildren();msg('read-message','');resetWorkspace();
    for(const id of ['nav-events','nav-intake','nav-directory','nav-catalog','nav-new-organization','nav-new-event'])flip(id,false);
  }
  async function activateWorkspace(w){
    if(workspaceLoading||busy||intakeBusy||!workspaces.includes(w)||w.kind!==entry)return;
    const g=++generation;clearActiveWorkspace();workspaceLoading=true;activeWorkspace=w;
    rights={organizations:w.kind==='participant'?[w.record]:[],staff:w.kind==='city'?[w.record]:[]};
    flip('cabinet-choice',false);flip('switch-cabinet',false);
    setOptions($('workspace-select'),workspaces.map((item,index)=>[String(index),item.kind==='city'?item.title:item.subtitle]));
    $('workspace-select').value=String(workspaces.indexOf(w));
    $('workspace-select').disabled=true;
    flip('workspace-switch',workspaces.length>1);
    setCabinetHeading(w.title,w.subtitle,w.kind);
    msg('events-heading',w.kind==='city'?'Події Простору та модерація':'Мої події');
    msg('nav-events-title',w.kind==='city'?'Події та модерація':'Мої події');
    msg('nav-events-note',w.kind==='city'?'Розгляд, публікація, зняття з показу':writableOrgs().length?'Створити, редагувати, подати на модерацію':'Переглянути події');
    flip('read-panel',true);flip('editor-panel',writableOrgs().length>0);flip('catalog-panel',isModerator());
    flip('nav-events',true);flip('nav-catalog',isModerator());flip('nav-new-event',writableOrgs().length>0);$('nav-new-event').disabled=true;
    if(isAdmin()){
      if(cityOverview){flip('admin-queue-cards',true);flip('admin-org-card',true);}
      if(cityServiceRoadmap)flip('admin-services-planned',true);
      flip('admin-directory-panel',true);flip('intake-panel',true);
      flip('nav-intake',true);flip('nav-directory',true);flip('nav-new-organization',true);$('nav-new-organization').disabled=true;
    }
    flip('cabinet-nav',true);
    adCabinet?.sync();visitCabinet?.sync();helpInbox?.sync();
    if(profileEnabled)flip('nav-profile',w.kind==='participant'||isAdmin());
    if(saleEnabled)flip('nav-sale',w.kind==='participant'||isAdmin());
    try{
      await loadWorkspace();
      if(g===generation&&isAdmin()){await Promise.all([loadDirectory(),refreshQueueCounts(),refreshProfileCount(),refreshSaleCount()]);}
    }finally{
      if(g===generation){workspaceLoading=false;$('refresh-context').disabled=false;$('workspace-select').disabled=false;if(adOpenAfterLogin&&w.kind==='participant'&&adCabinet){adOpenAfterLogin=false;adCabinet.open();}}
    }
  }
  $('workspace-select').addEventListener('change',async()=>{
    const select=$('workspace-select'),next=workspaces[Number(select.value)];
    if(workspaceLoading||busy||intakeBusy||!next||next.kind!==entry){select.value=String(workspaces.indexOf(activeWorkspace));return;}
    if(next!==activeWorkspace)await activateWorkspace(next);
  });
  async function context(){
    if(workspaceLoading||busy||intakeBusy)return;
    const previous=activeWorkspace;const g=++generation;clearView();workspaceLoading=true;
    $('refresh-context').disabled=true;msg('identity',email||'');msg('context-message','Сервер перевіряє призначені права…');
    try{
      const data=await rpc('my_context');if(g!==generation)return;
      if(!data||!Array.isArray(data.organizations)||!Array.isArray(data.city_staff))throw Error('BAD_RESPONSE');
      const organizations=data.organizations,staff=data.city_staff;
      workspaces=[
        ...staff.filter(r=>r.city_id==='kr'&&['admin','moderator'].includes(r.role)).map(r=>({kind:'city',record:r,title:roleNames[r.role]+' — Кривий Ріг',subtitle:r.role==='admin'?'Заявки, учасники простору, модерація та публікація подій.':'Модерація та перевірка подій міста.'})),
        ...organizations.filter(r=>r.city_id==='kr'&&['owner','editor','viewer'].includes(r.role)).map(r=>({kind:'participant',record:r,title:String(r.name??'Організація'),subtitle:String(r.name??'Організація')+' · '+roleNames[r.role]}))
      ].filter(w=>w.kind===entry);
      if(!workspaces.length){
        const attempted= email;
        clearSession(onlyCity?'Цей обліковий запис не має прав адміністратора або модератора Простору. Увійдіть як адміністратор або модератор.':'Цей обліковий запис не має активного доступу до організації. Перевірте email або зверніться до адміністратора.');
        $('email').value=attempted||'';return;
      }
      msg('context-message','Доступ підтверджено сервером.');
      workspaceLoading=false;
      // The selected organization is always visible; no intermediate selection page.
      // Restore the current workspace on permission refresh. No role is granted by this UI.
      const preferred=workspaces.find(w=>previous&&w.kind===previous.kind&&w.record.id===previous.record.id&&w.record.role===previous.record.role);
      const first=onlyCity?(workspaces.find(w=>w.record.role==='admin')||workspaces[0]):[...workspaces].sort((a,b)=>a.subtitle.localeCompare(b.subtitle,'uk'))[0];
      await activateWorkspace(preferred||first);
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
    adCabinet?.reset();visitCabinet?.reset();helpInbox?.reset();
    if(cityOverview){
      flip('admin-queue-cards',false);flip('admin-org-card',false);
      if(cityServiceRoadmap)flip('admin-services-planned',false);
      cityMetric('org',null,'У довіднику Простору');cityMetric('venues',null,'Доступні для подій');
    }
    rights=null;options=null;selectedDraft=null;selectedReview=null;busy=false;resetDirectory();resetProfile();resetShop();resetSale();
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
  const eventModeNames={free:'Безоплатна подія',va_sale:'Платна · продаж квитків VA',paid_ad:'Платна · рекламне розміщення'};
  const eventProductionNames={own:'Власна / репертуарна',guest:'Гастрольна / запрошена'};
  const eventErrors={
    VA018_POSTER_FORMAT:'Некоректна афіша. Завантажте PNG або JPEG до 1 МБ.',
    VA018_POSTER_ACTION:'Перевірте дію з афішею.',
    VA_EVENT_TERMS_REQUIRED:'Потрібно заповнити тип події та підтвердити умови. Стару чернетку відкрийте на редагування.',
    VA_EVENT_FREE_CONFLICT:'Безоплатна подія не може передбачати обов’язкову оплату.',
    VA_EVENT_PAID_FIELDS:'Для платної події вкажіть ціну та, за потреби, продавця квитків.',
    VA_EVENT_MODE_CONFLICT:'Умови відвідування не відповідають обраному типу події.',
    VA_EVENT_ADMIN_CONFIRMATION_REQUIRED:'Потрібне підтвердження умов адміністратором Простору.',
    VA_EVENT_CONTRACT_REQUIRED:'Потрібні реквізити укладеного договору. Для безоплатної події договір не зазначається.',
    VA_EVENT_FREE_HOLD:'Безоплатне розміщення організації обмежене. Зверніться до адміністратора.',
    VA_EVENT_REASON_REQUIRED:'Вкажіть обґрунтовану причину (від 5 символів).',
    VA_EVENT_ORGANIZER_UNAVAILABLE:'Організатор неактивний.',
    VA_EVENT_VENUE_NOT_PUBLIC:'Майданчик або його власник не відкриті для публічного показу.',
    VA_CULTURE_FUTURE_SESSION_REQUIRED:'Потрібен майбутній сеанс.',
    VA_CULTURE_VENUE_UNAVAILABLE:'Організатор або майданчик неактивні.',
    VA_CULTURE_NEWER_REVISION_PUBLISHED:'Вже опубліковано новішу версію.',
    VA_CULTURE_BAD_TRANSITION:'Стан змінився. Оновіть список.',
    VA_EVENT_STATUS_CHANGED:'Стан змінився. Оновіть список.',
    VA_CULTURE_ACTION_NOT_VERIFIED:'Потрібне підтверджене посилання або підключений сеанс VA. Внутрішні редактори залишаються у VA.'
  };
  function eventMode(){return $('event-mode')?.value||'';}
  function eventSessionKind(){const mode=eventMode();return mode==='free'?$('event-free-kind').value:mode==='va_sale'?'va_ticket':mode==='paid_ad'?'external':'';}
  function safeEventURL(value){
    try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!!u.hostname&&!/\s/.test(value)?u.href:null;}catch{return null;}
  }
  function eventNewPaidRoute(){return shopEnabled&&['paid_ad','va_sale'].includes(eventMode())&&!selectedDraft?.revision;}
  function updateEventMode(){
    if(!eventTermsEnabled)return;
    const mode=eventMode(),free=mode==='free',paid=mode==='va_sale'||mode==='paid_ad',external=mode==='paid_ad';
    flip('event-free-fields',free);flip('event-poster-fields',free);$('event-poster').disabled=!free;$('event-poster-remove').disabled=!free;flip('event-paid-fields',paid);flip('event-external-fields',external);
    $('event-free-confirm').disabled=!free;$('event-free-confirm').required=free;
    $('event-free-kind').disabled=!free;
    for(const id of ['event-price-from','event-price-to'])$(id).disabled=!paid;
    $('event-price-from').required=paid;
    $('event-seller').disabled=!external;$('event-seller').required=external;
    msg('event-mode-note',free?'Ви самостійно готуєте готову афішу та завантажуєте її на модерацію. Обов’язковий платіж означає платну подію.':mode==='va_sale'?'Потрібен договір на продаж квитків. VA готує готову афішу і квитковий сеанс у власних редакторах.':external?'Потрібен договір реклами. Продаж та розрахунки — не через VA. Оплата в касі або на вході також є платною: зазначте ціну та офіційні умови.':'');
    if(shopEnabled){
      const route=eventNewPaidRoute();flip('event-shop-route',route);flip('event-open-shop',route&&external);if(saleEnabled)flip('event-open-sale',route&&!external);
      if(route){
        flip('event-paid-fields',false);flip('event-external-fields',false);
        msg('event-mode-note',external?'Рекламні послуги обираються за прайсом VA.':'VA готує афішу та квитковий сеанс у власних редакторах за погодженою квотою.');
        $('event-price-from').disabled=true;$('event-price-from').required=false;$('event-price-to').disabled=true;
        $('event-seller').disabled=true;$('event-seller').required=false;
        msg('event-shop-route-note',external?'Для платної події без продажу VA оберіть рекламні послуги та тариф. Ціну квитків VA не встановлює.':'Передайте вихідне зображення, текст та погоджену квоту. Готову афішу й сеанс створює тільки VA; після активації підключеного сеансу афіша відображається в Просторі автоматично.');
      }
      if(!busy)$('save-draft').disabled=route;
    }
    for(const row of $('sessions').children){
      const kind=row.querySelector('[data-field="kind"]'),url=row.querySelector('[data-field="url"]');
      kind.value=eventSessionKind();kind.disabled=true;
      const needsUrl=external&&!eventNewPaidRoute();url.parentElement.hidden=!needsUrl;url.disabled=!needsUrl;url.required=needsUrl;
    }
  }
  function loadEventTerms(r){
    if(!eventTermsEnabled)return;
    const t=r?.terms||{};
    $('event-mode').value=t.placement_mode||'';$('event-production').value=t.production_kind||'';
    $('event-free-kind').value=t.free_kind||'open_entry';
    $('event-price-from').value=t.price_from==null?'':String(t.price_from);$('event-price-to').value=t.price_to==null?'':String(t.price_to);
    $('event-seller').value=t.external_seller||'';$('event-evidence').value=t.evidence_url||'';
    // Require fresh affirmative declarations for every save, including copied versions.
    $('event-organizer-confirm').checked=false;$('event-free-confirm').checked=false;
    updateEventMode();
  }
  function readEventTerms(){
    if(eventNewPaidRoute())throw Error('Оберіть відповідний шлях роботи з платною подією.');
    const mode=eventMode(),production=$('event-production').value,free=mode==='free';
    if(!eventModeNames[mode]||!eventProductionNames[production]||!$('event-organizer-confirm').checked)throw Error('Оберіть тип події та підтвердіть, що ви є фактичним організатором.');
    if(free&&!$('event-free-confirm').checked)throw Error('Підтвердьте відсутність будь-якої обов’язкової оплати.');
    const priceFrom=$('event-price-from').value.trim(),priceTo=$('event-price-to').value.trim(),seller=$('event-seller').value.trim(),evidence=$('event-evidence').value.trim();
    if(!free&&(!priceFrom||!Number.isFinite(Number(priceFrom))||Number(priceFrom)<=0||priceTo&&(!Number.isFinite(Number(priceTo))||Number(priceTo)<Number(priceFrom))))throw Error('Вкажіть коректний діапазон цін.');
    if(mode==='paid_ad'&&seller.length<2)throw Error('Вкажіть продавця квитків.');
    if(evidence&&!safeEventURL(evidence))throw Error('Інформаційне посилання має використовувати HTTPS.');
    return {placement_mode:mode,production_kind:production,organizer_confirmed:true,free_confirmed:free,free_kind:free?$('event-free-kind').value:null,price_from:free?null:priceFrom,price_to:free?null:priceTo||null,external_seller:mode==='paid_ad'?seller:null,evidence_url:evidence||null};
  }
  function renderEventTerms(node,r,detail=false){
    const t=r.terms,add=s=>node.append(make('p',s,'meta'));
    if(r.organization_name)add('Організатор: '+r.organization_name);
    if(r.venue_host_name&&r.venue_host_name!==r.organization_name)add('Власник майданчика: '+r.venue_host_name);
    if(!t){add('Умови розміщення не визначені (попередня версія).');return;}
    add((eventModeNames[t.placement_mode]||t.placement_mode)+' · '+(eventProductionNames[t.production_kind]||t.production_kind));
    if(t.placement_mode==='free')add('Організатор підтвердив відсутність обов’язкової оплати.');
    else{
      add('Ціна: '+t.price_from+(String(t.price_to)!==String(t.price_from)?'–'+t.price_to:'')+' грн'+(t.external_seller?' · '+t.external_seller:''));
      add(t.agreement_recorded?'Договір перевірено':'Потрібен договір');
    }
    if(t.confirmed)add('Умови перевірено адміністратором.');
    if(t.violation_note)node.append(make('p','Зафіксоване порушення: '+t.violation_note,'review-banner'));
    if(r.free_hold)node.append(make('p','Безоплатне розміщення обмежено: '+(r.free_hold_note||''),'review-banner'));
    if(detail){
      if(t.agreement_ref)add('Реквізити договору: '+t.agreement_ref);
      if(t.review_note)add('Результат перевірки: '+t.review_note);
      const links=[...(t.evidence_url?[['Інформація організатора',t.evidence_url]]:[]),...(r.sessions||[]).filter(s=>s.action_url).map(s=>['Продаж / умови входу · '+dateLabel(s.starts_at),s.action_url])];
      for(const [label,url] of links){const safe=safeEventURL(url);if(!safe){add(label+': некоректне посилання');continue;}const p=make('p',undefined,'meta'),a=make('a',label+' ↗');a.href=safe;a.target='_blank';a.rel='noopener noreferrer';p.append(a);node.append(p);}
    }
  }
  function setupEventReview(r){
    if(!eventTermsEnabled)return;
    const t=r.terms,box=$('event-review-terms');box.replaceChildren();renderEventTerms(box,r,true);
    const confirmable=!!t&&isAdmin()&&r.status==='submitted';
    flip('event-review-confirmation',confirmable);flip('event-contract-field',confirmable&&t.placement_mode!=='free');
    $('event-contract-ref').value='';
    if(confirmable){
      const type=t.placement_mode;
      msg('event-contract-label',type==='va_sale'?'Реквізити укладеного договору на продаж квитків *':'Реквізити укладеного договору на розміщення реклами *');
      msg('event-review-check-label',type==='free'?'Перевірив фактичного організатора та умови: відвідування не потребує обов’язкового платежу.':type==='paid_ad'?'Перевірив організатора, укладений договір реклами, ціни та кожне посилання на продаж або офіційні умови платного входу.':'Перевірив організатора, ціни та укладений договір на продаж квитків VA.');
    }
    flip('review-approve',confirmable);
    flip('review-violation',isAdmin()&&t?.placement_mode==='free'&&t.confirmed&&!t.violation_note);
    flip('review-release-hold',isAdmin()&&r.free_hold===true);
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
    const url=make('input');url.type='url';url.maxLength=1000;url.dataset.field='url';url.value=s.action_url||'';field('Посилання на продаж або офіційні умови платного входу',url);
    const update=()=>{url.parentElement.hidden=kind.value!=='external';url.disabled=kind.value!=='external';};kind.addEventListener('change',update);update();
    row.append(button('Прибрати сеанс',()=>{if($('sessions').children.length>1)row.remove();else msg('draft-message','Потрібен хоча б один сеанс.');},'link-button'));
    $('sessions').append(row);
    if(eventTermsEnabled){kind.parentElement.hidden=true;updateEventMode();}
  }
  const eventPosterData=data=>{
    if(!data||!['image/png','image/jpeg'].includes(data.mime)||typeof data.base64!=='string')throw Error('POSTER');
    const b=data.base64.replace(/\s/g,'');
    if(b.length>1398104||!/^[A-Za-z0-9+/]+={0,2}$/.test(b))throw Error('POSTER');
    return 'data:'+data.mime+';base64,'+b;
  };
  async function eventPosterPreview(revision,target){
    if(busy||!revision)return;
    const g=generation;let area=target.querySelector('.event-poster-preview-content');if(!area){area=make('div',undefined,'event-poster-preview-content');target.append(area);}area.replaceChildren();
    area.append(make('p','Завантаження афіші…','meta'));
    try{const data=await rpc('event_get_poster',{p_city:'kr',p_revision:revision});if(g!==generation)return;
      const img=make('img');img.alt='Афіша події';img.src=eventPosterData(data);area.replaceChildren(img);
    }catch{if(g===generation)area.replaceChildren(make('p','Не вдалося завантажити афішу.','meta'));}
  }
  $('event-poster-preview').addEventListener('click',()=>{$('event-poster-preview-area').replaceChildren();eventPosterPreview(selectedDraft?.posterRevision,$('event-poster-preview-area'));});
  $('event-poster').addEventListener('change',()=>{if($('event-poster').files?.length)$('event-poster-remove').checked=false;});
  $('event-poster-remove').addEventListener('change',()=>{if($('event-poster-remove').checked)$('event-poster').value='';});
  function openDraft(r=null,copy=false){
    if(busy||!writableOrgs().length||!options?.venues.length)return;
    if(r&&!canEdit(r))return;
    closeReview();closeDraft();selectedDraft=r?{event:r.event_id,revision:copy?null:r.revision_id,posterRevision:r.poster_available?r.revision_id:null}:null;
    $('event-poster-preview-area').replaceChildren();$('event-poster').value='';$('event-poster-remove').checked=false;
    flip('event-poster-preview',!!selectedDraft?.posterRevision);flip('event-poster-remove-wrap',!!selectedDraft?.posterRevision);
    msg('event-poster-state',selectedDraft?.posterRevision?'Афіша збережена. Залиште її або оберіть новий файл.':'Афішу ще не додано.');
    msg('draft-heading',r?(copy?'Нова версія події':'Редагування чернетки'):'Нова подія');
    setOptions($('org'),writableOrgs().map(o=>[o.id,o.name]));
    setOptions($('venue'),options.venues.map(v=>[v.id,v.name+' · '+(options.districts.find(d=>d.code===v.district_code)?.name||v.district_code)+(v.host_organization_name?' · '+v.host_organization_name:'')]));
    $('org').disabled=!!r;
    loadEventTerms(r);
    if(r){
      $('org').value=r.organization_id;$('venue').value=r.venue_id;$('title').value=r.title;$('genre').value=r.genre;$('age').value=r.age_rating||'';$('description').value=r.description;$('marketing').value=r.marketing_request;
      for(const s of r.sessions||[])addSession(s);
    }
    if(!$('sessions').children.length)addSession();
    updateEventMode();flip('draft-form',true);
  }
  function readPayload(){
    const timezone=Intl.DateTimeFormat().resolvedOptions().timeZone;
    if(!['Europe/Kiev','Europe/Kyiv'].includes(timezone))throw Error('Встановіть часовий пояс Києва на пристрої перед збереженням.');
    const terms=eventTermsEnabled?readEventTerms():{};
    const sessions=[...$('sessions').children].map(row=>{
      const f=name=>row.querySelector('[data-field="'+name+'"]').value;
      const starts=f('starts'),date=new Date(starts);
      if(!Number.isFinite(date.getTime())||localInput(date.toISOString())!==starts)throw Error('Перевірте дату та час сеансу.');
      const kind=eventTermsEnabled?eventSessionKind():f('kind'),duration=Number(f('duration')),url=f('url').trim();
      if(!Number.isInteger(duration)||duration<1||duration>720)throw Error('Некоректна тривалість сеансу.');
      if(kind==='external'&&(eventTermsEnabled?!safeEventURL(url):url&&!/^https:\/\/[^\s]+$/.test(url)))throw Error('Вкажіть HTTPS-посилання на продаж або офіційні умови платного входу для кожного сеансу.');
      return {starts_at:date.toISOString().replace(/\.\d{3}Z$/,'Z'),duration_minutes:duration,participation_kind:kind,action_url:kind==='external'?(url||null):null};
    });
    if(new Set(sessions.map(s=>s.starts_at)).size!==sessions.length)throw Error('Сеанси не можуть починатися одночасно.');
    return {title:$('title').value.trim(),venue_id:$('venue').value,genre:$('genre').value.trim(),description:$('description').value.trim(),age_rating:$('age').value.trim(),marketing_request:$('marketing').value,sessions,...terms};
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
    }catch(err){if(g===generation)msg(target,eventErrors[err.eventCode]||(err.status?'Сервер відхилив операцію (HTTP '+err.status+'). Перевірте права, стан події та сеанси.':safeError(err,'rpc')+' Оновіть список перед повторною операцією.'));return false;}
    finally{
      if(g===generation){busy=false;for(const id of ['save-draft','sign-out','refresh-context','load-revisions','review-return','review-approve','review-publish','review-withdraw','catalog'])$(id).disabled=false;}
    }
  }
  async function visibilityAction(kind,record,show){
    if(busy||!isAdmin())return;
    const id=kind==='event'?record.event_id:record.id;
    const noun=kind==='organization'?'профіль учасника':kind==='venue'?'картку майданчика':'подію';
    const question=show?'Дозволити публічний показ «'+(record.name||record.title)+'»? Перевірте, що дані призначені для відкритого доступу.':'Приховати '+noun+' з публічного сайту?'+(kind==='organization'?' Самостійно опубліковані події на відкритих майданчиках можуть залишатися в афіші.':kind==='venue'?' Пов’язані події також не відображатимуться.':'');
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
    flip('review-publish',isAdmin()&&r.status==='approved'&&!r.is_public);flip('review-withdraw',r.published);
    $('review-note-field').open=false;flip('review-note-field',r.status==='submitted'||r.published||isAdmin()&&r.free_hold||isAdmin()&&r.terms?.confirmed);
    setupEventReview(r);
    const poster=$('event-review-poster');poster.replaceChildren();
    if(r.poster_available)poster.append(button('Переглянути афішу',()=>eventPosterPreview(r.revision_id,poster)));
    flip('review-panel',true);
  }
  async function submitRevision(r){
    if(!canEdit(r)||busy||!confirm('Надіслати цю версію на модерацію?'))return;
    if(await mutation('submit_revision',{p_revision:r.revision_id},'read-message','Надіслано на модерацію.')){closeDraft();await loadWorkspace('Надіслано на модерацію.');}
  }
  function renderRevisions(data){
    $('revision-list').replaceChildren();
    for(const r of data){
      const node=make('article'),venue=options?.venues.find(v=>v.id===r.venue_id);
      node.append(make('strong',r.title),make('p',(statusNames[r.status]||r.status)+(r.is_public?' · В афіші':r.published?' · Очікує публікації в афіші':'')+' · Версія '+r.revision_no,'meta'),
        make('p',(venue?.name||'Майданчик')+' · '+r.genre,'meta'),make('p',r.description,'revision-details'));
      if(eventTermsEnabled)renderEventTerms(node,r);
      if(r.poster_available){const poster=make('div',undefined,'event-poster-preview');poster.append(button('Переглянути афішу',()=>eventPosterPreview(r.revision_id,poster)));node.append(poster);}
      if(r.last_return_note)node.append(make('p','Коментар: '+r.last_return_note,'review-banner'));
      for(const s of r.sessions||[])node.append(make('p',dateLabel(s.starts_at)+' · '+s.duration_minutes+' хв · '+(kinds[s.participation_kind]||s.participation_kind)+(s.action_url?' · '+(s.action_verified?'Посилання підтверджено':'Посилання не перевірено'):'') ,'meta'));
      const actions=make('div',undefined,'hero-actions');
      if(canEdit(r)&&['draft','returned'].includes(r.status)){
        actions.append(button('Редагувати',()=>openDraft(r)));
        if(!eventTermsEnabled||r.terms)actions.append(button('На модерацію',()=>submitRevision(r),'action'));
      }
      if(canEdit(r)&&['approved','withdrawn'].includes(r.status))actions.append(button('Нова версія',()=>openDraft(r,true)));
      if(isModerator()&&(r.status==='submitted'||r.status==='approved'||r.published||isAdmin()&&r.free_hold))actions.append(button('Рішення модератора',()=>openReview(r),'action'));
      if(actions.children.length)node.append(actions);$('revision-list').append(node);
    }
  }
  async function loadWorkspace(success=''){
    if(busy||!rights)return;
    const g=generation;if(cityOverview)cityMetric('venues',null,'Оновлення…');$('load-revisions').disabled=true;$('refresh-context').disabled=true;msg('read-message','Завантаження…');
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
      if(cityOverview)cityMetric('venues',opt.venues.length,'Доступні для подій');
      $('new-event').disabled=!options.venues.length&&!saleEnabled;$('nav-new-event').disabled=$('new-event').disabled;
      renderRevisions(data);
      msg('read-message',(typeof success==='string'&&success?success+' ':'')+(data.length?'Записів: '+data.length+(more?' (перегляд обмежено першими результатами).':'.'):(more?'У завантаженій частині списку подій цього учасника немає.':'Доступних подій поки немає.'))+(!options.venues.length?' Активних майданчиків поки немає.':''));
    }catch(err){if(g===generation){if(cityOverview)cityMetric('venues',null,'Не вдалося завантажити');options=null;closeDraft();closeReview();$('revision-list').replaceChildren();$('new-event').disabled=true;$('nav-new-event').disabled=true;msg('read-message',safeError(err,'rpc'));}}
    finally{if(g===generation){$('load-revisions').disabled=false;$('refresh-context').disabled=false;}}
  }
  $('new-event').addEventListener('click',()=>saleEnabled?openEventRoute():openDraft());
  $('add-session').addEventListener('click',()=>addSession());
  $('cancel-draft').addEventListener('click',()=>{if(!busy)closeDraft();});
  $('draft-form').addEventListener('submit',async ev=>{
    ev.preventDefault();if(busy)return;
    let payload;try{payload=readPayload();}catch(err){msg('draft-message',err.message);return;}
    const params={p_city:'kr',p_org:$('org').value,p_event:selectedDraft?.event||null,p_revision:selectedDraft?.revision||null,p_payload:payload};
    let method='save_draft';
    if(payload.placement_mode==='free'){
      method='save_draft_with_poster';const file=$('event-poster').files?.[0],remove=$('event-poster-remove').checked;
      Object.assign(params,{p_poster_action:file?'replace':remove?'remove':'keep',p_poster_mime:null,p_poster_base64:null,p_source_revision:!selectedDraft?.revision?selectedDraft?.posterRevision||null:null});
      if(file){
        if(!['image/png','image/jpeg'].includes(file.type)||file.size<16||file.size>1048576){msg('draft-message','Оберіть PNG або JPEG до 1 МБ.');return;}
        if(remove){msg('draft-message','Оберіть заміну або видалення афіші, не обидві дії.');return;}
        const g=generation;busy=true;$('save-draft').disabled=true;msg('draft-message','Підготовка зображення…');
        try{const bytes=new Uint8Array(await file.arrayBuffer());let str='';for(let i=0;i<bytes.length;i+=8192)str+=String.fromCharCode(...bytes.subarray(i,i+8192));params.p_poster_mime=file.type;params.p_poster_base64=btoa(str);}
        catch{if(g===generation)msg('draft-message','Не вдалося прочитати афішу.');return;}
        finally{if(g===generation){busy=false;$('save-draft').disabled=false;}}
        if(g!==generation)return;
      }
    }
    if(await mutation(method,params,'draft-message','Чернетку збережено.')){
      closeDraft();await loadWorkspace('Чернетку збережено.');
    }
  });
  $('review-cancel').addEventListener('click',()=>{if(!busy)closeReview();});
  async function reviewAction(action){
    const r=selectedReview;if(!r||!isModerator()||busy)return;
    const note=$('review-note').value.trim()||({return:'Потрібне доопрацювання.',withdraw:'Знято з публікації адміністратором.'}[action]||'');
    let eventArgs=null;
    if(action==='publish'&&isAdmin())eventArgs=['admin_publish_event',{p_revision:r.revision_id,p_contract_ref:null}];
    if(eventTermsEnabled){
      if(action==='approve'){
        if(!isAdmin()||!r.terms)return;
        const ref=$('event-contract-ref').value.trim();
        if(r.terms.placement_mode!=='free'&&!ref){msg('review-message','Вкажіть реквізити укладеного договору.');return;}
        eventArgs=['admin_publish_event',{p_revision:r.revision_id,p_contract_ref:r.terms.placement_mode==='free'?null:ref}];
      }else if(action==='violation'||action==='release-hold'){
        if(!isAdmin()||note.length<5){$('review-note-field').open=true;msg('review-message','Для фіксації порушення або зняття обмеження потрібна фактична причина.');$('review-note').focus();return;}
        if(!confirm(action==='violation'?'Зафіксувати підтверджений факт порушення, зняти цю подію з публікації та обмежити нові безоплатні розміщення організатора?':'Зняти обмеження нових безоплатних розміщень? Попереднє порушення залишиться в історії.'))return;
        eventArgs=action==='violation'?['admin_record_free_violation',{p_revision:r.revision_id,p_reason:note}]:['admin_release_free_hold',{p_city:'kr',p_org:r.organization_id,p_reason:note}];
      }
    }
    const args=eventArgs||(action==='publish'?['publish_revision',{p_revision:r.revision_id}]:action==='withdraw'?['withdraw_publication',{p_event:r.event_id,p_note:note}]:['review_revision',{p_revision:r.revision_id,p_decision:action,p_note:note||null}]);
    const success=['approve','publish'].includes(action)&&eventArgs?.[0]==='admin_publish_event'?'Подію опубліковано в афіші.':'Операція виконана.';
    if(await mutation(...args,'review-message',success)){closeReview();await loadWorkspace(success);$('catalog-list').replaceChildren();msg('catalog-message','');}
  }
  if(eventTermsEnabled){
    $('event-mode').addEventListener('change',()=>{$('event-free-confirm').checked=false;updateEventMode();});
    $('event-free-kind').addEventListener('change',updateEventMode);
    $('review-violation').addEventListener('click',()=>reviewAction('violation'));
    $('review-release-hold').addEventListener('click',()=>reviewAction('release-hold'));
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
    const district=$('organization-district');
    if(district){setOptions(district,[['','Не вказано'],...directory.districts.map(d=>[d.code,d.name]),['citywide','Усе місто / без постійного майданчика']]);district.value=org?.district_citywide?'citywide':org?.district_code||'';}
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
    msg('organization-message','');flip('organization-form',true);
  }
  function openVenue(org,v=null){
    if(busy||!isAdmin()||!directory)return;
    closeDirectoryForms();venueEdit={org:org.id,id:v?.id||null};$('venue-form').reset();
    msg('venue-heading',v?'Редагування майданчика':'Новий майданчик');msg('venue-org',org.name);
    setOptions($('venue-district'),[['','Оберіть район'],...directory.districts.map(d=>[d.code,d.name])]);setOptions($('venue-type'),directory.venue_types.map(t=>[t.code,t.name]));
    $('venue-name').value=v?.name||'';$('venue-address').value=v?.address||'';$('venue-status').value=v?.status||'pending';
    if(v){$('venue-district').value=v.district_code;$('venue-type').value=v.type_code;}else if(org.district_code){$('venue-district').value=org.district_code;}
    msg('venue-message','');flip('venue-form',true);
  }
  function openMember(org,m=null){
    if(busy||!isAdmin()||!directory)return;
    closeDirectoryForms();memberOrg=org.id;$('member-form').reset();msg('member-org',org.name);
    $('member-email').value=m?.email||'';$('member-uid').value=m?.user_id||'';$('member-role').value=m?.role||'editor';
    msg('member-message','');flip('member-form',true);
  }
  function renderDirectory(){
    $('directory-list').replaceChildren();if(!directory)return;
    const search=$('directory-search').value.trim().toLocaleLowerCase('uk');
    for(const o of directory.organizations){
      const names=o.types.map(t=>directory.types.find(x=>x.code===t)?.name||t);
      const musicNames=(o.music_styles||[]).map(t=>directory.music_styles?.find(x=>x.code===t)?.name||t);
      if(search&&!(o.name+' '+names.join(' ')+' '+musicNames.join(' ')).toLocaleLowerCase('uk').includes(search))continue;
      const node=make('article');node.append(make('strong',o.name),make('p',(orgStatuses[o.status]||o.status)+' · '+(names.join(' · ')||'Напрями ще не задані'),'meta'));
      if(o.district_code||o.district_citywide)node.append(make('p','Район діяльності: '+(o.district_citywide?'Усе місто / без постійного майданчика':directory.districts.find(x=>x.code===o.district_code)?.name||o.district_code),'meta'));
      if(musicNames.length)node.append(make('p','Музичні стилі: '+musicNames.join(' · '),'meta'));
      if(typeof o.is_public==='boolean')node.append(make('p',o.is_public?'Публічний показ дозволено':'Приховано з публічного каталогу','meta'));
      const bar=make('div',undefined,'hero-actions');
      bar.append(button('Редагувати',()=>openOrganization(o)),button('+ Майданчик',()=>openVenue(o)),button('+ Представник',()=>openMember(o)));
      // The organization-level entry is visible but deliberately disabled.
      // No entitlement or financial handlers, reads, or writes are added.
      if(cityServiceRoadmap){const service=make('button','Сервіси VA · готується','action secondary admin-org-services');service.type='button';service.disabled=true;bar.append(service);}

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
    const g=generation;if(cityOverview)cityMetric('org',null,'Оновлення…');$('directory-refresh').disabled=true;$('organization-new').disabled=true;$('nav-new-organization').disabled=true;msg('directory-message','Завантаження учасників…');
    try{
      const data=await rpc('admin_directory',{p_city:'kr',p_limit:100,p_offset:directoryOffset});
      if(g!==generation)return;
      if(!data||!Array.isArray(data.organizations)||!Array.isArray(data.types)||!Array.isArray(data.districts)||!Array.isArray(data.venue_types))throw Error('BAD_RESPONSE');
      directory=data;renderDirectory();if(cityOverview)cityMetric('org',data.total??null,'У довіднику Простору');$('organization-new').disabled=false;$('nav-new-organization').disabled=false;
      $('directory-prev').disabled=directoryOffset===0;$('directory-next').disabled=directoryOffset+data.organizations.length>=Number(data.total);
      msg('directory-message',(typeof success==='string'&&success?success+' ':'')+'Організацій: '+data.total+'.');
    }catch(err){if(g===generation){if(cityOverview)cityMetric('org',null,'Не вдалося завантажити');directory=null;$('directory-list').replaceChildren();closeDirectoryForms();msg('directory-message','Довідник недоступний. Перевірте міграції 005–007. '+safeError(err,'rpc'));}}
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
    if(await mutation($('organization-district')?'admin_save_organization_v3':'admin_save_organization_v2',{p_city:'kr',p_org:orgEdit,p_name:$('organization-name').value.trim(),p_types:types,p_status:$('organization-status').value,p_music_styles:styles,...($('organization-district')?{p_district:$('organization-district').value||null}:{})},'organization-message','Організацію збережено.')){closeDirectoryForms();directoryOffset=0;await loadDirectory('Організацію збережено.');await loadWorkspace();}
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
  const INTAKE_PAGE_SIZE=5;
  let intake=null,intakeOffset=0,intakeBusy=false,flowId=null,flowSnapshot=null,countEpoch=0;
  function setQueueCount(stage,value){
    if(!['pending','approved'].includes(stage))return;
    const valid=Number.isSafeInteger(Number(value))&&Number(value)>=0&&value!==null&&value!=='';
    msg('intake-count-'+stage,valid?String(value):'—');
    $('intake-step-'+stage).dataset.countState=valid?(Number(value)>0?'waiting':'empty'):'unknown';
  }
  async function refreshQueueCounts(){
    if(!isAdmin())return;
    const g=generation,epoch=++countEpoch;
    $('intake-count-refresh').disabled=true;msg('intake-count-message','Оновлення…');
    try{
      const [pending,approved]=await Promise.all(['pending','approved'].map(p_status=>rpc('admin_applications',{p_city:'kr',p_status,p_limit:1,p_offset:0})));
      if(g!==generation||epoch!==countEpoch)return;
      setQueueCount('pending',pending?.total??null);setQueueCount('approved',approved?.action_total??approved?.total??null);
      msg('intake-count-message','');
    }catch(err){
      if(g===generation&&epoch===countEpoch){setQueueCount('pending',null);setQueueCount('approved',null);msg('intake-count-message','Лічильники не оновлено. '+safeError(err,'rpc'));}
    }finally{if(g===generation&&epoch===countEpoch)$('intake-count-refresh').disabled=false;}
  }
  $('intake-count-refresh').addEventListener('click',refreshQueueCounts);
  const intakeLabels={pending:'Очікує розгляду',approved:'Схвалено · очікує доступу',rejected:'Відхилено',connected:'Підключено'};
  const cooperationNames={free:'Безоплатні події',va_tickets:'Продаж квитків VA',external_tickets:'Інший квитковий оператор',professional:'Професійні послуги',consultation:'Консультація'};
  const localDateTime=x=>new Intl.DateTimeFormat('uk-UA',{timeZone:'Europe/Kyiv',dateStyle:'medium',timeStyle:'short'}).format(new Date(x));
  function resetIntake(){
    intake=null;intakeOffset=0;intakeBusy=false;flowId=null;flowSnapshot=null;countEpoch++;
    setQueueCount('pending',null);setQueueCount('approved',null);msg('intake-count-message','');$('intake-count-refresh').disabled=false;flip('intake-panel',false);$('intake-create-details').open=false;flip('intake-link-result',false);
    $('intake-link').value='';$('intake-invites-details').open=false;$('intake-link-form').reset();$('intake-status').value='pending';
    $('intake-list').replaceChildren();$('intake-invites').replaceChildren();msg('intake-message','');
    for(const id of ['intake-refresh','intake-create','intake-prev','intake-next','intake-status'])$(id).disabled=false;
    showIntakeView('pending');
    syncIntakeSteps();
  }
  const intakeErrors={
    VA_INTAKE_ORGANIZATION_EXISTS:'Організація вже існує. Оберіть її у списку, замість створення нової.',
    VA_INTAKE_ACCOUNT_UNAVAILABLE:'Цей акаунт уже має несумісну роль (зокрема адміністрацію Простору або інший контур VA). Потрібен окремий обліковий запис представника.',
    VA_INTAKE_MEMBER_DISABLED:'Доступ цього представника раніше вимкнено. Перевірте права в картці учасника.',
    VA_INTAKE_NOT_PENDING:'Заявку вже розглянуто. Оновіть список.',
    VA_INTAKE_NOT_APPROVED:'Заявка змінила статус. Оновіть список.',
    VA_INTAKE_ORGANIZATION_UNAVAILABLE:'Організація недоступна. Перевірте її статус.',
    VA_INTAKE_STALE_EMAIL:'Адресу вже змінено. Оновіть заявку перед повторною дією.',
    VA_INTAKE_DUPLICATE_APPLICATION:'Для цієї організації та email уже існує інша заявка. Перевірте чергу або історію.',
    VA_INTAKE_INVALID:'Перевірте заповнені поля.'
  };
  const stageTitles={invite:'Створити запрошення',pending:'Очікують розгляду',approved:'Очікують доступу',connected:'Історія · Підключені',rejected:'Історія · Відхилені'};
  function renderProgress(status){
    const wrap=$('intake-progress');wrap.replaceChildren();flip('intake-progress',!!status);
    if(!status)return;
    const stages=[
      ['Звернення',status==='invite_wait'?'current':'done'],
      ['Заявка',status==='invite_ready'?'current':status==='invite_wait'?'off':'done'],
      ['Схвалення',status==='rejected'?'failed':status==='approved'||status==='connected'?'done':status==='pending'?'current':'off'],
      ['Доступ',status==='connected'?'done':status==='approved'?'current':'off']
    ];
    const descriptions={done:'Виконано',current:'Очікує дії',off:'Ще не виконано',failed:'Відхилено'};
    stages.forEach(([name,state],i)=>{
      if(i)wrap.append(make('span','→','progress-arrow'));
      const lamp=make('div',undefined,'progress-step '+state);
      lamp.append(make('span',state==='done'?'✓':state==='failed'?'×':String(i+1),'progress-lamp'),make('strong',name),make('small',status==='invite_ready'&&i===1?'Очікуємо заявку':descriptions[state]));
      wrap.append(lamp);
    });
  }
  function showIntakeView(stage){
    const invite=stage==='invite',history=stage==='connected'||stage==='rejected';
    flip('intake-invite-view',invite);flip('intake-queue-view',!invite);
    $('intake-create-details').open=invite;
    if(dialogs.has('intake-panel'))msg('dialog-title-intake-panel',flowId?({pending:'Розгляд заявки',approved:'Надання доступу',connected:'Учасника підключено',rejected:'Заявку відхилено'}[stage]||stageTitles[stage]):stageTitles[stage]||'Заявки на участь');
    flip('intake-back',!invite&&!!flowId);
    flip('intake-queue',history&&!flowId);
    if(history){
      for(const opt of $('intake-status').children)opt.hidden=!['connected','rejected'].includes(opt.value);
    }
    flip('intake-paging',!flowId&&!invite);
    renderProgress(invite?($('intake-link').value?'invite_ready':'invite_wait'):flowId?flowSnapshot?.status:null);
  }
  function syncIntakeSteps(){
    const selected=$('intake-invite-view').hidden?$('intake-status').value:'invite';
    for(const step of ['invite','pending','approved','connected']){
      const node=$('intake-step-'+step);
      node.setAttribute('aria-pressed',String(dialogs.get('intake-panel')?.open===true&&step===selected));
    }
  }
  function chooseIntakeStage(stage){
    if(intakeBusy||busy||!isAdmin())return;
    flowId=null;flowSnapshot=null;
    if(stage!=='invite'){$('intake-status').value=stage;intakeOffset=0;}
    showIntakeView(stage);openDialog('intake-panel');syncIntakeSteps();
    if(stage==='invite'){
      msg('intake-message','');renderIntake();$('intake-label').focus({preventScroll:true});
      if(!intake)loadIntake();
      return;
    }
    $('intake-list').replaceChildren();loadIntake();
  }
  function selectApplication(a){
    if(busy||intakeBusy||!isAdmin())return;
    flowId=a.id;flowSnapshot=a;
    showIntakeView(a.status);
    renderIntake();resetDialogPosition('intake-panel');
  }
  function advanceApplication(a,status,extra={}){
    flowId=a.id;
    flowSnapshot={...a,...extra,status};
    $('intake-status').value=status;intakeOffset=0;
    showIntakeView(status);syncIntakeSteps();
    if(intake){intake.applications=[flowSnapshot,...intake.applications.filter(x=>x.id!==a.id&&x.status===status)];renderIntake();}
    resetDialogPosition('intake-panel');
  }
  async function intakeAction(name,args,success,after,localStatus=null){
    if(intakeBusy||busy||!isAdmin())return;
    const g=generation;intakeBusy=true;$('intake-status').disabled=true;$('intake-create').disabled=true;msg('intake-message','Виконується запит…');
    if(localStatus)localStatus.textContent='Виконується запит…';
    try{
      const r=await rpc(name,{p_city:'kr',...args});if(g!==generation)return;
      if(after&&await after(r)===false)return;if(g!==generation)return;
      msg('intake-message',success);await Promise.all([loadIntake(success,true),refreshQueueCounts()]);
    }catch(err){if(g===generation){
      const message=intakeErrors[err.intakeCode]||'Операцію не виконано. '+safeError(err,'rpc')+' Оновіть заявки перед повторною спробою.';
      msg('intake-message',message);if(localStatus)localStatus.textContent=message;
    }}
    finally{if(g===generation){intakeBusy=false;$('intake-status').disabled=false;$('intake-create').disabled=false;}}
  }
  function recoveryControls(a,status,blocked){
    const wrap=make('div',undefined,'recovery-tools');
    const actions=make('div',undefined,'hero-actions');
    const panel=make('div',undefined,'recovery-panel');panel.hidden=true;
    function open(mode){
      if(intakeBusy||busy||!isAdmin())return;
      panel.replaceChildren();panel.hidden=false;
      const correct=mode==='correct_email';
      panel.append(make('h3',correct?'Виправити email представника':'Закрити заявку без підключення'));
      let field=null,verified=null;
      if(correct){
        const label=make('label','Правильний email представника','field');field=make('input');field.type='email';field.autocomplete='off';field.required=true;field.maxLength=254;field.placeholder='name@example.com';label.append(field);panel.append(label);
        const checkLabel=make('label',undefined,'check recovery-confirm');verified=make('input');verified.type='checkbox';
        checkLabel.append(verified,make('span','Підтверджую, що нова адреса належить перевіреному представнику організації.'));panel.append(checkLabel);
        panel.append(make('p','Схвалення організації збережеться. Попереднє посилання не надасть доступу; надішліть новий лист після виправлення.','meta'));
      }else{
        panel.append(make('p','Заявка перейде до історії. Організація, її дані й раніше призначені права не зміняться.','meta'));
      }
      const label=make('label','Причина (обов’язково)','field'),why=make('textarea');why.rows=2;why.maxLength=500;why.required=true;why.minLength=3;label.append(why);panel.append(label);
      const row=make('div',undefined,'hero-actions'),local=make('p','','intake-local-status');local.setAttribute('role','status');
      row.append(button(correct?'Зберегти email →':'Закрити заявку',()=>{
        const reason=why.value.trim(),next=correct?field.value.trim().toLowerCase():null;
        if(correct&&(!field.checkValidity()||!next||next===String(a.email).trim().toLowerCase()||next===String(email).trim().toLowerCase()||!verified.checked)){
          local.textContent='Вкажіть інший коректний email та підтвердіть представника.';return;
        }
        if(reason.length<3||reason.length>500){local.textContent='Вкажіть причину (3–500 символів).';return;}
        if(!correct&&!confirm('Закрити цю заявку без надання доступу? Організація залишиться.'))return;
        intakeAction('admin_resolve_application',{p_id:a.id,p_action:mode,p_expected_email:a.email,p_email:next,p_reason:reason},
          correct?'Email виправлено. Надішліть нове посилання для активації.':'Заявку закрито без підключення.',r=>{
            if(correct){
              if(r?.status!=='approved'||r.email!==next||r.organization_id!==a.organization_id)throw Error('BAD_RESPONSE');
              advanceApplication(a,'approved',{email:r.email,activation_status:'cancelled'});
            }else{
              if(r?.status!=='rejected')throw Error('BAD_RESPONSE');
              advanceApplication(a,'rejected',{organization_id:null,review_note:r.review_note});
            }
            return true;
          },local);
      },'action'),button('Скасувати',()=>{if(!intakeBusy){panel.hidden=true;panel.replaceChildren();}},'action secondary'));
      panel.append(row,local);(field||why).focus({preventScroll:true});
    }
    actions.append(button('Виправити email',()=>open('correct_email'),blocked?'action':'action secondary'),
      button('Закрити помилкову заявку',()=>open('cancel'),'action secondary'));
    wrap.append(actions,panel);return wrap;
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
      else if(flowSnapshot){rows=[flowSnapshot,...rows];}
      rows=rows.filter(x=>x.id===flowId);
    }
    for(const a of rows){
      const card=make('article',undefined,'directory-card intake-card'),typeNames=a.types.map(t=>directory?.types.find(x=>x.code===t)?.name||t);
      if(a.id===flowId)card.className+=' intake-current';
      const headline=make('div',undefined,'intake-card-heading');
      const activationLabels={unrequested:'Потрібно надіслати лист',queued:'Лист у черзі',sending:'Надсилаємо лист',failed:'Повторна спроба автоматично',sent:'Лист прийнято поштовим сервісом · очікуємо учасника',blocked:'Потрібна перевірка акаунта',needs_review:'Не вдалося надіслати · потрібна дія',cancelled:'Потрібне нове посилання',connected:'Кабінет активовано'};
      const activationState=a.activation_status||'unrequested';
      headline.append(make('h3',a.organization_name),make('p',intakeLabels[a.status]+' · '+localDateTime(a.created_at),'meta'));
      card.append(headline);
      if(a.status==='approved')card.append(make('p',activationLabels[activationState]||'Перевірте стан активації','meta'));
      if(!flowId){
        card.className+=' intake-list-row';
        const labels={pending:'Розглянути заявку →',approved:'Стан доступу →',connected:'Переглянути результат →',rejected:'Переглянути заявку →'};
        card.append(button(labels[a.status]||'Відкрити заявку →',()=>selectApplication(a),['pending','approved'].includes(a.status)?'action':'action secondary'));
        $('intake-list').append(card);continue;
      }
      card.append(make('p',typeNames.join(' · ')),make('p',cooperationNames[a.cooperation]||a.cooperation),
        make('p','Район діяльності: '+(a.district_citywide?'Усе місто / без постійного майданчика':a.district_name||'Не вказано'),'meta'),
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
        buttons.append(button('Схвалити заявку →',()=>{
          if(!confirm('Підтверджуєте, що перевірили представника та організацію? Публічний доступ не відкривається.'))return;
          intakeAction('admin_review_application',{p_id:a.id,p_decision:'approve',p_note:note.value.trim()||null,p_existing_org:select.value||null},'Заявку схвалено. Лист для активації надсилається автоматично.',async r=>{
            if(r?.status!=='approved'||typeof r.organization_id!=='string')throw Error('BAD_RESPONSE');
            advanceApplication(a,'approved',{organization_id:r.organization_id,review_note:note.value.trim()||null,activation_status:'queued'});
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
        const blocked=String(a.email).trim().toLowerCase()===String(email).trim().toLowerCase();
        if(blocked){
          card.append(make('p','Це email адміністратора Простору. Виправте його на окремий email представника або закрийте помилкову заявку. Створювати нову організацію не потрібно.','intake-warning'));
        }else{
          const canRequest=['unrequested','cancelled','blocked','needs_review'].includes(activationState);
          const canResend=activationState==='sent'&&Date.now()-Date.parse(a.activation_sent_at)>=300000;
          const activationMessages={
            unrequested:'Цю заявку схвалили до автоматизації. Надішліть персональне запрошення одним натисканням.',
            cancelled:'Адресу виправлено. Надішліть новий лист представнику.',
            queued:'Система сама підготує акаунт і надішле персональний лист.',
            sending:'Система надсилає запрошення. Додаткових дій не потрібно.',
            failed:'Система повторить спробу автоматично. Оновіть стан пізніше.',
            sent:'Представник отримує персональне посилання та самостійно встановлює пароль. Доступ завершиться після активації.',
            blocked:'Обліковий запис не відповідає умовам доступу. Перевірте email або виправте заявку.',
            needs_review:'Автоматичні спроби вичерпано. Перевірте причину та повторіть відправлення.'
          };
          card.append(make('p',activationMessages[activationState]||'Оновіть стан заявки.','meta'));
          if(a.activation_error&&['blocked','needs_review','failed'].includes(activationState))card.append(make('p','Код: '+a.activation_error,'meta'));
          if(canRequest||canResend){
            const retry=['blocked','needs_review','sent'].includes(activationState);
            card.append(button(retry?'Повторити лист →':'Надіслати доступ →',()=>{
              if(retry&&!confirm('Повторити запрошення? Попереднє посилання може втратити чинність.'))return;
              intakeAction('admin_request_activation',{p_id:a.id,p_expected_email:a.email,p_retry:retry},'Стан активації оновлено.',r=>{
                if(!r||!['queued','sending','failed','sent','blocked','needs_review','cancelled'].includes(r.status))throw Error('BAD_RESPONSE');
                advanceApplication(a,'approved',{activation_status:r.status});return true;
              },status);
            },'action'));
          }

        }
        card.append(recoveryControls(a,status,blocked));
      }else if(a.status==='connected'){
        card.append(make('p','Готово. Представник може увійти до кабінету зі своїм email та паролем. Публікація профілю — окремий дозвіл.','intake-success'));
        card.append(button('До нових заявок',()=>chooseIntakeStage('pending'),'action secondary'));
      }
      card.append(status);$('intake-list').append(card);
    }
    if(!rows.length)$('intake-list').append(make('p','Заявок за цим статусом немає.','meta'));
    $('intake-prev').disabled=intakeOffset===0;$('intake-next').disabled=intakeOffset+intake.applications.length>=Number(intake.total);
    msg('intake-page-label',intake.total?String(intakeOffset+1)+'–'+String(Math.min(intakeOffset+INTAKE_PAGE_SIZE,Number(intake.total)))+' з '+intake.total:'');
  }
  async function loadIntake(success='',internal=false){
    if(!isAdmin()||(!internal&&intakeBusy))return;
    const g=generation;if(!internal){intakeBusy=true;msg('intake-message','Завантаження заявок…');if(!flowId)$('intake-list').replaceChildren();}$('intake-refresh').disabled=true;$('intake-status').disabled=true;
    try{
      const data=await rpc('admin_applications',{p_city:'kr',p_status:$('intake-status').value,p_limit:INTAKE_PAGE_SIZE,p_offset:intakeOffset});
      if(g!==generation)return;if(!data||!Array.isArray(data.applications)||!Array.isArray(data.invites))throw Error('BAD_RESPONSE');
      intake=data;setQueueCount($('intake-status').value,$('intake-status').value==='approved'?(data.action_total??data.total):data.total);renderIntake();syncIntakeSteps();msg('intake-message',(typeof success==='string'&&success?success+' ':'')+'Заявок: '+data.total+'.');
    }catch(err){if(g===generation){intake=null;$('intake-list').replaceChildren();$('intake-invites').replaceChildren();msg('intake-message','Черга недоступна. Перевірте міграцію 008. '+safeError(err,'rpc'));}}
    finally{if(g===generation){if(!internal){intakeBusy=false;$('intake-status').disabled=false;}$('intake-refresh').disabled=false;}}
  }
  $('intake-refresh').addEventListener('click',()=>{if(!intakeBusy){flowId=null;flowSnapshot=null;showIntakeView($('intake-invite-view').hidden?$('intake-status').value:'invite');loadIntake();}});
  $('intake-status').addEventListener('change',()=>{if(!intakeBusy){flowId=null;flowSnapshot=null;intakeOffset=0;showIntakeView($('intake-status').value);syncIntakeSteps();loadIntake();}});
  for(const step of ['invite','pending','approved','connected'])$('intake-step-'+step).addEventListener('click',()=>chooseIntakeStage(step));
  $('intake-back').addEventListener('click',()=>{if(!intakeBusy&&!busy){flowId=null;flowSnapshot=null;showIntakeView($('intake-status').value);loadIntake();resetDialogPosition('intake-panel');}});
  $('intake-to-applications').addEventListener('click',()=>chooseIntakeStage('pending'));
  $('intake-prev').addEventListener('click',()=>{if(!intakeBusy&&intakeOffset){flowId=null;flowSnapshot=null;intakeOffset=Math.max(0,intakeOffset-INTAKE_PAGE_SIZE);loadIntake();}});
  $('intake-next').addEventListener('click',()=>{if(!intakeBusy&&intake&&intakeOffset+INTAKE_PAGE_SIZE<Number(intake.total)){flowId=null;flowSnapshot=null;intakeOffset+=INTAKE_PAGE_SIZE;loadIntake();}});
  $('intake-link-form').addEventListener('submit',ev=>{
    ev.preventDefault();if(intakeBusy||!isAdmin())return;
    intakeAction('admin_create_application_link',{p_label:$('intake-label').value.trim(),p_max:Number($('intake-limit').value),p_days:Number($('intake-days').value)},'Посилання створено.',r=>{
      if(!r||typeof r.token!=='string'||!/^[0-9a-f]{64}$/.test(r.token))throw Error('BAD_RESPONSE');
      const url=new URL('../apply/index.html',location.href);url.hash='invite='+r.token;$('intake-link').value=url.href;flip('intake-link-result',true);renderProgress('invite_ready');return true;
    });
  });
  $('intake-copy').addEventListener('click',async()=>{
    const field=$('intake-link');if(!field.value)return;
    try{await navigator.clipboard.writeText(field.value);msg('intake-message','Посилання скопійовано.');}
    catch{field.focus();field.select();msg('intake-message','Скопіюйте виділене посилання (Ctrl+C).');}
  });
  function closeAllDialogs(){
    for(const id of [...formIds,...dialogs.keys()]){
      const d=dialogs.get(id);if(d?.open)d.close();
    }
  }
  function resetDialogPosition(id){
    const d=dialogs.get(id);if(!d?.open)return;
    d.querySelector('.modal-body').scrollTop=0;
    d.querySelector('.modal-title').focus({preventScroll:true});
  }
  function openDialog(id){
    const d=dialogs.get(id);
    if(!d||$(id).hidden||!activeWorkspace)return;
    if(!d.open){
      if(formIds.has(id)){const title=$(id).querySelector('h3')?.textContent;if(title)msg('dialog-title-'+id,title);}
      if(id==='read-panel')msg('dialog-title-'+id,$('events-heading').textContent);
      d.showModal();resetDialogPosition(id);
    }
  }
  function closeDialog(id){
    if(busy||intakeBusy)return;
    if(id==='draft-form')closeDraft();
    else if(id==='review-panel')closeReview();
    else if(formIds.has(id))closeDirectoryForms();
    else dialogs.get(id)?.close();
    if(id==='intake-panel')syncIntakeSteps();
  }
  function makeDialog(id,title){
    const content=$(id),dialog=make('dialog',undefined,'cabinet-modal'+(formIds.has(id)?' form-modal':''));
    dialog.id='dialog-'+id;
    dialog.setAttribute('aria-labelledby','dialog-title-'+id);
    const head=make('header',undefined,'modal-head'),heading=make('h2',title,'modal-title');
    heading.id='dialog-title-'+id;heading.tabIndex=-1;
    const close=button('Закрити ×',()=>closeDialog(id),'action secondary modal-close');
    head.append(heading,close);
    const body=make('div',undefined,'modal-body');body.append(content);
    dialog.append(head,body);$('session-panel').append(dialog);dialogs.set(id,dialog);
    dialog.addEventListener('cancel',ev=>{ev.preventDefault();closeDialog(id);});
    if(id==='intake-panel')dialog.addEventListener('close',syncIntakeSteps);
  }
  function setupCabinetDialogs(){
    for(const [id,title] of [
      ['draft-form','Подія'],['review-panel','Рішення модератора'],
      ['organization-form','Організація'],['venue-form','Майданчик'],['member-form','Доступ представника'],
      ['intake-panel','Заявки на участь'],['admin-directory-panel','Учасники та майданчики'],
      ['catalog-panel','Внутрішній перегляд афіші'],['read-panel','Події']
    ])makeDialog(id,title);
    $('nav-new-organization').addEventListener('click',()=>{if(isAdmin()&&!busy&&!intakeBusy&&directory&&!$('nav-new-organization').disabled){openDialog('admin-directory-panel');openOrganization();}});
    $('nav-new-event').addEventListener('click',()=>{if(writableOrgs().length&&!busy&&!intakeBusy&&!$('nav-new-event').disabled){if(saleEnabled)openEventRoute();else{openDialog('read-panel');openDraft();}}});
    $('nav-directory').addEventListener('click',()=>{if(isAdmin()&&!busy&&!intakeBusy)openDialog('admin-directory-panel');});
    $('nav-events').addEventListener('click',()=>{if(rights&&!busy&&!intakeBusy)openDialog('read-panel');});
    $('nav-catalog').addEventListener('click',()=>{if(isModerator()&&!busy&&!intakeBusy){openDialog('catalog-panel');$('catalog').click();}});
  }
  // Participant profile / venue requests use separate protected RPCs.
  // They never write the public catalog until an administrator approves.
  let profileData=null,profileEdit=null,profileOffset=0,profileSeq=0;
  // 019 — extension of the existing 013 form and moderation request.
  let profileCardData=null,profileCardSource=null,profileCardReady=false,profileCardEncoding=false;
  const profileCardKeys=['description','website','facebook','instagram','telegram','youtube'];
  const profileCardLabels={website:'Сайт',facebook:'Facebook',instagram:'Instagram',telegram:'Telegram',youtube:'YouTube'};
  function profileCardMedia(data){
    if(!data?.mime||!data?.base64)return null;
    try{return eventPosterData(data);}catch{return null;}
  }
  function profileCardPreview(data){
    const image=$('profile-card-image'),url=profileCardMedia(data);
    image.hidden=!url;if(url)image.src=url;else image.removeAttribute('src');
  }
  function profileCardReset(){
    profileCardSource=null;profileCardReady=false;profileCardEncoding=false;
    if(!$('profile-card-fields'))return;
    $('profile-card-image').removeAttribute('src');$('profile-card-image').hidden=true;
    $('profile-card-file').value='';$('profile-card-remove').checked=false;
    for(const key of profileCardKeys)$('profile-card-'+key).value='';
    $('profile-card-fields').hidden=true;
  }
  function profileCardFill(data){
    profileCardSource=data||{};
    for(const key of profileCardKeys)$('profile-card-'+key).value=typeof data?.details?.[key]==='string'?data.details[key]:'';
    $('profile-card-file').value='';$('profile-card-remove').checked=false;profileCardPreview(data);
  }
  async function profileCardOpen(previous,requestId){
    if(!$('profile-card-fields')||!profileCardData||!profileEdit||profileEdit.kind!=='profile')return;
    const edit=profileEdit,g=generation;flip('profile-card-fields',true);msg('profile-card-notice','');
    profileCardFill(profileCardData);profileCardReady=true;edit.cardSource=null;
    if(previous?.card_changed&&requestId){
      profileCardReady=false;$('profile-submit').disabled=true;msg('profile-card-notice','Завантаження запропонованої картки…');
      try{
        const data=await rpc('directory_card_preview',{p_city:'kr',p_request:requestId});
        if(g!==generation||profileEdit!==edit)return;
        if(data&&data.details){profileCardFill(data);edit.cardSource=requestId;msg('profile-card-notice','Виправте картку та повторно надішліть на модерацію.');}
        else{profileCardFill({...profileCardData,details:previous.card_details||profileCardData.details});msg('profile-card-notice','Попередній файл уже замінено. За потреби виберіть фото знову.');}
      }catch(err){if(g===generation&&profileEdit===edit)msg('profile-card-notice','Не вдалося отримати попереднє фото. За потреби виберіть його знову.');}
      finally{if(g===generation&&profileEdit===edit){profileCardReady=true;$('profile-submit').disabled=false;}}
    }
  }
  async function profileCardFile(file){
    if(!file||!['image/png','image/jpeg'].includes(file.type)||file.size<16||file.size>1048576)throw Error('VA019_IMAGE');
    const bytes=new Uint8Array(await file.arrayBuffer());let str='';
    for(let i=0;i<bytes.length;i+=8192)str+=String.fromCharCode(...bytes.subarray(i,i+8192));
    const encoded=btoa(str),image=new Image();image.src='data:'+file.type+';base64,'+encoded;
    await image.decode();
    if(image.naturalWidth>4096||image.naturalHeight>4096||!image.naturalWidth||!image.naturalHeight)throw Error('VA019_IMAGE');
    return {mime:file.type,base64:encoded};
  }
  function profileCardAppend(parent,data,showImage=true){
    if(!data?.details)return;
    const d=data.details,box=make('div',undefined,'profile-card-extra');
    if(showImage){const url=profileCardMedia(data);if(url){const img=make('img',undefined,'profile-card-image');img.alt='Фото або логотип учасника';img.src=url;box.append(img);}}
    if(d.description)box.append(make('p',d.description,'profile-card-description'));
    for(const key of Object.keys(profileCardLabels))if(d[key])box.append(make('p',profileCardLabels[key]+': '+d[key],'meta profile-card-link-text'));
    if(box.children.length)parent.append(box);
  }
  function profileCardAddReview(parent,r){
    if(r.kind!=='profile'||!r.payload?.card_changed)return;
    const section=make('div',undefined,'profile-card-extra');
    section.append(make('strong','Публічна картка учасника'));
    profileCardAppend(section,{details:r.payload.card_details},false);
    section.append(make('p',r.payload.card_has_image?'Запропоновано фото або логотип.':'У запропонованій картці немає зображення.','meta'));
    if(r.payload.card_has_image&&['pending','returned'].includes(r.status)){
      const area=make('div'),view=button('Переглянути фото',async()=>{
        const g=generation;view.disabled=true;area.replaceChildren(make('p','Завантаження…','meta'));
        try{
          const data=await rpc('directory_card_preview',{p_city:'kr',p_request:r.id});
          if(g!==generation||!area.isConnected)return;
          const url=profileCardMedia(data);area.replaceChildren();
          if(url){const img=make('img',undefined,'profile-card-image');img.src=url;img.alt='Запропоноване фото';area.append(img);}
          else area.append(make('p','Зображення недоступне: можливо, запит уже розглянуто або замінено.','meta'));
        }catch(err){if(g===generation&&area.isConnected)area.replaceChildren(make('p',safeError(err,'rpc'),'notice'));}
        finally{if(g===generation&&view.isConnected)view.disabled=false;}
      });
      section.append(view,area);
    }
    parent.append(section);
  }

  const profileStates={pending:'На модерації',approved:'Схвалено',returned:'На доопрацюванні',cancelled:'Скасовано'};
  // Venue cards are separate from the organization cover and never set visibility.
  async function vcJPEG(file){
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>16*1024*1024)throw Error();
    const pic=await createImageBitmap(file);
    try{
      if(pic.width*pic.height>50000000)throw Error();
      const c=document.createElement('canvas');
      for(const [width,quality] of [[1440,.84],[1280,.77],[1080,.72],[900,.67],[720,.6],[560,.55]]){
        const s=Math.min(1,width/Math.max(pic.width,pic.height));
        c.width=Math.max(1,Math.round(pic.width*s));c.height=Math.max(1,Math.round(pic.height*s));
        const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(pic,0,0,c.width,c.height);
        const data=c.toDataURL('image/jpeg',quality);
        if(data.startsWith('data:image/jpeg;base64,')&&data.length<218450)return data.split(',')[1];
      }throw Error();
    }finally{pic.close()}
  }
  function vcRender(edit){
    const box=$('vc-previews'),list=edit.photos;box.replaceChildren();
    list.forEach((src,i)=>{
      const item=make('div');
      item.append(VAVenue.gallery([src],'Фото майданчика',true));
      if(i===0)item.append(make('strong','Обкладинка'));
      else item.append(button('На обкладинку',()=>{if(!edit.ready||busy)return;list.unshift(...list.splice(i,1));vcRender(edit)},'vc-control'));
      item.append(button('Вилучити',()=>{if(!edit.ready||busy)return;list.splice(i,1);vcRender(edit);msg('vc-status','')},'vc-control'));
      box.append(item);
    });
    $('vc-files').disabled=!edit.ready||list.length>=6;
    msg('vc-count','Фото · '+list.length+' з 6');
  }
  async function vcOpen(edit,request){
    const org=profileOrg();edit.ready=false;edit.photos=[];edit.version=null;
    $('vc-fields').disabled=true;$('profile-submit').disabled=true;
    for(const id of ['vc-files','vc-desc','vc-cap','vc-access'])$(id).value='';
    vcRender(edit);msg('vc-status','Завантаження…');
    try{
      const card=edit.id||request?await rpc('venue_card_read',{p_city:'kr',p_org:org,p_venue:edit.id,p_request:request}):{photos:[],details:{}};
      if(profileEdit!==edit)return;
      edit.version=card.version||null;edit.photos=card.photos;
      $('vc-desc').value=card.details.description||'';$('vc-cap').value=card.details.capacity||'';
      $('vc-access').value=card.details.accessibility||'';
      edit.ready=true;$('vc-fields').disabled=false;$('profile-submit').disabled=false;
      vcRender(edit);msg('vc-status','');
    }catch{if(profileEdit===edit)msg('vc-status','Не вдалося отримати дані майданчика. Закрийте форму й оновіть список.')}
  }
  async function vcPick(){
    const edit=profileEdit,input=$('vc-files'),files=[...input.files];input.value='';
    if(!edit?.ready||busy||!files.length)return;
    if(files.length+edit.photos.length>6){msg('vc-status','Загалом можна додати до 6 фото.');return}
    edit.ready=false;input.disabled=true;$('profile-submit').disabled=true;
    try{
      const batch=[];
      for(const f of files){
        if(profileEdit!==edit)return;
        msg('vc-status','Обробляємо фото '+(batch.length+1)+' з '+files.length+'…');
        batch.push(await vcJPEG(f));
      }
      if(profileEdit!==edit)return;
      edit.photos.push(...batch);msg('vc-status','');
    }catch{if(profileEdit===edit)msg('vc-status','Вибрані файли не додано. Перевірте формат і розмір кожного фото.')}
    finally{if(profileEdit===edit){edit.ready=true;$('profile-submit').disabled=false;vcRender(edit)}}
  }
  async function vcReview(box,r,approve){
    const target=make('section',undefined,'vc-panel'),g=generation;
    target.append(make('strong','Картка майданчика · фото: '+r.payload.photo_count));
    const area=make('div');target.append(area);box.append(target);
    if(approve)approve.disabled=true;
    const fetchCard=async()=>{
      area.replaceChildren(make('p','Завантаження картки…'));
      try{
        const c=await rpc('venue_card_read',{p_city:'kr',p_org:r.organization_id,p_venue:r.venue_id,p_request:r.id});
        if(g!==generation||!area.isConnected)return;
        area.replaceChildren();VAVenue.details(area,c.details);
        if(c.photos.length)area.append(VAVenue.gallery(c.photos,r.payload.name,true));
        else area.append(make('p','Після схвалення фото не буде.'));
        if(approve)approve.disabled=false;
      }catch{area.replaceChildren(button('Повторити завантаження картки',fetchCard))}
    };
    if(approve&&window.IntersectionObserver){
      const watch=new IntersectionObserver(entries=>{
        if(entries.some(x=>x.isIntersecting)){watch.disconnect();fetchCard()}
      },{rootMargin:'150px'});
      area.append(button('Переглянути картку',()=>{watch.disconnect();fetchCard()}));
      watch.observe(target);
    }else if(approve)await fetchCard();
    else area.append(button('Переглянути картку',fetchCard));
  }
  const profileErrors={
    VA024_IMAGE:'Не вдалося зберегти фото. Виберіть інший файл.',
    VA024_INVALID:'Перевірте дані майданчика та кількість фото.',
    VA_DIRECTORY_INVALID:'Перевірте назву, район та обрані напрями.',
    VA019_URL:'Вкажіть коректне HTTPS-посилання на відповідний сайт або соціальну мережу.',
    VA019_IMAGE:'Фото має бути коректним PNG або JPEG до 1 МБ (до 4096 × 4096 пікселів).',
    VA019_INVALID:'Перевірте опис та посилання.',
    VA_DIRECTORY_STALE:'Дані або стан запиту змінилися. Оновіть список. Якщо запит застарів, поверніть або скасуйте його та подайте зміни повторно.',
    VA_DIRECTORY_PENDING:'Для цієї картки вже є запит на модерації.',
    VA_DIRECTORY_UNCHANGED:'Дані не змінилися.',
    VA_DIRECTORY_DUPLICATE:'Назва або майданчик уже є в довіднику.',
    VA_DIRECTORY_LIMIT:'Забагато запитів за останню годину. Спробуйте пізніше.'
  };
  const profileOrg=()=>activeWorkspace?.kind==='participant'?activeWorkspace.record.id:null;
  const profileCanWrite=()=>!!profileData?.can_write&&writableOrgs().some(o=>o.id===profileOrg());
  function profileClearForm(){
    profileEdit=null;
    if(!profileEnabled)return;
    flip('profile-form',false);$('profile-form').reset();profileCardReset();$('profile-submit').disabled=false;
    $('profile-types').replaceChildren();$('profile-styles').replaceChildren();
  }
  function resetProfile(){
    if(!profileEnabled)return;
    profileSeq++;profileData=null;profileCardData=null;profileOffset=0;profileClearForm();
    for(const id of ['profile-current','profile-venues','profile-requests'])$(id).replaceChildren();
    for(const id of ['profile-panel','profile-participant-view','profile-admin-view','profile-paging','profile-new-venue','nav-profile'])flip(id,false);
    $('profile-filter').value='pending';$('profile-refresh').disabled=false;$('profile-submit').disabled=false;
    msg('profile-message','');
    if(onlyCity)msg('nav-profile','Зміни профілів');
  }
  function profileCount(data){
    if(onlyCity&&isAdmin()&&Number.isSafeInteger(Number(data?.pending_total)))msg('nav-profile','Зміни профілів ('+data.pending_total+')');
  }
  async function refreshProfileCount(){
    if(!profileEnabled||!isAdmin())return;
    const g=generation;
    try{const data=await rpc('admin_directory_changes',{p_city:'kr',p_status:'pending',p_limit:1,p_offset:0});if(g===generation)profileCount(data);}
    catch{if(g===generation)msg('nav-profile','Зміни профілів');}
  }
  function profileLabel(list,code){
    return code==='citywide'?'Усе місто / без постійного майданчика':((list||[]).find(t=>t.code===code)?.name||code||'Не вказано');
  }
  function profileValues(parent,data,kind){
    if(!data){parent.append(make('p','Новий майданчик','meta'));return;}
    const value=(k,v)=>{const p=make('p');p.append(make('strong',k+': '),make('span',v||'Не вказано'));parent.append(p);};
    value('Назва',data.name);value('Район',profileLabel(profileData?.districts,data.district));
    if(kind==='profile'){
      value('Напрями',(data.types||[]).map(x=>profileLabel(profileData?.types,x)).join(', '));
      if(data.music_styles?.length)value('Музичні стилі',data.music_styles.map(x=>profileLabel(profileData?.music_styles,x)).join(', '));
    }else{
      value('Тип',profileLabel(profileData?.venue_types,data.type));value('Адреса',data.address);
    }
    if(typeof data.is_public==='boolean')value('Показ на сайті',data.is_public?'Відкрито':'Приховано');
    if(data.status)value('Статус',orgStatuses[data.status]||data.status);
  }
  function profilePending(kind,id){
    return (profileData?.requests||[]).some(r=>r.status==='pending'&&r.kind===kind&&(r.venue_id||null)===(id||null));
  }
  function profileChecks(id,list,selected,grouped){
    const box=$(id);box.replaceChildren();let group=null;
    for(const t of list||[]){
      if(grouped&&group!==t.group_code){group=t.group_code;box.append(make('h4',groupLabels[group]||group));}
      const label=make('label'),check=make('input');check.type='checkbox';check.value=t.code;check.checked=(selected||[]).includes(t.code);
      label.append(check,make('span',t.name));box.append(label);
    }
  }
  function profileOpenForm(kind,id=null,previous=null,previousId=null){
    if(!profileCanWrite()||busy||profilePending(kind,id))return;
    const record=kind==='profile'?profileData.profile:profileData.venues.find(v=>v.id===id);
    if(id&&!record)return;
    const baseline=record?{...record}:null;if(baseline)delete baseline.id;
    profileEdit={kind,id,baseline};
    const values=previous||baseline||{};
    $('vc-fields').disabled=true;$('profile-submit').disabled=false;
    msg('profile-message','');msg('profile-form-heading',kind==='profile'?'Редагування профілю':id?'Редагування майданчика':'Новий майданчик');
    $('profile-name').value=values.name||'';
    setOptions($('profile-district'),[['','Оберіть район'],...profileData.districts.map(d=>[d.code,d.name]),...(kind==='profile'?[['citywide','Усе місто / без постійного майданчика']]:[])]);
    const def=profileData.profile?.district;
    $('profile-district').value=values.district||(kind==='venue'&&def!=='citywide'?def:'')||'';
    flip('profile-org-fields',kind==='profile');flip('profile-venue-fields',kind==='venue');
    $('profile-venue-type').required=kind==='venue';$('profile-venue-type').disabled=kind!=='venue';
    if(kind==='profile'){
      profileChecks('profile-types',profileData.types,values.types,true);profileChecks('profile-styles',profileData.music_styles,values.music_styles,false);
    }else{
      setOptions($('profile-venue-type'),[['','Оберіть тип'],...profileData.venue_types.map(t=>[t.code,t.name])]);
      $('profile-venue-type').value=values.type||'';$('profile-address').value=values.address||'';
    }
    flip('profile-form',true);$('profile-name').focus();
    if(kind==='profile'){if(profileCardData)profileCardOpen(previous,previousId);else msg('profile-message','Розширені дані картки недоступні. Оновіть профіль. Основні поля можна редагувати.');}else {profileCardReset();vcOpen(profileEdit,previous?.venue_card_changed?previousId:null);}
  }
  function renderProfile(){
    const canWrite=profileCanWrite(),profile=profileData.profile;
    const current=$('profile-current');current.replaceChildren();
    const card=make('article',undefined,'profile-card');card.append(make('h3','Мій профіль'));
    profileValues(card,profile,'profile');
    if(profileCardData)profileCardAppend(card,profileCardData);
    if(canWrite){
      const edit=button('Редагувати профіль',()=>profileOpenForm('profile'));edit.disabled=profilePending('profile',null);card.append(edit);
    }
    current.append(card);
    const venues=$('profile-venues');venues.replaceChildren();
    flip('profile-new-venue',canWrite);$('profile-new-venue').disabled=profilePending('venue',null);
    if(!profileData.venues.length)venues.append(make('p','Власних майданчиків поки немає. Для події можна обрати активний майданчик Простору.','meta'));
    for(const v of profileData.venues){
      const box=make('article',undefined,'profile-card');profileValues(box,v,'venue');
      if(canWrite){const edit=button('Редагувати майданчик',()=>profileOpenForm('venue',v.id));edit.disabled=profilePending('venue',v.id);box.append(edit);}
      venues.append(box);
    }
  }
  async function profileAction(name,args){
    if(busy||intakeBusy||!profileData)return false;
    const g=generation;busy=true;$('profile-submit').disabled=true;$('profile-refresh').disabled=true;msg('profile-message','Запит на сервер…');
    try{
      await rpc(name,args);if(g!==generation)return false;
      return true;
    }catch(err){if(g===generation)msg('profile-message',profileErrors[err.directoryCode]||safeError(err,'rpc'));return false;}
    finally{if(g===generation){busy=false;$('profile-submit').disabled=false;$('profile-refresh').disabled=false;}}
  }
  function renderProfileRequests(){
    const list=$('profile-requests');list.replaceChildren();
    if(!profileData.requests.length)list.append(make('p',onlyCity?'Запитів у цьому розділі немає.':'Запитів поки немає.','meta'));
    for(const r of profileData.requests){
      const card=make('article',undefined,'profile-card profile-'+r.status);
      const kind=r.kind==='profile'?'Зміни профілю':r.venue_id?'Зміни майданчика':'Новий майданчик';
      card.append(make('h3',(onlyCity?r.organization_name+' · ':'')+kind),make('p',(profileStates[r.status]||r.status)+' · '+dateLabel(r.submitted_at),'profile-status'));
      const compare=make('div',undefined,'profile-compare'),before=make('div'),after=make('div');
      before.append(make('strong','Було на момент подання'));after.append(make('strong','Запропоновано'));profileValues(before,r.baseline,r.kind);profileValues(after,r.payload,r.kind);compare.append(before,after);card.append(compare);profileCardAddReview(card,r);
      if(r.note)card.append(make('p','Коментар: '+r.note,'review-banner'));
      const actions=make('div',undefined,'hero-actions');
      if(onlyCity&&isAdmin()&&r.status==='pending'){
        const label=make('label','Коментар (для повернення обов’язковий)');const note=make('textarea',undefined,'profile-note');note.maxLength=1000;note.rows=2;label.append(note);card.append(label);
        const review=async decision=>{
          if(decision==='return'&&!note.value.trim()){msg('profile-message','Вкажіть причину повернення.');note.focus();return;}
          if(decision==='approve'&&!confirm('Схвалити зміни до довідника? Новий майданчик залишиться прихованим на сайті.'))return;
          if(await profileAction('admin_review_directory',{p_city:'kr',p_id:r.id,p_decision:decision,p_note:note.value.trim()||null})){
            await loadProfilePanel('Рішення збережено.');await Promise.all([loadDirectory(),loadWorkspace()]);
          }
        };
        actions.append(button('Схвалити',()=>review('approve'),'action'),button('Повернути',()=>review('return')));
      }else if(profileCanWrite()){
        if(r.status==='pending')actions.append(button('Скасувати запит',async()=>{
          if(confirm('Скасувати цей запит?')&&await profileAction('participant_cancel_directory',{p_city:'kr',p_org:profileOrg(),p_id:r.id}))await loadProfilePanel('Запит скасовано.');
        }));
        if(r.status==='returned'&&!profilePending(r.kind,r.venue_id))actions.append(button('Виправити та подати знову',()=>profileOpenForm(r.kind,r.venue_id,r.payload,r.id)));
      }
      if(r.kind==='venue'&&r.payload?.venue_card_changed&&['pending','returned'].includes(r.status)){
        vcReview(card,r,onlyCity&&r.status==='pending'?actions.firstElementChild:null);
      }
      if(actions.children.length)card.append(actions);
      list.append(card);
    }
  }
  async function loadProfilePanel(success=''){
    if(!profileEnabled||!activeWorkspace||busy||intakeBusy||(!profileOrg()&&!isAdmin()))return;
    const g=generation,seq=++profileSeq;
    profileData=null;profileCardData=null;profileClearForm();for(const id of ['profile-current','profile-venues','profile-requests'])$(id).replaceChildren();
    flip('profile-participant-view',false);flip('profile-admin-view',isAdmin());flip('profile-paging',false);flip('profile-new-venue',false);
    $('profile-refresh').disabled=true;msg('profile-message','Завантаження…');
    try{
      const data=profileOrg()?await rpc('participant_profile',{p_city:'kr',p_org:profileOrg()}):await rpc('admin_directory_changes',{p_city:'kr',p_status:$('profile-filter').value,p_limit:50,p_offset:profileOffset});
      if(g!==generation||seq!==profileSeq)return;
      if(!data||!Array.isArray(data.requests)||!Array.isArray(data.districts)||!Array.isArray(data.types)||!Array.isArray(data.venue_types))throw Error('BAD_RESPONSE');
      profileData=data;
      if(profileOrg()){
        if(!data.profile||!Array.isArray(data.venues))throw Error('BAD_RESPONSE');
        try{const card=await rpc('participant_card',{p_city:'kr',p_org:profileOrg()});if(g===generation&&seq===profileSeq&&card?.details)profileCardData=card;}catch{}
        if(g!==generation||seq!==profileSeq)return;
        flip('profile-participant-view',true);renderProfile();
      }else{
        profileCount(data);flip('profile-paging',true);
        $('profile-prev').disabled=profileOffset===0;$('profile-next').disabled=profileOffset+50>=Number(data.total);
        msg('profile-page',data.total?String(profileOffset+1)+'–'+Math.min(profileOffset+50,Number(data.total))+' з '+data.total:'0');
      }
      renderProfileRequests();msg('profile-message',typeof success==='string'?success:'');
    }catch(err){if(g===generation&&seq===profileSeq){profileData=null;msg('profile-message','Не вдалося завантажити дані. Перевірте міграцію 013. '+safeError(err,'rpc'));}}
    finally{if(g===generation&&seq===profileSeq)$('profile-refresh').disabled=false;}
  }
  function setupProfile(){
    $('vc-files').addEventListener('change',vcPick);
    if(!profileEnabled)return;
    makeDialog('profile-panel',onlyCity?'Зміни профілів та майданчиків':'Профіль та майданчики');
    $('nav-profile').addEventListener('click',()=>{if(activeWorkspace&&!busy&&!intakeBusy&&(profileOrg()||isAdmin())){flip('profile-panel',true);openDialog('profile-panel');profileOffset=0;loadProfilePanel();}});
    $('profile-refresh').addEventListener('click',()=>loadProfilePanel());
    $('profile-new-venue').addEventListener('click',()=>profileOpenForm('venue'));
    $('profile-cancel-form').addEventListener('click',()=>{if(!busy)profileClearForm();});
    $('profile-filter').addEventListener('change',()=>{if(!busy){profileOffset=0;loadProfilePanel();}});
    $('profile-prev').addEventListener('click',()=>{if(!busy&&profileOffset>0){profileOffset-=50;loadProfilePanel();}});
    $('profile-next').addEventListener('click',()=>{if(!busy&&profileData&&profileOffset+50<Number(profileData.total)){profileOffset+=50;loadProfilePanel();}});
    if($('profile-card-file')){
      $('profile-card-file').addEventListener('change',async()=>{
        const file=$('profile-card-file').files[0],edit=profileEdit,g=generation;
        if(!file){profileCardPreview(profileCardSource);return;}
        try{const data=await profileCardFile(file);if(g!==generation||profileEdit!==edit||$('profile-card-file').files[0]!==file)return;
          $('profile-card-remove').checked=false;profileCardPreview(data);msg('profile-card-notice','');
        }catch{if(g===generation&&profileEdit===edit&&$('profile-card-file').files[0]===file){$('profile-card-file').value='';profileCardPreview(profileCardSource);msg('profile-card-notice',profileErrors.VA019_IMAGE);}}
      });
      $('profile-card-remove').addEventListener('change',()=>{if($('profile-card-remove').checked){$('profile-card-file').value='';profileCardPreview(null);}else profileCardPreview(profileCardSource);});
    }
    $('profile-form').addEventListener('submit',async ev=>{
      ev.preventDefault();if(!profileEdit||!profileCanWrite()||busy||profileCardEncoding)return;
      const e=profileEdit,selected=id=>[...$(id).querySelectorAll('input:checked')].map(x=>x.value);
      const payload={name:$('profile-name').value.trim(),district:$('profile-district').value};
      if(e.kind==='profile'){payload.types=selected('profile-types');payload.music_styles=selected('profile-styles');}
      else{payload.type=$('profile-venue-type').value;payload.address=$('profile-address').value.trim();}
      if(payload.name.length<2||!payload.district||e.kind==='profile'&&(!payload.types.length||payload.types.length>10)||e.kind==='venue'&&!payload.type){msg('profile-message','Заповніть обов’язкові поля.');return;}
      if(e.kind==='profile'&&profileCardData){
        if(!profileCardReady)return;
        const g=generation,org=profileOrg(),file=$('profile-card-file').files[0],remove=$('profile-card-remove').checked;
        const card=Object.fromEntries(profileCardKeys.map(k=>[k,$('profile-card-'+k).value.trim()]));
        let img=null;profileCardEncoding=true;$('profile-submit').disabled=true;
        try{if(file)img=await profileCardFile(file);}
        catch{if(g===generation&&profileEdit===e)msg('profile-message',profileErrors.VA019_IMAGE);return;}
        finally{if(g===generation&&profileEdit===e){profileCardEncoding=false;$('profile-submit').disabled=false;}}
        if(g!==generation||profileEdit!==e)return;
        if(await profileAction('participant_submit_profile_card',{p_city:'kr',p_org:org,p_payload:payload,p_baseline:e.baseline,p_card:card,p_card_version:profileCardData.version||null,p_image_action:file?'replace':remove?'remove':'keep',p_image_mime:img?.mime||null,p_image_base64:img?.base64||null,p_source_request:e.cardSource||null}))await loadProfilePanel('Запит надіслано на модерацію.');
      }else if(e.kind==='venue'){
        if(!e.ready)return;
        const details={capacity:$('vc-cap').value,description:$('vc-desc').value.trim(),accessibility:$('vc-access').value.trim()};
        if(await profileAction('participant_submit_venue_card',{p_city:'kr',p_org:profileOrg(),p_venue:e.id,p_payload:payload,p_baseline:e.baseline,p_version:e.version,p_details:details,p_photos:e.photos}))
          await loadProfilePanel('Запит про майданчик надіслано на модерацію.');
      }else if(await profileAction('participant_submit_directory',{p_city:'kr',p_org:profileOrg(),p_kind:e.kind,p_venue:e.id,p_payload:payload,p_baseline:e.baseline}))await loadProfilePanel('Запит надіслано на модерацію.');
    });
  }

  // Service shop is intentionally separated from existing ticketing. This stage
  // only prepares orders; no browser or admin action can mark an order paid.
  let shopData=null,shopOrderData=null,shopView='catalog',shopOffset=0,shopSeq=0,shopRequest=null,shopServiceEdit=null,shopTariffEdit=null,shopDiscountEdit=null,shopQuoteSnapshot=null;
  const shopCart=new Map();
  const shopKindNames={free:'Безоплатна можливість',work:'Платна послуга',module:'Самостійний інструмент'};
  const shopErrors={VA_SHOP_PAID_HISTORY_UNAVAILABLE:'Накопичувальні знижки можна активувати після підключення підтверджених оплат.',VA_SHOP_INVALID:'Перевірте заповнені поля.',VA_SHOP_STALE:'Дані або тариф змінилися. Оновіть каталог і повторіть вибір.',VA_SHOP_CHECKOUT_CLOSED:'Приймання попередніх замовлень не відкрито.',VA_SHOP_LIMIT:'Досягнуто ліміт замовлень або каталогу.',VA_SHOP_ONE_TARIFF:'Оберіть один тариф для кожної послуги.',VA_SHOP_EMAIL_REQUIRED:'Потрібен підтверджений email облікового запису.'};
  const shopOrg=()=>activeWorkspace?.kind==='participant'?activeWorkspace.record:null;
  const shopCanWrite=()=>!!shopOrg()&&writableOrgs().some(o=>o.id===shopOrg().id);
  const shopMoney=minor=>new Intl.NumberFormat('uk-UA',{minimumFractionDigits:2,maximumFractionDigits:2}).format(Number(minor)/100)+' грн';
  const shopFormatQty=n=>Number.isInteger(Number(n))&&Number(n)>=1&&Number(n)<=100?Number(n):1;
  function shopCloseForms(){
    if(!shopEnabled)return;
    shopServiceEdit=null;shopTariffEdit=null;shopDiscountEdit=null;flip('shop-discount-form',false);$('shop-discount-form').reset();$('shop-discount-services').replaceChildren();flip('shop-service-form',false);flip('shop-tariff-form',false);
    $('shop-service-form').reset();$('shop-tariff-form').reset();
  }
  function resetShop(){
    if(!shopEnabled)return;
    shopRouteClear();shopSeq++;shopData=null;shopOrderData=null;shopView='catalog';shopOffset=0;shopRequest=null;shopQuoteSnapshot=null;shopCart.clear();shopCloseForms();
    for(const id of ['shop-free-list','shop-paid-list','shop-module-list','shop-discount-list','shop-cart-lines','shop-checkout-lines','shop-order-list'])$(id).replaceChildren();
    for(const id of ['shop-panel','shop-cart','shop-orders-view','shop-checkout-view','shop-admin-settings','shop-order-filter-wrap'])flip(id,false);
    flip('shop-catalog-view',true);$('shop-order-filter').value='all';
    $('shop-refresh').disabled=false;$('shop-confirm-order').disabled=false;msg('shop-message','');
  }
  function shopShow(view){
    shopView=view;flip('shop-catalog-view',view==='catalog');flip('shop-checkout-view',view==='checkout');flip('shop-orders-view',view==='orders');
    $('shop-catalog-tab').className='action'+(view==='catalog'?'':' secondary');$('shop-orders-tab').className='action'+(view==='orders'?'':' secondary');
  }
  function shopOpenService(s=null){
    if(!isAdmin()||busy||!shopData)return;
    shopCloseForms();shopServiceEdit=s||{id:null,version:0};
    msg('shop-service-heading',s?'Редагування послуги':'Нова послуга');
    $('shop-service-title').value=s?.title||'';$('shop-service-kind').value=s?.kind||'work';$('shop-service-kind').disabled=!!s;
    $('shop-service-description').value=s?.description||'';$('shop-service-visible').checked=s?.visible||false;
    flip('shop-service-form',true);$('shop-service-title').focus();
  }
  function shopOpenTariff(s,t=null){
    if(!isAdmin()||busy||!shopData||s.kind==='free')return;
    shopCloseForms();shopTariffEdit={service:s,tariff:t};
    msg('shop-tariff-heading',t?'Редагування тарифу':'Новий тариф');msg('shop-tariff-service',s.title);
    $('shop-tariff-label').value=t?.label||'';$('shop-tariff-unit').value=t?.unit_label||'';
    $('shop-tariff-terms').value=t?.terms||'';$('shop-tariff-price').value=t?String(Number(t.price_minor)/100):'';
    $('shop-tariff-days').value=t?.duration_days==null?'':String(t.duration_days);$('shop-tariff-days').required=s.kind==='module';
    $('shop-tariff-active').checked=t?.active||false;flip('shop-tariff-form',true);$('shop-tariff-label').focus();
  }
  function shopPriceMinor(value){
    const s=String(value).trim();if(!/^[0-9]{1,7}([.][0-9]{1,2})?$/.test(s))return null;
    const [whole,fraction='']=s.split('.'),minor=Number(whole)*100+Number((fraction+'00').slice(0,2));
    return Number.isSafeInteger(minor)&&minor>=1&&minor<=100000000?minor:null;
  }
  function shopTotals(){let total=0;for(const item of shopCart.values())total+=Number(item.tariff.price_minor)*item.quantity;return total;}
  function shopQuote(){
    const gross=shopTotals(),rules=(shopData?.loyalty_rules||[]).filter(r=>r.active&&r.basis==='order'&&Number(r.threshold_minor)<=gross);
    let discount=0;
    const items=[...shopCart.values()].map(item=>{
      const rule=rules.filter(r=>r.service_ids.includes(item.service.id)).sort((a,b)=>Number(b.percent_bp)-Number(a.percent_bp)||Number(b.threshold_minor)-Number(a.threshold_minor)||(a.id<b.id?-1:a.id>b.id?1:0))[0];
      const line=Number(item.tariff.price_minor)*item.quantity,cut=rule?Math.floor(line*Number(rule.percent_bp)/10000):0;
      discount+=cut;return {...item,discount_minor:cut,discount_rule_title:rule?.title,net_line_minor:line-cut};
    });
    return {gross,discount,total:gross-discount,items,revision:shopData?.loyalty_revision};
  }
  function shopDiscountBasis(){
    const cumulative=$('shop-discount-basis').value==='paid_total';
    $('shop-discount-active').disabled=cumulative;if(cumulative)$('shop-discount-active').checked=false;
    msg('shop-discount-hint',cumulative?'Поки немає підтверджених оплат, накопичувальне правило можна тільки підготувати.':'Позначте потрібні послуги. Правило почне діяти після збереження, якщо ввімкнено.');
  }
  function shopOpenDiscount(r=null){
    if(!isAdmin()||busy||!shopData)return;shopCloseForms();shopDiscountEdit=r||{id:null,version:0};
    msg('shop-discount-heading',r?'Редагування правила':'Нове правило');
    $('shop-discount-title').value=r?.title||'';$('shop-discount-basis').value=r?.basis||'order';
    $('shop-discount-threshold').value=r?String(Number(r.threshold_minor)/100):'';
    $('shop-discount-percent').value=r?String(Number(r.percent_bp)/100):'';
    $('shop-discount-active').checked=r?.active||false;
    const list=$('shop-discount-services');
    for(const service of shopData.services.filter(s=>s.kind!=='free')){
      const label=make('label',undefined,'check'),check=make('input');check.type='checkbox';check.value=service.id;check.checked=!!r?.service_ids.includes(service.id);
      label.append(check,make('span',service.title+(service.kind==='module'?' · інструмент':'')));list.append(label);
    }
    flip('shop-discount-form',true);shopDiscountBasis();$('shop-discount-title').focus();
  }
  function shopRenderRules(){
    const list=$('shop-discount-list');list.replaceChildren();flip('shop-new-discount',isAdmin());
    const names=new Map(shopData.services.map(s=>[s.id,s.title]));
    for(const r of shopData.loyalty_rules){
      const row=make('article',undefined,'shop-card');
      row.append(make('strong',r.title+' · '+String(Number(r.percent_bp)/100)+'%'),make('p',(r.basis==='paid_total'?'Накопичено від ':'Замовлення від ')+shopMoney(r.threshold_minor),'meta'),
      make('p',r.service_ids.map(id=>names.get(id)).filter(Boolean).join(', '),'meta'));
      if(isAdmin()){row.append(make('p',r.active?'Діє':'Неактивне','meta'),button('Редагувати правило',()=>shopOpenDiscount(r)));}
      list.append(row);
    }
    if(!list.children.length)list.append(make('p','Активних правил поки немає.','meta'));
  }
  function shopLines(node,items){
    node.replaceChildren();
    if(!items.length){node.append(make('p','Послуги ще не обрано.','meta'));return;}
    for(const item of items){
      const row=make('div',undefined,'shop-line'),info=make('div');
      info.append(make('strong',item.service.title),make('p',item.tariff.label+' · '+item.quantity+' × '+shopMoney(item.tariff.price_minor)+' / '+item.tariff.unit_label,'meta'));
      if(item.tariff.terms)info.append(make('p',item.tariff.terms,'meta'));
      if(item.discount_minor>0)info.append(make('p','Знижка: −'+shopMoney(item.discount_minor)+(item.discount_rule_title?' · '+item.discount_rule_title:''),'meta'));
      row.append(info,make('strong',shopMoney(item.net_line_minor??Number(item.tariff.price_minor)*item.quantity)));node.append(row);
    }
  }
  function shopRenderCart(){
    if(isAdmin()||!shopData)return;
    const q=shopQuote(),items=q.items;shopLines($('shop-cart-lines'),items);msg('shop-cart-gross',shopMoney(q.gross));msg('shop-cart-discount',shopMoney(q.discount));msg('shop-cart-total',shopMoney(q.total));
    $('shop-checkout').disabled=!items.length||!shopCanWrite();
    msg('shop-cart-hint',shopData.prepare_orders?'Можна оформити попереднє замовлення; онлайн-оплата ще не підключена.':'Перегляд цін доступний. Приймання замовлень ще не відкрито.');
  }
  function shopReconcileCart(){
    for(const [id,item] of shopCart){
      const s=shopData?.services.find(x=>x.id===id),t=s?.tariffs.find(x=>x.id===item.tariff.id);
      if(!s||!t||!s.orderable||!t.active||t.version!==item.tariff.version||s.version!==item.service.version){shopCart.delete(id);shopRequest=null;}
      else shopCart.set(id,{service:s,tariff:t,quantity:item.quantity});
    }
  }
  function shopRenderCatalog(){
    const admin=isAdmin(),free=$('shop-free-list'),paid=$('shop-paid-list'),module=$('shop-module-list');free.replaceChildren();paid.replaceChildren();module.replaceChildren();
    for(const svc of shopData.services){
      const node=make(svc.kind==='free'?'article':'details',undefined,'shop-card');
      node.append(make(svc.kind==='free'?'strong':'summary',svc.title));
      if(svc.description)node.append(make('p',svc.description,'meta'));
      if(admin){
        node.append(make('p',shopKindNames[svc.kind]+' · '+(svc.visible?'Показується':'Приховано'),'meta'));
        const actions=make('div',undefined,'hero-actions');actions.append(button('Редагувати послугу',()=>shopOpenService(svc)));
        if(svc.kind!=='free')actions.append(button('+ Додати тариф',()=>shopOpenTariff(svc),'action'));
        node.append(actions);
      }
      const selections=[];
      if(svc.kind!=='free'){
        if(svc.kind==='module')node.append(make('p','Модуль готується. Замовлення недоступне.','meta'));
        if(!svc.tariffs.length)node.append(make('p','Тарифи ще не налаштовані.','meta'));
        for(const tariff of svc.tariffs){
          const area=make('div',undefined,'shop-tariff');
          const price=shopMoney(tariff.price_minor)+' / '+tariff.unit_label;
          if(!admin&&svc.orderable&&tariff.active&&shopCanWrite()){
            const label=make('label',undefined,'check'),check=make('input');check.type='checkbox';
            const prev=shopCart.get(svc.id);check.checked=prev?.tariff.id===tariff.id;
            label.append(check,make('span',tariff.label+' · '+price));area.append(label);
            const qtyLabel=make('label',undefined,'field'),qty=make('input');qty.type='number';qty.min='1';qty.max='100';qty.step='1';qty.value=String(check.checked?prev.quantity:1);
            qtyLabel.append(make('span','Кількість'),qty);qtyLabel.hidden=!check.checked;area.append(qtyLabel);
            selections.push({check,qtyLabel});
            check.addEventListener('change',()=>{
              if(busy)return;
              if(check.checked){
                for(const other of selections)if(other.check!==check){other.check.checked=false;other.qtyLabel.hidden=true;}
                qtyLabel.hidden=false;shopCart.set(svc.id,{service:svc,tariff,quantity:shopFormatQty(qty.value)});
              }else{qtyLabel.hidden=true;if(shopCart.get(svc.id)?.tariff.id===tariff.id)shopCart.delete(svc.id);}
              shopRequest=null;shopRenderCart();
            });
            qty.addEventListener('change',()=>{qty.value=String(shopFormatQty(qty.value));if(check.checked){shopCart.set(svc.id,{service:svc,tariff,quantity:Number(qty.value)});shopRequest=null;shopRenderCart();}});
          }else area.append(make('strong',tariff.label+' · '+price+(admin&&!tariff.active?' · Приховано':'')));
          if(tariff.duration_days)area.append(make('p','Тривалість: '+tariff.duration_days+' дн.','meta'));
          if(tariff.terms)area.append(make('p',tariff.terms,'meta'));
          if(admin)area.append(button('Редагувати тариф',()=>shopOpenTariff(svc,tariff)));
          node.append(area);
        }
      }
      (svc.kind==='free'?free:svc.kind==='module'?module:paid).append(node);
    }
    if(!free.children.length)free.append(make('p','Безоплатні можливості ще не налаштовані.','meta'));
    if(!paid.children.length)paid.append(make('p','Прейскурант платних послуг готується.','meta'));
    if(!module.children.length)module.append(make('p','Тарифи інструментів готуються.','meta'));shopRenderRules();flip('shop-cart',!admin);if(!admin)shopRenderCart();
  }
  async function shopLoadCatalog(success=''){
    if(!shopEnabled||!activeWorkspace||busy||intakeBusy||(!shopOrg()&&!isAdmin()))return;
    const g=generation,seq=++shopSeq;
    shopCloseForms();shopData=null;shopShow('catalog');flip('shop-admin-settings',isAdmin());flip('shop-cart',false);
    $('shop-free-list').replaceChildren();$('shop-paid-list').replaceChildren();$('shop-module-list').replaceChildren();$('shop-discount-list').replaceChildren();shopQuoteSnapshot=null;msg('shop-message','Завантаження…');$('shop-refresh').disabled=true;
    try{
      const data=shopOrg()?await rpc('shop_catalog',{p_city:'kr',p_org:shopOrg().id}):await rpc('shop_admin_catalog',{p_city:'kr'});
      if(g!==generation||seq!==shopSeq)return;
      if(!data||!Array.isArray(data.services)||!Array.isArray(data.loyalty_rules)||!Number.isSafeInteger(Number(data.loyalty_revision)))throw Error('BAD_RESPONSE');
      shopData=data;if(isAdmin())$('shop-prepare-enabled').checked=data.prepare_orders===true;
      shopReconcileCart();shopRenderCatalog();msg('shop-message',typeof success==='string'?success:'');
    }catch(err){if(g===generation&&seq===shopSeq){shopData=null;msg('shop-message','Каталог недоступний. Перевірте міграцію 016. '+safeError(err,'rpc'));}}
    finally{if(g===generation&&seq===shopSeq)$('shop-refresh').disabled=false;}
  }
  function shopCheckout(){
    if(!shopCanWrite()||busy||!shopData||!shopCart.size)return;
    shopShow('checkout');const quote=shopQuote();shopQuoteSnapshot=quote;shopLines($('shop-checkout-lines'),quote.items);msg('shop-checkout-gross',shopMoney(quote.gross));msg('shop-checkout-discount',shopMoney(quote.discount));msg('shop-checkout-total',shopMoney(quote.total));
    msg('shop-checkout-org','Організація: '+shopOrg().name);msg('shop-checkout-email','Email: '+email);
    $('shop-confirm-order').disabled=!shopData.can_order||shopTotals()>1000000000;
    msg('shop-message',shopData.can_order?'':'Приймання попередніх замовлень не відкрито.');
  }
  async function shopAction(name,args){
    if(busy||intakeBusy||!activeWorkspace)return null;
    const g=generation;busy=true;$('shop-refresh').disabled=true;$('shop-confirm-order').disabled=true;msg('shop-message','Запит на сервер…');
    try{const result=await rpc(name,args);if(g!==generation)return null;return result;}
    catch(err){if(g===generation)msg('shop-message',shopErrors[err.shopCode]||safeError(err,'rpc'));return null;}
    finally{if(g===generation){busy=false;$('shop-refresh').disabled=false;$('shop-confirm-order').disabled=!(shopData?.can_order);}}
  }
  function shopRenderOrders(){
    const list=$('shop-order-list');list.replaceChildren();
    if(!shopOrderData.orders.length)list.append(make('p','Замовлень поки немає.','meta'));
    for(const o of shopOrderData.orders){
      const node=make('article',undefined,'shop-card'),top=make('strong',o.status==='cancelled'?'Скасовано':'Підготовлено · не оплачено');
      node.append(top,make('p',o.number+' · '+dateLabel(o.created_at),'meta'));
      if(isAdmin())node.append(make('p',o.organization_name+' · '+o.email,'meta'));
      const items=(o.items||[]).map(i=>({service:{title:i.service_title},tariff:{label:i.tariff_label,unit_label:i.unit_label,price_minor:i.price_minor,terms:i.terms},quantity:i.quantity,discount_minor:i.discount_minor,discount_rule_title:i.discount_rule_title,net_line_minor:i.net_line_minor}));
      const box=make('div');shopLines(box,items);node.append(box,make('p','До знижки: '+shopMoney(o.gross_minor??o.total_minor)+' · Знижка: '+shopMoney(o.discount_minor??0),'meta'),make('strong','Разом: '+shopMoney(o.total_minor)));
      if(o.status==='prepared'&&(isAdmin()||shopCanWrite())){
        const actions=make('div',undefined,'hero-actions');
        actions.append(button('Скасувати замовлення',async()=>{if(!confirm('Скасувати цей попередній розрахунок?'))return;if(await shopAction('shop_cancel_order',{p_city:'kr',p_org:o.organization_id,p_id:o.id}))await shopLoadOrders('Замовлення скасовано.');}));
        node.append(actions);
      }
      list.append(node);
    }
    $('shop-prev').disabled=shopOffset===0;$('shop-next').disabled=shopOffset+50>=Number(shopOrderData.total);
    msg('shop-page',shopOrderData.total?String(shopOffset+1)+'–'+Math.min(shopOffset+50,Number(shopOrderData.total))+' з '+shopOrderData.total:'0');
  }
  async function shopLoadOrders(success=''){
    if(!shopEnabled||!activeWorkspace||busy||intakeBusy||(!shopOrg()&&!isAdmin()))return;
    const g=generation,seq=++shopSeq;shopOrderData=null;shopCloseForms();shopShow('orders');flip('shop-order-filter-wrap',isAdmin());
    $('shop-order-list').replaceChildren();$('shop-refresh').disabled=true;msg('shop-message','Завантаження…');
    try{
      const data=shopOrg()?await rpc('shop_orders',{p_city:'kr',p_org:shopOrg().id,p_limit:50,p_offset:shopOffset}):await rpc('shop_admin_orders',{p_city:'kr',p_status:$('shop-order-filter').value,p_limit:50,p_offset:shopOffset});
      if(g!==generation||seq!==shopSeq)return;
      if(!data||!Array.isArray(data.orders))throw Error('BAD_RESPONSE');
      shopOrderData=data;shopRenderOrders();msg('shop-message',typeof success==='string'?success:'');
    }catch(err){if(g===generation&&seq===shopSeq)msg('shop-message',safeError(err,'rpc'));}
    finally{if(g===generation&&seq===shopSeq)$('shop-refresh').disabled=false;}
  }
  function shopRouteClear(){
    if(window.history&&window.location?.hash==='#services')window.history.replaceState(null,'',window.location.pathname+window.location.search);
  }
  function shopExit(){
    if(busy||intakeBusy)return;
    flip('shop-panel',false);flip('cabinet-nav',!!activeWorkspace);shopRouteClear();
  }
  function shopOpen(view='catalog',context=''){
    if(!shopEnabled||!activeWorkspace||busy||intakeBusy||(!shopOrg()&&!isAdmin()))return;
    closeAllDialogs();flip('cabinet-nav',false);flip('shop-panel',true);shopOffset=0;
    flip('shop-ad-context',context==='advertising');$('shop-paid-column').className='shop-column'+(context==='advertising'?' shop-column-emphasis':'');
    if(window.history&&window.location?.hash!=='#services')window.history.pushState(null,'','#services');
    window.scrollTo?.(0,0);
    if(view==='orders')shopLoadOrders();else shopLoadCatalog();
  }
  function setupShop(){
    if(!shopEnabled)return;
    $('shop-back-cabinet').addEventListener('click',shopExit);
    window.addEventListener?.('popstate',()=>{
      if(!activeWorkspace)return;
      if(window.location?.hash==='#services'&&$('shop-panel').hidden)shopOpen();
      else if(window.location?.hash!=='#services'&&!$('shop-panel').hidden){
        if(busy||intakeBusy)window.history?.pushState(null,'','#services');else shopExit();
      }
    });
    const catalogButton=$(onlyCity?'admin-service-tariffs':'participant-module-service-market');
    const ordersButton=$(onlyCity?'admin-service-finance':'participant-module-finance');
    catalogButton?.addEventListener('click',()=>shopOpen());ordersButton?.addEventListener('click',()=>shopOpen('orders'));
    $('shop-catalog-tab').addEventListener('click',()=>shopLoadCatalog());$('shop-orders-tab').addEventListener('click',()=>{shopOffset=0;shopLoadOrders();});
    $('shop-refresh').addEventListener('click',()=>shopView==='orders'?shopLoadOrders():shopLoadCatalog());
    $('shop-new-service').addEventListener('click',()=>shopOpenService());$('shop-service-cancel').addEventListener('click',()=>{if(!busy)shopCloseForms();});$('shop-tariff-cancel').addEventListener('click',()=>{if(!busy)shopCloseForms();});
    $('shop-prepare-save').addEventListener('click',async()=>{
      if(!isAdmin()||!shopData||busy)return;
      const enabled=$('shop-prepare-enabled').checked;if(enabled&&!confirm('Відкрити оформлення попередніх замовлень без реальної оплати?'))return;
      if(await shopAction('shop_admin_prepare_orders',{p_city:'kr',p_enabled:enabled}))await shopLoadCatalog('Налаштування збережено.');
    });
    $('shop-service-form').addEventListener('submit',async ev=>{
      ev.preventDefault();if(!isAdmin()||!shopServiceEdit||busy)return;
      const e=shopServiceEdit,params={p_city:'kr',p_id:e.id,p_version:e.version,p_title:$('shop-service-title').value.trim(),p_description:$('shop-service-description').value.trim(),p_kind:$('shop-service-kind').value,p_visible:$('shop-service-visible').checked};
      if(params.p_title.length<2){msg('shop-message','Вкажіть назву послуги.');return;}
      if(await shopAction('shop_admin_save_service',params))await shopLoadCatalog('Послугу збережено.');
    });
    $('shop-tariff-form').addEventListener('submit',async ev=>{
      ev.preventDefault();if(!isAdmin()||!shopTariffEdit||busy)return;
      const e=shopTariffEdit,price=shopPriceMinor($('shop-tariff-price').value),days=$('shop-tariff-days').value.trim();
      if(price===null||days&&(!Number.isInteger(Number(days))||Number(days)<1||Number(days)>365)||e.service.kind==='module'&&!days){msg('shop-message','Перевірте ціну та тривалість.');return;}
      const params={p_city:'kr',p_service:e.service.id,p_id:e.tariff?.id||null,p_version:e.tariff?.version||0,p_label:$('shop-tariff-label').value.trim(),p_unit:$('shop-tariff-unit').value.trim(),p_terms:$('shop-tariff-terms').value.trim(),p_days:days?Number(days):null,p_price_minor:price,p_active:$('shop-tariff-active').checked};
      if(params.p_label.length<2||!params.p_unit){msg('shop-message','Заповніть назву та одиницю розрахунку.');return;}
      if(await shopAction('shop_admin_save_tariff',params))await shopLoadCatalog('Тариф збережено.');
    });
    $('shop-new-discount').addEventListener('click',()=>shopOpenDiscount());$('shop-discount-cancel').addEventListener('click',()=>{if(!busy)shopCloseForms();});$('shop-discount-basis').addEventListener('change',shopDiscountBasis);
    $('shop-discount-form').addEventListener('submit',async ev=>{
      ev.preventDefault();if(!isAdmin()||!shopDiscountEdit||busy)return;
      const r=shopDiscountEdit,threshold=shopPriceMinor($('shop-discount-threshold').value),bp=shopPriceMinor($('shop-discount-percent').value),ids=$('shop-discount-services').querySelectorAll('input');
      const params={p_city:'kr',p_id:r.id,p_version:r.version,p_title:$('shop-discount-title').value.trim(),p_basis:$('shop-discount-basis').value,p_threshold_minor:threshold,p_percent_bp:bp,p_service_ids:Array.from(ids).filter(n=>n.checked).map(n=>n.value),p_active:$('shop-discount-active').checked};
      if(!threshold||!bp||bp>9900||!params.p_service_ids.length||params.p_title.length<2){msg('shop-message','Вкажіть назву, суму, знижку та послуги.');return;}
      if(await shopAction('shop_admin_save_discount',params))await shopLoadCatalog('Правило збережено.');
    });
    $('shop-checkout').addEventListener('click',shopCheckout);$('shop-back').addEventListener('click',()=>{if(!busy){shopShow('catalog');msg('shop-message','');}});
    $('shop-confirm-order').addEventListener('click',async()=>{
      if(busy||!shopCanWrite()||!shopData?.can_order||!shopCart.size||shopView!=='checkout'||!shopQuoteSnapshot)return;
      if(shopTotals()>1000000000)return;
      try{shopRequest=shopRequest||crypto.randomUUID();}catch{msg('shop-message','Не вдалося підготувати ідентифікатор замовлення. Оновіть браузер.');return;}
      const items=[...shopCart.values()].map(i=>({tariff_id:i.tariff.id,version:i.tariff.version,service_version:i.service.version,quantity:i.quantity}));
      const result=await shopAction('shop_create_order_v2',{p_city:'kr',p_org:shopOrg().id,p_request:shopRequest,p_items:items,p_loyalty_revision:shopQuoteSnapshot.revision,p_expected_total:shopQuoteSnapshot.total});
      if(result){shopRequest=null;shopQuoteSnapshot=null;shopCart.clear();shopOffset=0;await shopLoadOrders('Попереднє замовлення зафіксовано. Оплата ще не підключена.');}
    });
    $('shop-order-filter').addEventListener('change',()=>{if(!busy){shopOffset=0;shopLoadOrders();}});
    $('shop-prev').addEventListener('click',()=>{if(!busy&&shopOffset>0){shopOffset-=50;shopLoadOrders();}});
    $('shop-next').addEventListener('click',()=>{if(!busy&&shopOrderData&&shopOffset+50<Number(shopOrderData.total)){shopOffset+=50;shopLoadOrders();}});
    $('event-open-shop')?.addEventListener('click',()=>{if(!busy&&eventMode()==='paid_ad'){closeDraft();closeDialog('read-panel');shopOpen('catalog','advertising');}});
  }

  // Ticketing intake: only a request; the real seance and visual editors stay internal.
  let saleData=null,saleOffset=0,saleSeq=0,saleReviewRecord=null,saleReplace=null,saleRequestId=null;
  const saleStates={pending:'Очікує розгляду',returned:'На уточненні',agreed:'Умови погоджено · продаж не запущено',cancelled:'Скасовано',superseded:'Замінено новою заявкою'};
  const saleErrors={VA_SALE_INVALID:'Перевірте поля заявки.',VA_SALE_QUOTA:'Перевірте ряди, місця та номінали квоти.',VA_SALE_DUPLICATE_SEAT:'Місце вказане двічі.',VA_SALE_POSTER:'Потрібен оригінал PNG/JPEG до 1 МБ.',VA_SALE_DATE:'Вкажіть майбутню дату події.',VA_SALE_STALE:'Заявка змінилася. Оновіть список.',VA_SALE_LIMIT:'Досягнуто ліміт заявок. Зверніться до адміністратора.',VA_SALE_DUPLICATE_REQUEST:'Така заявка на подію вже існує.',VA_SALE_AGREEMENT:'Вкажіть реквізити, винагороду та умови розрахунку.'};
  const saleOrg=()=>activeWorkspace?.kind==='participant'?activeWorkspace.record.id:null;
  const saleCanWrite=()=>!!saleOrg()&&writableOrgs().some(o=>o.id===saleOrg());
  const saleAllowed=()=>!!saleOrg()||isAdmin();
  function saleCloseForms(){
    saleReviewRecord=null;saleReplace=null;saleRequestId=null;
    for(const id of ['sale-form','sale-review-form']){flip(id,false);$(id).reset();}
    $('sale-quota').replaceChildren();$('sale-review-summary').replaceChildren();
    msg('sale-quota-total','');flip('sale-agreement-fields',false);
  }
  function resetSale(){
    if(!saleEnabled)return;
    saleSeq++;saleData=null;saleOffset=0;saleCloseForms();$('sale-list').replaceChildren();$('sale-filter').value='all';
    flip('sale-panel',false);flip('new-event-route',false);flip('nav-sale',false);
    $('sale-refresh').disabled=false;$('sale-submit').disabled=false;$('sale-review-save').disabled=false;msg('sale-message','');
  }
  function saleSeats(value){
    const out=[],seen=new Set();
    for(const piece of String(value).trim().replace(/[–—]/g,'-').split(',')){
      const m=piece.trim().match(/^([1-9][0-9]{0,3})(?:\s*-\s*([1-9][0-9]{0,3}))?$/);
      if(!m)throw Error('Вкажіть місця числами через кому або діапазоном.');
      const start=Number(m[1]),end=m[2]?Number(m[2]):start;
      if(end<start||end-start>=500)throw Error('Перевірте діапазон місць.');
      for(let seat=start;seat<=end;seat++){if(seen.has(seat))throw Error('Місце вказано повторно.');seen.add(seat);out.push(seat);if(out.length>500)throw Error('До 500 місць у позиції.');}
    }
    return out.sort((a,b)=>a-b);
  }
  function saleQuota(){
    let count=0,total=0;const lines=[],seen=new Set();
    for(const row of $('sale-quota').children){
      const field=name=>row.querySelector('[data-field="'+name+'"]').value.trim();
      const sector=field('sector'),label=field('row'),price=shopPriceMinor(field('price')),seats=saleSeats(field('seats'));
      if(!sector||!label||price===null||price>10000000)throw Error('Вкажіть сектор, ряд, місця та ціну до 100 000 грн.');
      for(const seat of seats){const key=JSON.stringify([sector.toLowerCase().replace(/\s+/g,' '),label.toLowerCase().replace(/\s+/g,' '),seat]);if(seen.has(key))throw Error('Одне місце вказано в різних позиціях.');seen.add(key);}
      count+=seats.length;total+=price*seats.length;if(count>2000||total>20000000000)throw Error('Завелика квота.');
      lines.push({sector,row:label,seats,price_minor:price});
    }
    if(!lines.length)throw Error('Додайте хоча б одну позицію квоти.');
    return {lines,count,total};
  }
  function saleQuotaTotal(){try{const q=saleQuota();msg('sale-quota-total',q.count+' місць · номінальна сума квоти '+shopMoney(q.total));}catch{msg('sale-quota-total','Заповніть усі позиції квоти.');}}
  function saleAddRow(line={}){
    if($('sale-quota').children.length>=80)return;
    const row=make('div',undefined,'sale-quota-row');
    for(const [key,label,value,max,placeholder] of [
      ['sector','Сектор / зал',line.sector||'Партер',60,'Партер'],['row','Ряд',line.row||'',30,'1'],
      ['seats','Місця',(line.seats||[]).join(', '),3000,'1-10, 12'],['price','Ціна, грн',line.price_minor!=null?String(Number(line.price_minor)/100):'',12,'200']
    ]){
      const wrap=make('label',undefined,'field'+(key==='seats'?' sale-seats':'')),input=make('input');input.dataset.field=key;input.value=value;input.placeholder=placeholder;input.maxLength=max;input.required=true;
      if(key==='price'){input.type='number';input.min='0.01';input.max='100000';input.step='0.01';}
      input.addEventListener('input',()=>{saleRequestId=null;saleQuotaTotal();});wrap.append(make('span',label),input);row.append(wrap);
    }
    row.append(button('Прибрати',()=>{if(!busy&&$('sale-quota').children.length>1){row.remove();saleRequestId=null;saleQuotaTotal();}},'action secondary'));
    $('sale-quota').append(row);saleQuotaTotal();
  }
  function saleOpenForm(r=null){
    if(!saleCanWrite()||busy)return;saleCloseForms();saleReplace=r?.id||null;
    msg('sale-form-heading',r?'Нова версія заявки':'Заявка на продаж квитків');
    $('sale-title').value=r?.title||'';$('sale-venue').value=r?.venue_name||(options?.venues.length===1?options.venues[0].name:'');
    $('sale-date').value=localInput(r?.starts_at||null);$('sale-production').value=r?.production_kind||'own';$('sale-description').value=r?.description||'';
    if(r?.quota?.length)for(const line of r.quota)saleAddRow(line);else saleAddRow();
    flip('sale-form',true);msg('sale-message',r?'Внесіть уточнення та повторно додайте вихідне зображення. Попередня заявка залишиться в історії.':'');$('sale-title').focus();
  }
  function saleQuotaView(r){
    const node=make('div',undefined,'shop-box');node.append(make('strong','Квота: '+r.quota_count+' місць · '+shopMoney(r.quota_value_minor)));
    for(const line of r.quota||[])node.append(make('p',line.sector+' / ряд '+line.row+' · місця '+line.seats.join(', ')+' · '+shopMoney(line.price_minor)+' за місце','meta'));
    return node;
  }
  function saleAgreementView(r){
    const node=make('div',undefined,'shop-box');node.append(make('strong','Погоджені умови'),
    make('p','Договір: '+r.agreement_ref),make('p','Винагорода VA: '+String(Number(r.commission_bp)/100)+'%'),
    make('p','Розрахунок: '+(r.settlement_condition==='event_confirmed'?'після підтвердження проведення події':'за умовами договору')));
    if(r.settlement_notes)node.append(make('p',r.settlement_notes));
    node.append(make('p','Це зафіксовані умови, не фактичне нарахування. Квитковий сеанс готує VA.','meta'));return node;
  }
  function saleReviewMode(){
    const agreed=$('sale-decision').value==='agreed';flip('sale-agreement-fields',agreed);
    for(const id of ['sale-agreement-ref','sale-commission','sale-admin-confirm']){$(id).required=agreed;$(id).disabled=!agreed;}
  }
  function saleOpenReview(r){
    if(!isAdmin()||busy||r.status!=='pending')return;saleCloseForms();saleReviewRecord=r;msg('sale-review-title','Рішення: '+r.title);
    $('sale-review-summary').append(make('p',r.organization_name+' · '+r.venue_name+' · '+dateLabel(r.starts_at)),saleQuotaView(r));
    $('sale-decision').value='returned';saleReviewMode();flip('sale-review-form',true);$('sale-decision').focus();
  }
  async function saleAction(name,args){
    if(busy||intakeBusy||!activeWorkspace)return null;const g=generation;busy=true;$('sale-refresh').disabled=true;$('sale-submit').disabled=true;$('sale-review-save').disabled=true;msg('sale-message','Запит на сервер…');
    try{const data=await rpc(name,args);return g===generation?data:null;}
    catch(err){if(g===generation)msg('sale-message',saleErrors[err.saleCode]||safeError(err,'rpc'));return null;}
    finally{if(g===generation){busy=false;$('sale-refresh').disabled=false;$('sale-submit').disabled=false;$('sale-review-save').disabled=false;}}
  }
  async function saleDownload(r){
    if(busy)return;const data=await saleAction('sale_get_poster',{p_city:'kr',p_id:r.id});
    if(!data)return;
    try{
      if(!['image/png','image/jpeg'].includes(data.mime)||typeof data.base64!=='string'||data.base64.length>1420000)throw Error('POSTER');
      const bytes=Uint8Array.from(atob(data.base64.replace(/\s/g,'')),c=>c.charCodeAt(0)),blob=new Blob([bytes],{type:data.mime});
      const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='VA-poster-'+r.id+(data.mime==='image/png'?'.png':'.jpg');
      document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);msg('sale-message','Вихідне зображення підготовлено до завантаження.');
    }catch{msg('sale-message','Не вдалося завантажити файл.');}
  }
  function saleRender(){
    const list=$('sale-list');list.replaceChildren();
    if(!saleData.requests.length)list.append(make('p','Заявок немає.','meta'));
    for(const r of saleData.requests){
      const node=make('article',undefined,'shop-card');node.append(make('strong',r.title),
      make('p',saleStates[r.status]||r.status,'meta'),make('p',(isAdmin()?r.organization_name+' · ':'')+r.venue_name+' · '+dateLabel(r.starts_at)),
      make('p',eventProductionNames[r.production_kind]||r.production_kind,'meta'),make('p',r.description),saleQuotaView(r));
      if(r.decision_note)node.append(make('p','Коментар: '+r.decision_note,'review-banner'));
      if(r.agreement_ref){node.append(saleAgreementView(r));node.append(make('p','Наступний крок: VA готує афішу та сеанс у власних редакторах. Переданий файл не публікується напряму.','meta'));}
      const actions=make('div',undefined,'hero-actions');
      if(r.poster_mime)actions.append(button('Завантажити вихідне зображення',()=>saleDownload(r)));
      if(isAdmin()&&r.status==='pending')actions.append(button('Розглянути заявку →',()=>saleOpenReview(r),'action'));
      if(saleCanWrite()&&r.status==='returned')actions.append(button('Подати уточнену заявку',()=>saleOpenForm(r),'action'));
      if((saleCanWrite()||isAdmin())&&['pending','returned'].includes(r.status))actions.append(button('Скасувати заявку',async()=>{if(!confirm('Скасувати цю заявку на продаж?'))return;if(await saleAction('sale_cancel_request',{p_city:'kr',p_org:r.organization_id,p_id:r.id,p_version:r.version}))await saleLoad('Заявку скасовано.');}));
      node.append(actions);list.append(node);
    }
    $('sale-prev').disabled=saleOffset<=0;$('sale-next').disabled=saleOffset+30>=Number(saleData.total);
    msg('sale-page',saleData.total?String(saleOffset+1)+'–'+Math.min(saleOffset+30,Number(saleData.total))+' з '+saleData.total:'0');
    if(isAdmin())msg('nav-sale','Заявки на продаж VA'+(Number(saleData.pending_count)>0?' ('+saleData.pending_count+')':''));
  }
  async function saleLoad(success=''){
    if(!saleAllowed()||busy||intakeBusy)return;
    const g=generation,seq=++saleSeq;saleCloseForms();saleData=null;$('sale-list').replaceChildren();$('sale-refresh').disabled=true;msg('sale-message','Завантаження…');
    try{
      const data=await rpc('sale_list_requests',{p_city:'kr',p_org:saleOrg(),p_status:$('sale-filter').value,p_limit:30,p_offset:saleOffset});
      if(g!==generation||seq!==saleSeq)return null;
      if(!data||!Array.isArray(data.requests))throw Error('BAD_RESPONSE');saleData=data;saleRender();msg('sale-message',success);return data;
    }catch(err){if(g===generation&&seq===saleSeq)msg('sale-message','Перевірте міграцію 017. '+safeError(err,'rpc'));return null;}
    finally{if(g===generation&&seq===saleSeq)$('sale-refresh').disabled=false;}
  }
  async function saleOpen(newForm=false){
    if(!saleAllowed()||busy||intakeBusy)return;flip('sale-panel',true);flip('sale-new',saleCanWrite());openDialog('sale-panel');saleOffset=0;$('sale-filter').value=isAdmin()?'pending':'all';
    const g=generation;const data=await saleLoad();if(data&&newForm&&g===generation&&dialogs.get('sale-panel')?.open)saleOpenForm();
  }
  function openEventRoute(){
    if(!saleEnabled||!saleCanWrite()||busy||intakeBusy)return;flip('new-event-route',true);$('route-free').disabled=!options?.venues.length;openDialog('new-event-route');
  }
  async function refreshSaleCount(){
    if(!saleEnabled||!isAdmin())return;const g=generation;
    try{const data=await rpc('sale_list_requests',{p_city:'kr',p_org:null,p_status:'pending',p_limit:1,p_offset:0});if(g===generation)msg('nav-sale','Заявки на продаж VA'+(Number(data.pending_count)>0?' ('+data.pending_count+')':''));}catch{}
  }
  function setupSale(){
    if(!saleEnabled)return;
    makeDialog('new-event-route','Нова подія');makeDialog('sale-panel','Продаж квитків VA');
    $('nav-sale').addEventListener('click',()=>saleOpen());$('sale-new').addEventListener('click',()=>saleOpenForm());
    $('route-free').addEventListener('click',()=>{closeDialog('new-event-route');openDialog('read-panel');openDraft();$('event-mode').value='free';updateEventMode();});
    $('route-va').addEventListener('click',()=>{closeDialog('new-event-route');closeDialog('read-panel');saleOpen(true);});
    $('route-ad').addEventListener('click',()=>{closeDialog('new-event-route');closeDialog('read-panel');shopOpen('catalog','advertising');});
    $('event-open-sale')?.addEventListener('click',()=>{if(!busy&&eventMode()==='va_sale'){closeDraft();closeDialog('read-panel');saleOpen(true);}});
    $('sale-refresh').addEventListener('click',()=>saleLoad());$('sale-filter').addEventListener('change',()=>{if(!busy){saleOffset=0;saleLoad();}});
    $('sale-prev').addEventListener('click',()=>{if(!busy&&saleOffset>=30){saleOffset-=30;saleLoad();}});
    $('sale-next').addEventListener('click',()=>{if(!busy&&saleData&&saleOffset+30<Number(saleData.total)){saleOffset+=30;saleLoad();}});
    $('sale-add-row').addEventListener('click',()=>{if(!busy){saleRequestId=null;saleAddRow();}});
    for(const id of ['sale-title','sale-venue','sale-date','sale-production','sale-description','sale-poster','sale-confirm-organizer'])$(id).addEventListener('change',()=>{saleRequestId=null;});
    $('sale-cancel-form').addEventListener('click',()=>{if(!busy)saleCloseForms();});$('sale-review-cancel').addEventListener('click',()=>{if(!busy)saleCloseForms();});
    $('sale-decision').addEventListener('change',saleReviewMode);
    $('sale-form').addEventListener('submit',async ev=>{
      ev.preventDefault();if(!saleCanWrite()||busy||intakeBusy)return;
      const g=generation;let q,payload,file,req;
      try{
        q=saleQuota();const input=$('sale-date').value,date=new Date(input);
        if(!['Europe/Kiev','Europe/Kyiv'].includes(Intl.DateTimeFormat().resolvedOptions().timeZone)||!Number.isFinite(date.getTime())||localInput(date.toISOString())!==input)throw Error('Встановіть часовий пояс Києва та перевірте дату.');
        file=$('sale-poster').files?.[0];if(!file||!['image/png','image/jpeg'].includes(file.type)||file.size<16||file.size>1048576)throw Error('Оберіть PNG або JPEG до 1 МБ.');
        payload={title:$('sale-title').value.trim(),venue_name:$('sale-venue').value.trim(),description:$('sale-description').value.trim(),production_kind:$('sale-production').value,starts_at:date.toISOString(),quota:q.lines,organizer_confirmed:$('sale-confirm-organizer').checked};
        if(payload.title.length<3||payload.venue_name.length<2||payload.description.length<3||!payload.organizer_confirmed)throw Error('Заповніть заявку і підтвердіть умови.');
        req=saleRequestId=saleRequestId||crypto.randomUUID();
      }catch(err){msg('sale-message',err.message);return;}
      busy=true;$('sale-submit').disabled=true;msg('sale-message','Підготовка зображення…');let encoded;
      try{const bytes=new Uint8Array(await file.arrayBuffer());let str='';for(let i=0;i<bytes.length;i+=8192)str+=String.fromCharCode(...bytes.subarray(i,i+8192));encoded=btoa(str);}
      catch{if(g===generation)msg('sale-message','Не вдалося прочитати афішу.');}
      finally{if(g===generation){busy=false;$('sale-submit').disabled=false;}}
      if(g!==generation||!encoded)return;
      if(await saleAction('sale_submit_request',{p_city:'kr',p_org:saleOrg(),p_request:req,p_replaces:saleReplace,p_payload:payload,p_poster_mime:file.type,p_poster_base64:encoded})){saleOffset=0;$('sale-filter').value='all';await saleLoad('Заявку надіслано. VA розгляне квоту та погодить умови.');}
    });
    $('sale-review-form').addEventListener('submit',async ev=>{
      ev.preventDefault();if(!isAdmin()||!saleReviewRecord||busy)return;
      const r=saleReviewRecord,decision=$('sale-decision').value,agreed=decision==='agreed',note=$('sale-review-note').value.trim();
      const pct=$('sale-commission').value.trim(),bp=agreed&&/^\d{1,3}(?:\.\d{1,2})?$/.test(pct)?Math.round(Number(pct)*100):null;
      const ref=$('sale-agreement-ref').value.trim();
      if(note.length<3||agreed&&(ref.length<2||bp===null||bp<0||bp>10000||!$('sale-admin-confirm').checked)){msg('sale-message','Вкажіть коментар та всі погоджені умови.');return;}
      if(await saleAction('sale_review_request',{p_city:'kr',p_id:r.id,p_version:r.version,p_decision:decision,p_note:note,p_agreement_ref:agreed?ref:null,p_commission_bp:agreed?bp:null,p_settlement_condition:agreed?$('sale-settlement').value:null,p_settlement_notes:agreed?$('sale-settlement-notes').value.trim():null})){
        $('sale-filter').value='all';saleOffset=0;await saleLoad('Рішення збережено. Квитковий сеанс створює VA.');
      }
    });
  }

  setupCabinetDialogs();
  if(window.VA_AD_CABINET&&$('nav-announcements'))adCabinet=window.VA_AD_CABINET.mount({rpc,context:()=>activeWorkspace&&rights?{generation,city:'kr',admin:isAdmin(),org:activeWorkspace.kind==='participant'?activeWorkspace.record.id:null,writable:writableOrgs().length>0}:null});
  if(window.VA_VISIT_CABINET&&$('nav-visits'))visitCabinet=window.VA_VISIT_CABINET.mount({rpc,context:()=>activeWorkspace&&rights?{generation,admin:isAdmin()}:null});
  if(window.VA_HELP_INBOX&&$('nav-help-inbox'))helpInbox=window.VA_HELP_INBOX.mount({rpc,context:()=>activeWorkspace&&rights?{generation,admin:isAdmin()}:null});
  setupProfile();
  setupShop();
  setupSale();
  if(cityOverview)$('admin-open-applications').addEventListener('click',()=>chooseIntakeStage('pending'));
  try{
    if(!onlyCity&&!onlyParticipant)throw Error('BAD_ENTRY');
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
