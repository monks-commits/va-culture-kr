(async()=>{
 'use strict';
 const $=id=>document.getElementById(id),origin='https://lyvdrqilglqwkmajmbai.supabase.co',schema='va_culture_intake';
 const status=$('apply-status'),form=$('apply-form'),message=$('apply-message'),submit=$('apply-submit');
 // Invitation secret is in the URL fragment, never sent as a page URL.
 const fragment=new URLSearchParams(location.hash.slice(1));
 const token=fragment.has('invite')?fragment.get('invite'):null;
 let config=null,busy=false;
 const hide=()=>{form.hidden=true;};
 function readConfig(){
  const c=window.VA_CULTURE_CONFIG;
  if(!c||typeof c.projectUrl!=='string'||c.projectUrl.replace(/\/$/,'')!==origin||typeof c.publishableKey!=='string')throw Error('NO_CONFIG');
  const key=c.publishableKey.trim();
  if(/^sb_publishable_[A-Za-z0-9_-]+$/.test(key))return {key,jwt:false};
  try{const p=key.split('.');if(p.length!==3)throw Error();const claim=JSON.parse(atob(p[1].replace(/-/g,'+').replace(/_/g,'/')));if(claim.role==='anon'&&claim.ref===new URL(origin).hostname.split('.')[0])return {key,jwt:true};}catch{}
  throw Error('NO_CONFIG');
 }
 async function rpc(name,params){
  if(!['application_form','submit_application','submit_application_tracked'].includes(name))throw Error('NOT_ALLOWED');
  const headers={apikey:config.key,'Content-Type':'application/json','Content-Profile':schema,'Accept-Profile':schema};
  if(config.jwt)headers.Authorization='Bearer '+config.key;
  const res=await fetch(origin+'/rest/v1/rpc/'+name,{method:'POST',headers,body:JSON.stringify(params),credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(15000)});
  if(!res.ok){const err=Error('SERVER_ERROR');err.status=res.status;throw err;}return res.json();
 }
 function row(t,target){
  const l=document.createElement('label');l.className='check';const input=document.createElement('input');input.type='checkbox';input.value=t.code;const span=document.createElement('span');span.textContent=t.name;l.append(input,span);target.append(l);
 }
 const checked=id=>[...$(id).querySelectorAll('input:checked')].map(x=>x.value);
 function refreshStyles(){
   const visible=checked('application-types').some(x=>['musicians','ensembles'].includes(x));
   $('application-styles-field').hidden=!visible;
   if(!visible)for(const i of $('application-styles').querySelectorAll('input'))i.checked=false;
 }
 if(token!==null&&!/^[0-9a-f]{64}$/.test(token)){status.textContent='Подання заявки доступне за запрошенням від адміністратора VA. Перейдіть за отриманим посиланням.';return;}
 try{
  config=readConfig();
  const data=await rpc('application_form',{p_token:token});
  if(!data?.available){status.textContent=token===null?'Прийом заявок тимчасово недоступний. Спробуйте пізніше.':'Це запрошення більше не діє або вичерпано ліміт заявок. Зверніться до адміністратора VA.';return;}
  if(!Array.isArray(data.types)||!Array.isArray(data.music_styles)||!Array.isArray(data.districts)||data.districts.length!==7)throw Error('BAD_RESPONSE');
  const district=$('application-district');
  for(const d of data.districts){const option=document.createElement('option');option.value=d.code;option.textContent=d.name;district.append(option);}
  const citywide=document.createElement('option');citywide.value='citywide';citywide.textContent='Усе місто / без постійного майданчика';district.append(citywide);
  const names={culture:'Культурні установи',education:'Мистецька освіта',creative:'Творчі учасники',professional:'Професійні послуги',media:'Медіа та спільноти'};
  for(const [key,label] of Object.entries(names)){
    const group=document.createElement('div');group.className='directory-type-group';
    const h=document.createElement('strong');h.textContent=label;group.append(h);
    for(const t of data.types.filter(x=>x.group_code===key))row(t,group);
    $('application-types').append(group);
  }
  for(const t of data.music_styles)row(t,$('application-styles'));
  $('application-types').addEventListener('change',refreshStyles);refreshStyles();
  status.textContent=token===null?'Заповніть анкету. Після перевірки заявки ви отримаєте доступ до кабінету.':'Запрошення активне. Заповніть коротку анкету.';form.hidden=false;
 }catch{hide();status.textContent='Не вдалося завантажити анкету. Оновіть сторінку або спробуйте пізніше.';return;}
 form.addEventListener('submit',async ev=>{
   ev.preventDefault();if(busy)return;
   const types=checked('application-types');
   if(types.length<1||types.length>10){message.textContent='Оберіть від 1 до 10 напрямів діяльності.';return;}
   if(!$('application-district').value){message.textContent='Оберіть район діяльності.';return;}
   const payload={district_code:$('application-district').value,organization_name:$('application-name').value.trim(),types,music_styles:checked('application-styles'),
      representative_name:$('application-representative').value.trim(),position:$('application-position').value.trim(),email:$('application-email').value.trim(),
      cooperation:$('application-cooperation').value,website:$('application-site').value.trim(),notes:$('application-notes').value.trim(),consent:$('application-consent').checked};
   busy=true;submit.disabled=true;message.textContent='Надсилаємо…';
   try{
    let attribution=null;
    try{attribution=await window.VA_VISITS?.applicationContext();}catch{}
    let data;
    if(attribution){
      try{data=await rpc('submit_application_tracked',{p_token:token,p_payload:payload,...attribution});}
      catch(err){if(err.status!==404)throw err;data=await rpc('submit_application',{p_token:token,p_payload:payload});}
    }else data=await rpc('submit_application',{p_token:token,p_payload:payload});
    if(data?.status==='received'){
      form.reset();hide();status.textContent='';$('apply-complete').hidden=false;
      try{history.replaceState(null,'',location.pathname);}catch{}
    }else if(data?.status==='rate_limited'){message.textContent='Досягнуто тимчасового ліміту заявок. Спробуйте завтра.';}
    else if(data?.status==='unavailable'){hide();status.textContent=token===null?'Прийом заявок тимчасово недоступний. Спробуйте пізніше.':'Запрошення більше не діє. Зверніться до адміністратора.';}
    else throw Error('BAD_RESPONSE');
   }catch{message.textContent='Заявку не вдалося надіслати. Перевірте поля та інтернет, повторіть спробу.';}
   finally{busy=false;submit.disabled=false;}
 });
})();
