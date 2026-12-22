(() => {
  'use strict';
  if(window.VA_VISITS)return;
  const ORIGIN='https://lyvdrqilglqwkmajmbai.supabase.co';
  const PAGE=document.body.dataset.visitPage||document.body.dataset.page;
  const PAGES=['home','afisha','directions','participant','weekend','routes','venues','venue','venue-type','event','announcements','participant-entry','apply'];
  if(!PAGES.includes(PAGE))return;
  const BROWSER='va_visit_browser_v1',SESSION='va_visit_session_v1',OFF='va_visits_opt_out_v1',IDLE=30*60*1000,AGE=30*24*60*60*1000;
  const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
  const CAMP=/^VAC-CH-[a-f0-9]{32}$/i,DST=/^DST-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
  const campaignCode=v=>CAMP.test(v||'')?'VAC-CH-'+v.slice(7).toLowerCase():'';
  const recipientCode=v=>DST.test(v||'')?'DST-'+v.slice(4).toLowerCase():'';
  const bot=/bot\b|crawler|spider|facebookexternalhit|facebot|meta-external|preview|slurp/i.test(navigator.userAgent||'');
  let started=false,viewPromise=null,active=null,notice=null;
  const read=key=>{try{return JSON.parse(localStorage.getItem(key)||'null');}catch{return null;}};
  const put=(key,val)=>localStorage.setItem(key,JSON.stringify(val));
  const privacy=()=>navigator.globalPrivacyControl===true||navigator.doNotTrack==='1'||window.doNotTrack==='1';
  const disabled=()=>{try{return bot||privacy()||localStorage.getItem(OFF)==='1';}catch{return true;}};
  function source(){
    const q=new URLSearchParams(location.search), utm=(q.get('utm_source')||'').toLowerCase();
    const campaign=campaignCode(q.get('utm_campaign')||q.get('campaign_id')),recipient=recipientCode(q.get('utm_content'));
    let host='';try{host=new URL(document.referrer).hostname.toLowerCase();}catch{}
    let src=['facebook','telegram','va'].includes(utm)?utm:'';
    if(!src){
      if(/(^|\.)facebook\.com$|(^|\.)fb\.com$/.test(host)||q.has('fbclid'))src='facebook';
      else if(/(^|\.)t\.me$|(^|\.)telegram\.org$/.test(host))src='telegram';
      else if(/(^|\.)google\.[a-z.]+$|(^|\.)bing\.com$|(^|\.)duckduckgo\.com$/.test(host))src='search';
      else if(!host||host===location.hostname)src='direct';
      else if(host==='vash-admin.com'||host==='monks-commits.github.io')src='va';
      else src='other';
    }
    return {source:src,campaign,recipient,tagged:!!(campaign||recipient||utm)};
  }
  function session(){
    if(disabled())return null;
    try{
      const now=Date.now(),m=source();
      let b=read(BROWSER);
      if(!b||!UUID.test(b.id)||!Number.isFinite(b.created)||now-b.created>=AGE||b.created>now){
        b={id:crypto.randomUUID(),created:now};put(BROWSER,b);
      }
      let s=read(SESSION);
      if(!s||!UUID.test(s.id)||s.browser!==b.id||!Number.isFinite(s.last)||now-s.last>=IDLE||s.last>now||
         (m.tagged&&(m.campaign!==s.campaign||m.recipient!==s.recipient||m.source!==s.source))){
        s={id:crypto.randomUUID(),browser:b.id,last:now,source:m.source,campaign:m.campaign,recipient:m.recipient};
      }
      s.last=now;put(SESSION,s);return s;
    }catch{return null;}
  }
  function key(){
    const c=window.VA_CULTURE_CONFIG;
    if(!c||typeof c.projectUrl!=='string'||c.projectUrl.replace(/\/$/,'')!==ORIGIN||typeof c.publishableKey!=='string')return null;
    const k=c.publishableKey.trim();
    if(/^sb_publishable_[A-Za-z0-9_-]+$/.test(k))return {key:k,jwt:false};
    try{const p=k.split('.');const v=JSON.parse(atob(p[1].replace(/-/g,'+').replace(/_/g,'/')));if(p.length===3&&v.role==='anon'&&v.ref==='lyvdrqilglqwkmajmbai')return {key:k,jwt:true};}catch{}
    return null;
  }
  async function send(kind,s){
    const k=key();if(!k||!s||disabled())return false;
    try{
      const h={'apikey':k.key,'Content-Type':'application/json','Content-Profile':'va_culture_public','Accept-Profile':'va_culture_public'};
      if(k.jwt)h.Authorization='Bearer '+k.key;
      const payload={p_id:crypto.randomUUID(),p_session:s.id,p_browser:s.browser,p_source:s.source,p_campaign:s.campaign||'',p_recipient:s.recipient||'',p_page:PAGE,p_kind:kind};
      const r=await fetch(ORIGIN+'/rest/v1/rpc/visit_record',{method:'POST',headers:h,body:JSON.stringify(payload),credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',keepalive:true,signal:AbortSignal.timeout(3500)});
      return r.ok&&(await r.json())===true;
    }catch{return false;}
  }
  function view(){
    if(started||document.visibilityState==='hidden'||disabled())return;
    started=true;active=session();if(active)viewPromise=send('page_view',active);
  }
  // Refresh the session after long idle, and record only genuine navigation/click intent.
  function action(kind){
    if(disabled()||document.visibilityState==='hidden')return;
    const s=session();if(!s)return;
    if(!active||active.id!==s.id){active=s;viewPromise=send('page_view',s);}
    void send(kind,s);
  }
  function click(ev){
    if(!ev.isTrusted||ev.defaultPrevented||!['click','auxclick'].includes(ev.type)||ev.type==='auxclick'&&ev.button!==1)return;
    const a=ev.target.closest?.('a[href]');if(!a)return;
    let u;try{u=new URL(a.href,location.href);}catch{return;}
    const same=u.origin===location.origin;
    if(same&&/\/apply\/(index\.html)?$/.test(u.pathname))action('join_click');
    else if(u.origin==='https://monks-commits.github.io'&&/^\/ticketing-core\/site-project\/pages\/(hall|campaign-entry)\.html$/.test(u.pathname))action('ticket_click');
    else if(u.origin==='https://vash-admin.com'&&/^\/club(?:\/|$)/.test(u.pathname))action('club_click');
  }
  function settings(){
    if(notice||bot)return;
    const main=document.querySelector('footer .wrap')||document.querySelector('footer')||document.getElementById('site-footer')||document.querySelector('main');
    const box=document.createElement('details'),summary=document.createElement('summary'),p=document.createElement('p'),button=document.createElement('button');
    box.className='va-visit-settings';summary.textContent='Статистика відвідувань';p.textContent='Власна статистика сторінок і джерел переходів. Випадковий код браузера зберігається до 30 днів; у статистиці не зберігаємо IP-адреси, email, імена чи повні адреси сторінок. Можна вимкнути облік на цьому браузері.';
    button.type='button';button.className='link-button';button.textContent=disabled()?'Увімкнути статистику':'Вимкнути статистику';
    if(privacy()){button.disabled=true;p.textContent+=' У браузері вже активовано заборону відстеження.';}
    button.addEventListener('click',()=>{
      try{if(disabled()){localStorage.removeItem(OFF);started=false;view();}else{localStorage.setItem(OFF,'1');localStorage.removeItem(BROWSER);localStorage.removeItem(SESSION);active=null;viewPromise=null;}button.textContent=disabled()?'Увімкнути статистику':'Вимкнути статистику';}catch{}
    });
    box.append(summary,p,button);main?.append(box);notice=box;
  }
  // Optional attribution for the existing intake form. Never delays it for more than the short analytics request.
  window.VA_VISITS=Object.freeze({async applicationContext(){
    if(disabled())return null;view();
    const s=session();if(!s)return null;
    if(!active||active.id!==s.id||!viewPromise){active=s;viewPromise=send('page_view',s);}
    const ok=await viewPromise;
    if(disabled()||!ok)return null;
    return {p_session:s.id,p_browser:s.browser};
  }});
  document.addEventListener('visibilitychange',view);
  window.addEventListener('pageshow',ev=>{if(ev.persisted){started=false;view();}});
  document.addEventListener('click',click);document.addEventListener('auxclick',click);
  const ready=()=>{view();settings();};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',ready,{once:true});else ready();
})();
