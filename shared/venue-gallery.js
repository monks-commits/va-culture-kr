(() => {
  'use strict';
  function node(tag,cls,text) {
    const n=document.createElement(tag); n.className=cls;
    if(text)n.textContent=text;
    return n;
  }
  function image(src,alt) {
    const img=node('img','vc-photo');img.alt=alt;img.src='data:image/jpeg;base64,'+src;return img;
  }
  function control(text,fn) {
    const b=node('button','vc-control',text);b.type='button';b.onclick=fn;return b;
  }
  function zoom(list,i,title) {
    const dialog=node('dialog','vc-zoom');dialog.setAttribute('aria-label',title);
    const photo=image(list[i],title), count=node('span','vc-count');
    count.setAttribute('aria-live','polite');
    function step(delta) {
      i=(i+list.length+delta)%list.length;
      photo.src='data:image/jpeg;base64,'+list[i];count.textContent=(i+1)+' / '+list.length;
      photo.alt=title+' · '+count.textContent;
    }
    const bar=node('div','vc-bar');
    if(list.length>1)bar.append(control('← Назад',()=>step(-1)),count,control('Далі →',()=>step(1)));
    bar.append(control('Закрити ×',()=>dialog.close()));
    dialog.append(photo,bar);step(0);document.body.append(dialog);
    dialog.onkeydown=e=>{if(e.key==='ArrowRight')step(1);if(e.key==='ArrowLeft')step(-1)};
    dialog.onclick=e=>{if(e.target===dialog)dialog.close()};
    dialog.onclose=()=>dialog.remove();dialog.showModal();
  }
  function gallery(list,title,compact=false) {
    const box=node('div','vc-gallery'+(compact?' vc-compact':''));
    list.forEach((src,i)=>{
      const b=control('',()=>zoom(list,i,title));
      b.setAttribute('aria-label','Збільшити фото '+(i+1)+' · '+title);
      b.append(image(src,title+' · '+(i+1)));box.append(b);
    });return box;
  }
  function details(box,d={}){
    if(d.capacity)box.append(node('strong','vc-cap','Місць у залі · '+d.capacity));
    if(d.description)box.append(node('p','vc-copy',d.description));
    if(d.accessibility)box.append(node('h3','vc-access','Доступність'),node('p','vc-copy',d.accessibility));
  }
  async function show(v,box,mode){
    try {
      const card=await window.VA_PUBLIC.venueCard(v.id,mode!=='full');
      if(!card||!box.isConnected)return;
      const photos=card.photos||[];
      if(mode==='full'){
        details(box.lastElementChild,card.details);
        if(photos.length){
          box.querySelector('.venue-photo')?.remove();box.prepend(gallery(photos,v.name));
        }
      } else if(photos.length){
        const cover=image(photos[0],v.name);
        if(mode==='cover')box.replaceChildren(cover);
        else {const link=node('a','vc-tile');link.href=box.querySelector('h3 a').href;link.append(cover);box.prepend(link)}
      }
    } catch { /* The public directory remains usable without a card. */ }
  }
  function mount(v,box,mode){
    if(!box||!v)return;
    if(mode==='full'||!window.IntersectionObserver)return show(v,box,mode);
    const watcher=new IntersectionObserver(rows=>{
      if(rows.some(x=>x.isIntersecting)){watcher.disconnect();show(v,box,mode)}
    },{rootMargin:'180px'});watcher.observe(box);
  }
  window.VAVenue={gallery,details,mount};
})();
