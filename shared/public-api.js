(() => {
  'use strict';
  // This file never requests authenticated RPCs or stores credentials/tokens.
  const ORIGIN='https://lyvdrqilglqwkmajmbai.supabase.co', SCHEMA='va_culture_public';
  const config=()=>{
    const c=window.VA_CULTURE_CONFIG;
    if(!c||typeof c.projectUrl!=='string'||typeof c.publishableKey!=='string'||c.projectUrl.replace(/\/$/,'')!==ORIGIN)throw Error('NO_CONFIG');
    const key=c.publishableKey.trim();
    if(/^sb_publishable_[A-Za-z0-9_-]+$/.test(key))return {key,jwt:false};
    try{
      const p=key.split('.');
      if(p.length!==3||p.some(x=>!x||!/^[A-Za-z0-9_-]+$/.test(x)))throw Error();
      const claim=JSON.parse(atob(p[1].replace(/-/g,'+').replace(/_/g,'/')));
      if(claim.role==='anon'&&claim.ref===new URL(ORIGIN).hostname.split('.')[0])return {key,jwt:true};
    }catch{}
    throw Error('NO_CONFIG');
  };
  const uuid=s=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
  const safeURL=s=>{
    if(typeof s!=='string')return null;
    try{const u=new URL(s);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null;}catch{return null;}
  };
  async function rpc(name,args){
    if(!['site_directory','site_events'].includes(name))throw Error('NOT_ALLOWED');
    const c=config(),headers={'apikey':c.key,'Content-Type':'application/json','Content-Profile':SCHEMA,'Accept-Profile':SCHEMA};
    if(c.jwt)headers.Authorization='Bearer '+c.key;
    const r=await fetch(ORIGIN+'/rest/v1/rpc/'+name,{
      method:'POST',headers,body:JSON.stringify(args),credentials:'omit',redirect:'error',
      cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(15000)
    });
    if(!r.ok){const e=Error('HTTP_ERROR');e.status=r.status;throw e;}
    const data=await r.json();if(!Array.isArray(data))throw Error('BAD_RESPONSE');return data;
  }
  async function all(name,args){
    const result=[];
    for(let offset=0;offset<=10000;offset+=100){
      const items=await rpc(name,{p_city:'kr',...args,p_limit:100,p_offset:offset});
      if(items.length>100)throw Error('BAD_RESPONSE');
      result.push(...items);
      if(items.length<100)return result;
    }
    throw Error('TOO_MANY_RESULTS'); // never silently truncate an allegedly complete list
  }
  const districts=['Центрально-Міський','Металургійний','Довгинцівський','Саксаганський','Покровський','Тернівський','Інгулецький'];
  const venueTypes=[
    ['theatres','Театри'],['culture-houses','Палаци та будинки культури'],['libraries','Бібліотеки'],
    ['museums','Музеї'],['galleries','Галереї та виставкові зали'],['concert-venues','Концертні майданчики'],
    ['creative-spaces','Творчі простори'],['art-schools','Школи мистецтв'],['cinemas','Кінотеатри та кінозали'],
    ['education-venues','Навчальні та концертні зали'],['outdoor-venues','Відкриті майданчики']
  ].map(([id,label])=>({id,label,type:label}));
  const links={main:'https://vash-admin.com/',tickets:'https://vash-admin.com/afisha',club:'https://vash-admin.com/club/',transport:'https://kr.gov.ua/upravlinnya-transportu-ta-telekomunikacziyi-1'};
  const tz='Europe/Kyiv';
  const parts=(date,options)=>Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:tz,...options}).formatToParts(date).map(p=>[p.type,p.value]));
  const dateOf=d=>{const p=parts(d,{year:'numeric',month:'2-digit',day:'2-digit'});return p.year+'-'+p.month+'-'+p.day;};
  const timeOf=d=>{const p=parts(d,{hour:'2-digit',minute:'2-digit',hourCycle:'h23'});return p.hour+':'+p.minute;};
  const addDays=(day,n)=>{const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
  function base(now=new Date()){
    const today=dateOf(now),dow=new Date(today+'T12:00:00Z').getUTCDay();
    const sat=addDays(today,dow===0?-1:(6-dow)),sun=addDays(sat,1),next=addDays(sat,7);
    return {districts,venueTypes,venues:[],events:[],dates:{today,sat,sun,next},links,localDate:dateOf};
  }
  const orgs=async({type=null,style=null,id=null}={})=>{
    const rows=await all('site_directory',{p_kind:'organization',p_type:type,p_style:style,p_id:id});
    return rows.filter(x=>x&&uuid(x.id)&&typeof x.name==='string'&&Array.isArray(x.types)&&Array.isArray(x.music_styles));
  };
  async function venues({type=null,id=null,org=null}={}){
    const rows=await all('site_directory',{p_kind:'venue',p_type:type,p_id:id,p_org:org});
    return rows.filter(x=>x&&uuid(x.id)&&uuid(x.organization_id)&&typeof x.name==='string'&&typeof x.type_name==='string'&&venueTypes.some(t=>t.id===x.type_code)).map(x=>({
      id:x.id,name:x.name,type:x.type_name,typeId:x.type_code,district:x.district_name,address:typeof x.address==='string'?x.address:'',
      organizationId:x.organization_id,organizationName:x.organization_name
    }));
  }
  async function events({org=null,venue=null,session=null,now=new Date()}={}){
    const rows=await all('site_events',{p_from:now.toISOString(),p_to:new Date(now.getTime()+60*86400000).toISOString(),p_org:org,p_venue:venue,p_session:session});
    return rows.filter(x=>x&&uuid(x.session_id)&&uuid(x.event_id)&&uuid(x.venue_id)&&uuid(x.organizer_id)&&typeof x.title==='string'&&Number.isFinite(Date.parse(x.starts_at))&&Number.isInteger(x.duration_minutes)&&['open_entry','va_ticket','va_registration','external'].includes(x.participation_kind))
      .map(x=>{
        const d=new Date(x.starts_at),url=safeURL(x.action_url);
        return {id:x.session_id,eventId:x.event_id,title:x.title,venue:x.venue_id,venueName:x.venue_name,venueType:x.venue_type,
          organizer:x.organizer_id,organizerName:x.organizer_name,district:x.district_name,type:x.genre,date:dateOf(d),time:timeOf(d),
          startsAt:d.toISOString(),duration:x.duration_minutes,free:['open_entry','va_registration'].includes(x.participation_kind),
          desc:x.description,age:x.age_rating,participation:{kind:x.participation_kind,verified:!!url,url}};
      }).filter(x=>x.participation.kind==='open_entry'||x.participation.verified);
  }
  async function load(){
    const now=new Date(),[vs,es]=await Promise.all([venues(),events({now})]),V=base(now);
    const ids=new Set(vs.map(v=>v.id));
    V.venues=vs;V.events=es.filter(e=>ids.has(e.venue));return V;
  }
  const errorText=e=>e?.message==='NO_CONFIG'?'Технічне підключення сайту ще не налаштовано.':e?.message==='TOO_MANY_RESULTS'?'Забагато результатів. Звузьте пошук.':'Не вдалося завантажити дані. Спробуйте оновити сторінку пізніше.';
  window.VA_PUBLIC=Object.freeze({base,orgs,venues,events,load,uuid,safeURL,errorText});
})();
