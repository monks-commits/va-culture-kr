(() => {
  'use strict';
  const api=window.VA_PUBLIC;
  if(!api?.livePoster)return;
  let current=null;
  const create=(tag,text,cls)=>{
    const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n;
  };
  function cleanup(state){
    if(current!==state)return;
    current=null;
    clearTimeout(state.timer);
    if(state.video){try{state.video.pause();state.video.removeAttribute('src');state.video.load();}catch{}}
    if(state.dialog.open)state.dialog.close();
    state.dialog.remove();
  }
  function start(anchor){
    const id=anchor.dataset.vaTicketSession;
    if(!/^[A-Za-z0-9][A-Za-z0-9_-]{0,199}$/.test(id||''))return false;
    const hall='https://monks-commits.github.io/ticketing-core/site-project/pages/hall.html?seance='+encodeURIComponent(id);
    const destination=new URL(anchor.href);
    if(destination.origin!=='https://monks-commits.github.io'||destination.username||destination.password)return false;
    const base='/ticketing-core/site-project/pages/';
    const direct=destination.pathname===base+'hall.html'&&destination.searchParams.get('seance')===id&&destination.searchParams.get('source')!=='gateway';
    const campaign=destination.pathname===base+'campaign-entry.html'&&destination.searchParams.get('seance_id')===id&&/^(VAC|VAA)-[A-Za-z0-9_-]+$/.test(destination.searchParams.get('campaign_id')||'');
    if(!direct&&!campaign)return false;
    const date=Date.parse(anchor.dataset.vaTicketStart);
    if(!Number.isFinite(date)||date<=Date.now()){location.reload();return true;}
    if(current)return true;
    const dialog=create('dialog',null,'va-live-dialog');
    if(typeof dialog.showModal!=='function')return false;
    const heading=create('h2',anchor.dataset.vaTicketTitle||'Відеоафіша','va-live-heading');
    heading.id='va-live-heading';
    dialog.setAttribute('aria-labelledby',heading.id);
    const status=create('p','Завантаження відеоафіші…','va-live-status');status.setAttribute('role','status');
    const frame=create('div',null,'va-live-frame');
    const poster=api.safeURL(anchor.dataset.vaTicketPoster);
    if(poster){const img=create('img');img.src=poster;img.alt='';img.referrerPolicy='no-referrer';frame.append(img);}
    const actions=create('div',null,'va-live-actions');
    const close=create('button','Закрити','action secondary');close.type='button';
    const skip=create('button','Пропустити · до залу','action');skip.type='button';
    actions.append(close,skip);dialog.append(heading,status,frame,actions);document.body.append(dialog);
    const state={dialog,video:null,timer:null};current=state;
    const go=()=>{
      if(current!==state)return;
      cleanup(state);
      if(date<=Date.now()){location.reload();return;}
      // Hall is on the same origin. Preserve its existing transition poster.
      if(poster){try{sessionStorage.setItem('va_transition_poster:'+id,poster);sessionStorage.setItem('va_transition_poster',poster);}catch{}}
      location.assign(destination.href);
    };
    close.addEventListener('click',()=>cleanup(state));
    dialog.addEventListener('cancel',ev=>{ev.preventDefault();cleanup(state);});
    skip.addEventListener('click',go);
    try{dialog.showModal();}catch{cleanup(state);return false;}
    Promise.resolve().then(()=>api.livePoster(id)).then(url=>{
      if(current!==state)return;
      if(!url){go();return;}
      const video=create('video');state.video=video;
      video.controls=true;video.autoplay=true;video.playsInline=true;video.preload='auto';
      video.setAttribute('playsinline','');
      if(poster)video.poster=poster;
      video.addEventListener('ended',go,{once:true});
      video.addEventListener('error',go,{once:true});
      // Startup timeout ONLY: cancel it permanently once playback begins.
      video.addEventListener('playing',()=>{clearTimeout(state.timer);state.timer=null;status.textContent='';},{once:true});
      state.timer=setTimeout(go,15000);
      status.textContent='Відеоафіша';
      frame.replaceChildren(video);video.src=url;
      video.play().catch(()=>{if(current===state)status.textContent='Натисніть кнопку відтворення або «Пропустити».';});
    }).catch(()=>{if(current===state)go();});
    return true;
  }
  document.addEventListener('click',ev=>{
    if(ev.defaultPrevented||ev.button!==0||ev.ctrlKey||ev.metaKey||ev.shiftKey||ev.altKey)return;
    const anchor=ev.target.closest?.('a[data-va-ticket-session]');
    if(anchor&&start(anchor))ev.preventDefault();
  });
  window.addEventListener('pagehide',()=>{if(current)cleanup(current);});
  window.addEventListener('pageshow',()=>{if(current)cleanup(current);});
})();
