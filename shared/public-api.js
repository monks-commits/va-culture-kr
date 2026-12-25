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
    if(!['site_venue_card','site_directory','site_events','site_event_poster','site_organization_card','site_announcements'].includes(name))throw Error('NOT_ALLOWED');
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
  const links={main:'https://vash-admin.com/',tickets:'https://kr.vash-admin.com/afisha/',club:'https://vash-admin.com/club/',transport:'https://kr.gov.ua/upravlinnya-transportu-ta-telekomunikacziyi-1'};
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
  // Explicit, single-source pilot connection chosen by the city operator.
  // Only a publicly visible organization AND its exact publicly visible venue
  // can receive events from this already-public ticket storefront.
  const ticketSource=Object.freeze({
    origin:'https://fhusjlkneckbvnrdhbil.supabase.co',
    key:'sb_publishable_nCCfptJOb8Lzy1uAwGBJzA_OJtDneTS',
    org:'52aabdd7-144a-49fb-93f1-0192a4abcb8f',
    venue:'5d4e451e-a1c1-4e47-93f6-eba23f4f1f86'
  });
  const publicSeanceId=s=>typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,199}$/.test(s);
  function kyivDateTime(day,clock){
    if(typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day))return null;
    const m=String(clock||'').match(/^(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?$/);
    if(!m||+m[1]>23||+m[2]>59||+(m[3]||0)>59)return null;
    const time=m[1].padStart(2,'0')+':'+m[2]+':'+(m[3]||'00');
    const nominal=Date.parse(day+'T'+time+'Z');
    if(!Number.isFinite(nominal))return null;
    // Kyiv's UTC offset is +2 or +3. Verify rather than guessing an offset,
    // and reject nonexistent/ambiguous local times at the DST switch.
    const matches=[2,3].map(h=>new Date(nominal-h*3600000)).filter(d=>{
      const p=parts(d,{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
      return p.year+'-'+p.month+'-'+p.day===day&&p.hour+':'+p.minute+':'+p.second===time;
    });
    return matches.length===1?matches[0]:null;
  }
  // The original Academy storefront uses this precise, read-only
  // seance_visuals request at purchase click time; do not rely on stale
  // embedded visuals or create a second media record.
  async function livePoster(sourceSessionId){
    if(!publicSeanceId(sourceSessionId))return null;
    const url=new URL(ticketSource.origin+'/rest/v1/seance_visuals');
    url.searchParams.set('select','live_poster_url');
    url.searchParams.set('seance_id','eq.'+sourceSessionId);
    url.searchParams.set('enabled','eq.true');
    url.searchParams.set('limit','1');
    const r=await fetch(url.href,{headers:{apikey:ticketSource.key,Authorization:'Bearer '+ticketSource.key},cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(8000)});
    if(!r.ok)throw Error('LIVE_POSTER_UNAVAILABLE');
    const rows=await r.json();
    return Array.isArray(rows)?safeURL(rows[0]?.live_poster_url):null;
  }
  async function ticketEvents({org=null,venue=null,now=new Date(),publicVenues=null,sourceSession=null}={}){
    if(sourceSession!==null&&!publicSeanceId(sourceSession))return [];
    if((org&&org!==ticketSource.org)||(venue&&venue!==ticketSource.venue))return [];
    // site_directory enforces city, host and venue public visibility on the server.
    const vs=publicVenues||await venues({id:ticketSource.venue,org:ticketSource.org});
    const v=vs.find(v=>v.id===ticketSource.venue&&v.organizationId===ticketSource.org&&v.typeId==='theatres');
    if(!v)return [];
    const url=new URL(ticketSource.origin+'/rest/v1/seances');
    url.searchParams.set('select','id,show,date,time,poster_url,venue_id,active,status,archived,seance_visuals(poster_url,event_text,live_poster_url)');
    url.searchParams.set('active','eq.true');
    if(sourceSession)url.searchParams.set('id','eq.'+sourceSession);
    url.searchParams.set('venue_id','in.(academy,academy-ruhu)');
    url.searchParams.set('date','gte.'+dateOf(now));
    url.searchParams.set('order','date.asc,time.asc,id.asc');
    const out=[],seen=new Set(),end=now.getTime()+60*86400000;
    for(let offset=0;offset<=10000;offset+=100){
      url.searchParams.set('limit','100');url.searchParams.set('offset',String(offset));
      const r=await fetch(url.href,{headers:{apikey:ticketSource.key,Authorization:'Bearer '+ticketSource.key},cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(15000)});
      if(!r.ok)throw Error('TICKET_SOURCE_UNAVAILABLE');
      const rows=await r.json();if(!Array.isArray(rows)||rows.length>100)throw Error('TICKET_SOURCE_BAD_RESPONSE');
      for(const row of rows){
        if(!row||row.active!==true||row.archived===true||!['academy','academy-ruhu'].includes(row.venue_id)||['archived','cancelled','canceled','postponed'].includes(String(row.status||'').toLowerCase().trim())||!publicSeanceId(row.id)||seen.has(row.id)||typeof row.show!=='string'||!row.show.trim())continue;
        const d=kyivDateTime(row.date,row.time);if(!d||d<=now||(!sourceSession&&d.getTime()>=end)||(sourceSession&&row.id!==sourceSession))continue;
        seen.add(row.id);
        const visual=Array.isArray(row.seance_visuals)?row.seance_visuals[0]:row.seance_visuals;
        const poster=safeURL(visual?.poster_url)||safeURL(row.poster_url);
        const target='https://monks-commits.github.io/ticketing-core/site-project/pages/hall.html?seance='+encodeURIComponent(row.id);
        out.push({id:'va-ticket:'+row.id,eventId:'va-ticket:'+row.id,source:'va_ticket_storefront',sourceSessionId:row.id,
          title:row.show.trim(),venue:v.id,venueName:v.name,venueType:v.typeId,organizer:v.organizationId,organizerName:v.organizationName,district:v.district,type:'Вистава',
          date:dateOf(d),time:timeOf(d),startsAt:d.toISOString(),duration:null,free:false,desc:typeof visual?.event_text==='string'?visual.event_text:'',age:null,posterUrl:poster,
          participation:{kind:'va_ticket',verified:true,url:target}});
      }
      if(rows.length<100)return out;
    }
    throw Error('TICKET_SOURCE_TOO_MANY_RESULTS');
  }
  async function events({org=null,venue=null,session=null,now=new Date(),publicVenues=null}={}){
    const ticketRequested=typeof session==='string'&&session.startsWith('va-ticket:');
    const rows=ticketRequested?[]:await all('site_events',{p_from:now.toISOString(),p_to:new Date(now.getTime()+60*86400000).toISOString(),p_org:org,p_venue:venue,p_session:session});
    const native=rows.filter(x=>x&&uuid(x.session_id)&&uuid(x.event_id)&&uuid(x.venue_id)&&uuid(x.organizer_id)&&typeof x.title==='string'&&Number.isFinite(Date.parse(x.starts_at))&&Number.isInteger(x.duration_minutes)&&['open_entry','va_ticket','va_registration','external'].includes(x.participation_kind))
      .map(x=>{
        const d=new Date(x.starts_at),url=safeURL(x.action_url);
        return {id:x.session_id,eventId:x.event_id,title:x.title,venue:x.venue_id,venueName:x.venue_name,venueType:x.venue_type,
          organizer:x.organizer_id,organizerName:x.organizer_name,organizerProfilePublic:x.organizer_profile_public!==false,district:x.district_name,type:x.genre,date:dateOf(d),time:timeOf(d),
          startsAt:d.toISOString(),duration:x.duration_minutes,posterRevision:x.poster_available===true&&uuid(x.revision_id)?x.revision_id:null,free:['open_entry','va_registration'].includes(x.participation_kind),
          desc:x.description,age:x.age_rating,participation:{kind:x.participation_kind,verified:!!url,url}};
      }).filter(x=>x.participation.kind==='open_entry'||x.participation.verified);
    if(session&&!ticketRequested)return native;
    try{
      const mirrored=await ticketEvents({org,venue,now,publicVenues,sourceSession:ticketRequested?session.slice('va-ticket:'.length):null});
      // If a native event has the same verified purchase link, show only the
      // live mirrored event; never duplicate the same source session.
      const unique=native.filter(e=>!mirrored.some(t=>e.participation.kind==='va_ticket'&&(
        e.participation.url===t.participation.url||e.participation.url==='https://vash-admin.com/afisha?seance='+encodeURIComponent(t.sourceSessionId)
      )));
      return [...unique,...mirrored.filter(e=>!ticketRequested||e.id===session)].sort((a,b)=>a.startsAt.localeCompare(b.startsAt));
    }catch{
      // Existing city events remain available; never show stale ticket rows.
      native.mirrorUnavailable=true;return native;
    }
  }
  async function eventPoster(session,revision){
    if(!uuid(session)||!uuid(revision))return null;
    const rows=await rpc('site_event_poster',{p_city:'kr',p_session:session,p_revision:revision});
    const row=rows[0];
    if(!row||!['image/png','image/jpeg'].includes(row.mime)||typeof row.base64!=='string'||row.base64.length>1398104||!/^[A-Za-z0-9+/]+={0,2}$/.test(row.base64))return null;
    return 'data:'+row.mime+';base64,'+row.base64;
  }
  async function organizationCard(id){
    if(!uuid(id))return null;
    const rows=await rpc('site_organization_card',{p_city:'kr',p_org:id}),row=rows[0];
    if(!row||!row.details||typeof row.details!=='object')return null;
    let image=null;
    if(['image/png','image/jpeg'].includes(row.mime)&&typeof row.base64==='string'&&row.base64.length<=1398104&&/^[A-Za-z0-9+/]+={0,2}$/.test(row.base64))image='data:'+row.mime+';base64,'+row.base64;
    const details={};
    for(const key of ['description','website','facebook','instagram','telegram','youtube'])details[key]=typeof row.details[key]==='string'?row.details[key]:'';
    return {image,details};
  }
  async function load({session=null}={}){
    const now=new Date(),vs=await venues(),es=await events({now,publicVenues:vs,session}),V=base(now);
    const ids=new Set(vs.map(v=>v.id));
    V.venues=vs;V.events=es.filter(e=>ids.has(e.venue));V.mirrorUnavailable=!!es.mirrorUnavailable;return V;
  }
  const errorText=e=>e?.message==='NO_CONFIG'?'Технічне підключення сайту ще не налаштовано.':e?.message==='TOO_MANY_RESULTS'?'Забагато результатів. Звузьте пошук.':'Не вдалося завантажити дані. Спробуйте оновити сторінку пізніше.';
  const announcements=(params)=>rpc('site_announcements',{p_city:'kr',...params});
  window.VA_PUBLIC=Object.freeze({venueCard:async(id,cover)=>uuid(id)?(await rpc('site_venue_card',{p_city:'kr',p_venue:id,p_cover:cover}))[0]:null,announcements,base,orgs,venues,events,load,uuid,safeURL,errorText,livePoster,eventPoster,organizationCard});
})();
