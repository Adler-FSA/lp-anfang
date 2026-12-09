/* Buchsatz-PDF 1.5 – lokale Satzengine, Prüfausgabe. */
(function bookEngine(){
'use strict';
const W=432,H=648,mm=72/25.4,INNER=20*mm,OUTER=16*mm,TOP=18*mm,BOTTOM=H-20*mm,BODY=W-INNER-OUTER;
const fonts=[["Regular","normal"],["Bold","bold"],["Italic","italic"],["BoldItalic","bolditalic"]];
const pause=()=>new Promise(r=>setTimeout(r,0));
const $=id=>document.getElementById(id);
function openDB(){return new Promise((resolve,reject)=>{const r=indexedDB.open('esg-buch-pdf-handoff-v1',1);r.onupgradeneeded=()=>r.result.createObjectStore('files',{keyPath:'token'});r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(new Error('Dateispeicher blockiert.'));});}
async function store(blob,meta){const db=await openDB(),token=crypto.randomUUID?.()||Date.now()+'-'+Math.random().toString(36).slice(2);try{await new Promise((resolve,reject)=>{const t=db.transaction('files','readwrite');t.objectStore('files').put({token,blob,...meta});t.oncomplete=resolve;t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error||new Error('Speicherung abgebrochen'));});return token;}finally{db.close();}}
function base64(buf){let s='',a=new Uint8Array(buf);for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(s);}
function buildHyphenator(raw){
  const root=Object.create(null),cache=new Map();
  for(const pattern of raw.trim().split(/\s+/)){
    if(!/^[.\p{L}0-9]+$/u.test(pattern))throw Error('Ungültiges deutsches Trennmuster: '+pattern);
    let node=root,i=0;const weights=[0];for(const c of pattern){if(/[0-9]/.test(c))weights[i]=Number(c);else{node=node[c]||(node[c]=Object.create(null));weights[++i]=0;}}node.$=weights;
  }
  return function(word){
    const lower=word.toLowerCase();if(cache.has(lower))return cache.get(lower);
    const padded='.'+lower+'.',score=new Uint8Array(padded.length+1),points=[];
    for(let i=0;i<padded.length;i++){let node=root;for(let j=i;j<padded.length;j++){node=node[padded[j]];if(!node)break;if(node.$)for(let k=0;k<node.$.length;k++)score[i+k]=Math.max(score[i+k],node.$[k]);}}
    for(let k=3;k<=word.length-3;k++)if(score[k+1]%2)points.push(k);
    if(cache.size<40000)cache.set(lower,points);return points;
  };
}
function applyImprint(book,kind){const street=document.getElementById('imprint-street').value.trim(),city=document.getElementById('imprint-city').value.trim();if(!street||!city)throw Error('Bitte Straße, Hausnummer, Postleitzahl und Ort eingeben.');const u=book.querySelector('#impressum');if(!u)throw Error('Impressum fehlt.');const d=u.ownerDocument;u.replaceChildren();const add=(tag,t)=>{const n=d.createElement(tag);n.textContent=t;u.appendChild(n);};add('h1','Impressum');for(const t of ['Ein souveränes Geburtsrecht','Was uns von Geburt an zusteht, was unsere Freiheit heute begrenzt und wie wir unsere Selbstbestimmung zurückgewinnen.','© Michael Rau · 1. Auflage 2026','Autor und Herausgeber im Selbstverlag: Michael Rau',street,city+', Deutschland','Kontakt: rau@gmx.eu','Veröffentlichung und Vertrieb: Amazon Kindle Direct Publishing (KDP) · Independently published'])add('p',t);if(kind==='print'){const edition=document.getElementById('imprint-edition').value;const isbn=edition==='Taschenbuch'?'979-8-1504-7452-9':document.getElementById('imprint-isbn').value.trim();if(edition==='Hardcover'&&!/^97[89][0-9]{10}$/.test(isbn.replace(/[- ]/g,'')))throw Error('Bitte die Hardcover-ISBN eingeben.');add('p','ISBN '+edition+': '+isbn);add('p','Druck und Herstellung: Print-on-Demand über Amazon KDP. Angaben zur ausführenden Druckerei siehe letzte Buchseite.');}for(const t of ['Alle Rechte vorbehalten. Jede Verwertung außerhalb der gesetzlich zulässigen Grenzen des Urheberrechts bedarf der vorherigen Zustimmung des Rechteinhabers.','Bei der Recherche, sprachlichen Ausarbeitung, redaktionellen Bearbeitung und Erstellung der Illustrationen kamen Werkzeuge künstlicher Intelligenz zum Einsatz. Die inhaltliche und redaktionelle Verantwortung trägt der Autor.','Dieses Werk dient der allgemeinen Bildung, Information und philosophischen Auseinandersetzung mit gesellschaftlichen, historischen und rechtlichen Zusammenhängen. Es ersetzt keine individuelle Rechts-, Steuer- oder Finanzberatung.'])add('p',t);}
async function generate(progress){
  if(!window.jspdf?.jsPDF)throw Error('Lokale PDF-Bibliothek fehlt.');
  const doc=new window.jspdf.jsPDF({orientation:'portrait',unit:'pt',format:[W,H],compress:true,putOnlyUsedFonts:true,precision:3});
  progress('Druckschriften werden geladen …');
  for(const [name,style] of fonts){const r=await fetch('./vendor/Tinos-'+name+'.ttf');if(!r.ok)throw Error('Druckschrift '+name+' fehlt.');const file='Tinos-'+name+'.ttf';doc.addFileToVFS(file,base64(await r.arrayBuffer()));doc.addFont(file,'Tinos',style);}
  const hyphResponse=await fetch('./vendor/hyph-de-1996.pat.txt');if(!hyphResponse.ok)throw Error('Deutsche Trennmuster fehlen.');
  const hyphenate=buildHyphenator(await hyphResponse.text());
  if(!hyphenate('Menschenrechte').length||!hyphenate('Selbstbestimmung').length)throw Error('Trennmuster nicht einsatzbereit.');
  doc.setFont('Tinos','normal');
  doc.setProperties({title:'Ein souveränes Geburtsrecht',author:'Michael Rau',subject:'Buchsatz – Prüfausgabe',creator:'Buchwerkstatt'});
  const r=await fetch('./buchsatz.html',{cache:'no-cache'});if(!r.ok)throw Error('Satzquelle nicht erreichbar.');
  const html=new DOMParser().parseFromString(await r.text(),'text/html'),book=html.querySelector('main.book');
  if(!book)throw Error('Satzquelle fehlt.');applyImprint(book,'print');
  book.querySelectorAll('.workshop-only,script,style').forEach(e=>e.remove());
  const units=Array.from(book.children),chapters=units.filter(x=>/^kapitel-\d\d$/.test(x.id)),notes=book.querySelectorAll('[id^="kapitel-"][id*="-anm-"]'),sources=book.querySelectorAll('[id^="quelle-"]');
  const sourceRefs=book.querySelectorAll('.manuscript a[href^="#kapitel-"][href*="-anm-"]');
  if(chapters.length!==28||book.querySelectorAll('.manuscript').length!==36||book.querySelectorAll('.appendix').length!==10||notes.length!==371||sources.length!==290||sourceRefs.length!==372)throw Error('Satzquelle entspricht nicht dem freigegebenen Bestand: '+[chapters.length,notes.length,sources.length,sourceRefs.length].join('/'));
  const allIds=new Set([...book.querySelectorAll('[id]')].map(e=>e.id));for(const a of book.querySelectorAll('a[href^="#"]'))if(!allIds.has(a.getAttribute('href').slice(1)))throw Error('Fehlendes Quellenziel: '+a.getAttribute('href'));
  const illustrations=new Map();
  if(book.querySelectorAll('.chapter-illustration img').length!==28)throw Error('Satzquelle enthält nicht alle 28 Kapitelillustrationen.');
  for(const u of chapters){
    const img=u.querySelector('.chapter-illustration img');if(!img)continue;
    progress('Kapitelillustration wird geladen: '+u.id);
    const url=new URL(img.getAttribute('src'),new URL('./buchsatz.html',location.href));
    const response=await fetch(url);if(!response.ok)throw Error('Illustration fehlt: '+u.id);
    const bitmap=await createImageBitmap(await response.blob());
    const canvas=document.createElement('canvas');
    // 300 dpi at the actual printed image dimensions, preserving aspect ratio.
    const printScale=Math.min(BODY/bitmap.width,(BOTTOM-TOP)/bitmap.height);
    const scale=Math.max(1,printScale*300/72);
    canvas.width=Math.ceil(bitmap.width*scale);canvas.height=Math.ceil(bitmap.height*scale);
    const ctx=canvas.getContext('2d');ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
    const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
    for(let i=0;i<pixels.data.length;i+=4){const g=Math.round(.299*pixels.data[i]+.587*pixels.data[i+1]+.114*pixels.data[i+2]);pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=g;}
    ctx.putImageData(pixels,0,0);
    illustrations.set(u.id,{data:canvas.toDataURL('image/jpeg',.95),w:canvas.width,h:canvas.height});
    img.closest('figure').remove();canvas.width=canvas.height=1;
  }
  const pages=[],anchors=new Map(),ends=new Map(),measureCache=new Map(),glyphCache=new Set(),pending=[];let page=null,y=TOP,col=-1,mode='normal',chapterLabel='',tocSpec=null,shortenPage=0,shortenBy=0,hyphenCount=0,indexExact=0,indexFallback=0,tailAdjusted=0;
  const reg={size:11,leading:15,style:'normal',indent:13.4,align:'justify',gap:1.5};
  const app={size:10,leading:13,style:'normal',indent:0,align:'left',gap:2};
  function fontStyle(s){return s.bold?(s.italic?'bolditalic':'bold'):(s.italic?'italic':'normal');}
  function measure(t,s){if(!t)return 0;const key=s.style+'|'+s.size+'|'+t;let v=measureCache.get(key);if(v!==undefined)return v;doc.setFont('Tinos',s.style);doc.setFontSize(s.size);const f=doc.getFont().metadata;for(const c of t){const g=s.style+'|'+c;if(!glyphCache.has(g)){if(c!==' '&&typeof f.characterToGlyph==='function'&&!f.characterToGlyph(c.codePointAt(0)))throw Error('Druckschrift enthält Zeichen nicht: '+c+' (U+'+c.codePointAt(0).toString(16)+')');glyphCache.add(g);}}v=doc.getTextWidth(t);if(!Number.isFinite(v))throw Error('Ungültige Schriftmetrik');if(measureCache.size<180000)measureCache.set(key,v);return v;}
  function xbase(p=page){return p.n%2?INNER:OUTER;}
  function width(){return col<0?BODY:(BODY-16)/2;}
  function left(){return xbase()+(col===1?(BODY+16)/2:0);}
  function newPage(kind='text'){page={n:pages.length+1,kind,ops:[],lines:[],label:chapterLabel};pages.push(page);y=TOP;col=-1;return page;}
  function next(){if(mode==='index'&&col===0){col=1;y=page.columnTop||TOP;return;}newPage();if(mode==='index'){col=0;page.columnTop=TOP;}}
  function pageLimit(){return page.n===shortenPage?BOTTOM-shortenBy:BOTTOM;}
  function ensure(h){if(y+h>pageLimit()+.001)next();}
  function mark(id){if(id&&!anchors.has(id))anchors.set(id,{n:page.n,y});}
  function markTree(e){if(e.id)mark(e.id);for(const n of e.querySelectorAll('[id]'))mark(n.id);}
  function pageStart(id,kind='text',right=false){mode='normal';if(right&&(pages.length+1)%2===0)newPage('blank');newPage(kind);mark(id);}
  function opText(t,x,baseline,s,href){if(!t)return;page.ops.push({t,x,y:baseline,size:s.size,style:s.style,href,w:measure(t,s)});}
  function lineRule(x1,x2,yy){page.ops.push({rule:true,x1,x2,y:yy});}
  function inline(root,base,opts={}){
    const out=[];function add(t,s){if(t)out.push({t,...s});}
    function walk(n,s){
      if(n.nodeType===3){add(n.nodeValue.replace(/[\t\r\n]+/g,' '),s);return;}
      if(n.nodeType!==1)return;const tag=n.tagName.toLowerCase();if(n.classList.contains('workshop-only'))return;
      if(tag==='br'){add('\n',s);return;}
      const q={...s};
      if(tag==='b'||tag==='strong')q.bold=true;
      if(tag==='i'||tag==='em'||tag==='cite')q.italic=true;
      if(tag==='sup'){q.size=base.size*.73;q.rise=base.size*.33;}
      if(tag==='a')q.href=n.getAttribute('href')||'';
      q.style=fontStyle(q);
      const isBlock=tag==='p'||n.classList.contains('source-url');
      if(isBlock&&n!==root)add('\n',s);
      for(const c of n.childNodes)walk(c,q);
      if(tag==='a'&&opts.urls&&/^https?:\/\//.test(q.href)&&n.textContent.trim()!==q.href){add(' ('+q.href+')',{...q,size:Math.min(q.size,8),bold:false,italic:false,style:'normal'});}
      if(isBlock&&n!==root)add('\n',s);
    }
    const s={size:base.size,style:base.style,bold:base.style.includes('bold'),italic:base.style.includes('italic'),rise:0,href:''};
    walk(root,s);return out;
  }
  function literal(t,base,href=''){return [{t,size:base.size,style:base.style||'normal',rise:0,href}];}
  function groupRuns(runs){const words=[];let word=[],space=false;const flush=()=>{if(word.length){words.push({pieces:word,space});word=[];space=false;}};
    for(const run of runs){const raw=run.t.replace(/\r/g,'').replace(/\u00ad/g,'');for(const t of raw.split(/(\n|[^\S\n]+)/)){if(!t)continue;if(t==='\n'){flush();words.push({br:true});space=false;}else if(/^\s+$/.test(t)){flush();space=true;}else{const p={...run,t};p.w=measure(t,p);word.push(p);}}}flush();return words;}
  function wrap(runs,max,firstIndent=0,allowHyphen=false){
    const groups=groupRuns(runs),lines=[];let line=[],used=0,limit=max-firstIndent,indent=firstIndent;
    const finish=(last=false,hyphenated=false)=>{if(line.length)lines.push({groups:line,w:used,indent,last,hyphenated});line=[];used=0;indent=0;limit=max;};
    function put(g){let w=g.pieces.reduce((a,p)=>a+p.w,0),sp=line.length&&g.space?measure(' ',g.pieces[0]):0;
      if(allowHyphen&&line.length&&used+sp+w>limit+.001&&g.pieces.length===1){
        const p=g.pieces[0],m=p.t.match(/^([„‚(«]*)([A-Za-zÄÖÜäöüßẞ]{7,})([.,;:!?“‘»)]*)$/u);
        if(m&&!p.href&&!p.rise&&!/^[A-ZÄÖÜ]{2}/.test(m[2])){
          const available=limit-used-sp,remaining=limit-used;
          for(const k of hyphenate(m[2]).slice().reverse()){
            const at=m[1].length+k,head=p.t.slice(0,at)+'-',tail=p.t.slice(at),hw=measure(head,p);
            if(hw<=available+.001&&remaining-hw-sp<=Math.max(14,limit*.09)){
              const h={...p,t:head,w:hw};line.push({pieces:[h],w:hw,sp});used+=sp+hw;finish(false,true);
              const t={...p,t:tail,w:measure(tail,p)};put({pieces:[t],space:false});return;
            }
          }
        }
      }
      if(line.length&&used+sp+w>limit+.001)finish();
      if(w>limit+.001){for(const p of g.pieces){let part='';for(const c of p.t){const trial=part+c;if(measure(trial,p)>limit-used&&part){const z={...p,t:part,w:measure(part,p)};line.push({pieces:[z],w:z.w,sp:0});used+=z.w;finish();part='';}else if(!part&&used>0&&measure(c,p)>limit-used)finish();part+=c;}if(part){const z={...p,t:part,w:measure(part,p)};line.push({pieces:[z],w:z.w,sp:0});used+=z.w;}}return;}
      const gap=line.length&&g.space?measure(' ',g.pieces[0]):0;line.push({pieces:g.pieces,w,sp:gap});used+=gap+w;
    }
    for(const g of groups){if(g.br){finish(true);}else put(g);}finish(true);return lines;
  }
  function drawLine(line,x,top,max,base,align=base.align){
    let xx=x+line.indent,available=max-line.indent;
    if(align==='center')xx+=(available-line.w)/2;
    if(align==='right')xx+=available-line.w;
    const count=line.groups.filter(g=>g.sp>0).length;
    const stretch=count?Math.max(0,available-line.w)/count:0;
    const extra=align==='justify'&&!line.last&&count&&stretch<=base.size*.55?stretch:0;
    page.lines.push({text:line.groups.map(g=>(g.sp?' ':'')+g.pieces.map(p=>p.t).join('')).join(''),hyphenated:!!line.hyphenated});
    if(line.hyphenated)hyphenCount++;
    const baseline=top+base.size*.88;
    let merged=null;
    const emit=()=>{if(merged){opText(merged.t,merged.x,baseline-(merged.rise||0),merged,merged.href);merged=null;}};
    for(const g of line.groups){if(g.sp){if(extra===0&&merged&&!merged.href&&g.pieces[0].style===merged.style&&g.pieces[0].size===merged.size&&!g.pieces[0].href&&g.pieces[0].rise===merged.rise){merged.t+=' ';}else emit();xx+=g.sp+extra;}
      for(const p of g.pieces){if(merged&&merged.style===p.style&&merged.size===p.size&&merged.href===p.href&&merged.rise===p.rise){merged.t+=p.t;}else{emit();merged={...p,x:xx};}xx+=p.w;}
      if(extra>0)emit();
    }emit();
  }
  function paragraph(runs,base,opts={}){
    const lines=wrap(runs,width()-(opts.inset||0)*2,opts.indent??base.indent??0,base.align==='justify');if(!lines.length)return;
    const lead=base.leading,gap=opts.gap??base.gap??0;let i=0;
    if(opts.keep&&lines.length*lead<=BOTTOM-TOP)ensure(lines.length*lead+gap);
    while(i<lines.length){let room=Math.floor((pageLimit()-y+.001)/lead),remaining=lines.length-i;
      if(room<Math.min(3,remaining)&&y>TOP+1){next();continue;}
      let take=Math.min(room,remaining);if(remaining>take&&remaining-take<3&&take>3)take=remaining-3;
      if(take<=0){next();continue;}
      if(i===0&&opts.onStart)opts.onStart();
      for(let j=0;j<take;j++){drawLine(lines[i++],left()+(opts.inset||0),y,width()-(opts.inset||0)*2,base);y+=lead;}
      if(i<lines.length)next();
    }y+=gap;
  }
  function heading(e,base,opts={}){
    const b={...base,size:opts.size||13.6,leading:opts.leading||17,style:'bold',indent:0,align:'left',gap:0};
    const lines=wrap(inline(e,b),width());const before=opts.before??10,after=opts.after??7;
    ensure(before+lines.length*b.leading+after+base.leading*3);if(y>TOP+1)y+=before;mark(e.id);
    for(const l of lines){drawLine(l,left(),y,width(),b);y+=b.leading;}y+=after;
  }
  function table(e,base,opts){
    const rows=[...e.rows];if(!rows.length)return;const n=rows[0].cells.length,ratios=n===4?[.22,.39,.25,.14]:n===3?[.30,.40,.30]:n===2?[.36,.64]:Array(n).fill(1/n);
    const sizes=ratios.map(a=>a*width()),lead=11.5,pad=3;let header=null;
    function drawRow(row,isHeader=false,repeated=false){
      if(row.cells.length!==n)throw Error('Nicht unterstützte Tabellenstruktur: '+row.textContent.slice(0,70));
      const b={size:9,leading:lead,style:isHeader?'bold':'normal',indent:0,align:'left'};
      const ls=[...row.cells].map((c,j)=>wrap(inline(c,b,opts),sizes[j]-2*pad)),max=Math.max(1,...ls.map(a=>a.length));let i=0;
      if(max*lead+2*pad<=BOTTOM-TOP&&y+max*lead+2*pad>BOTTOM){next();if(header&&!isHeader)drawRow(header,true,true);}
      if(!repeated)markTree(row);
      while(i<max){let room=Math.floor((BOTTOM-y-2*pad)/lead);if(room<1){next();if(header&&!isHeader)drawRow(header,true,true);room=Math.floor((BOTTOM-y-2*pad)/lead);}
        const take=Math.min(max-i,room);let x=left();for(let j=0;j<n;j++){for(let k=0;k<take;k++){const l=ls[j][i+k];if(l)drawLine(l,x+pad,y+pad+k*lead,sizes[j]-pad*2,b);}x+=sizes[j];}
        y+=take*lead+2*pad;lineRule(left(),left()+width(),y-.5);i+=take;
        if(i<max){next();if(header&&!isHeader)drawRow(header,true,true);}
      }
    }
    if(rows[0].parentElement.tagName==='THEAD'){header=rows.shift();drawRow(header,true);}for(const row of rows)drawRow(row);y+=5;
  }
  function walk(e,base,opts={}){
    if(e.nodeType!==1)return;const tag=e.tagName.toLowerCase();
    if(tag==='h1'||tag==='h2'||tag==='h3'||tag==='h4'){heading(e,base,{size:tag==='h1'?21:tag==='h2'?13.6:12,leading:tag==='h1'?25:tag==='h2'?17:15,before:tag==='h1'?0:10,after:tag==='h1'?17:6});return;}
    if(tag==='section'){ensure(base.leading*4+10);mark(e.id);}
    else if(e.id&&!['p','blockquote','dt','dd'].includes(tag))mark(e.id);
    if(tag==='table'){table(e,base,opts);return;}
    if(tag==='p'||tag==='blockquote'||tag==='dt'||tag==='dd'){
      const b={...base,style:tag==='dt'?'bold':base.style,align:tag==='blockquote'?'left':base.align};
      const prev=e.previousElementSibling,indent=tag==='p'&&prev?.tagName==='P'?base.indent:0;
      const runs=inline(e,b,opts);if(tag==='blockquote'){ensure(base.leading*3);y+=4;}
      paragraph(runs,b,{onStart:()=>markTree(e),indent,inset:tag==='blockquote'?12:0,keep:tag==='blockquote'||tag==='dt',gap:tag==='blockquote'?7:base.gap});return;
    }
    if(tag==='ol'||tag==='ul'){let number=Number(e.getAttribute('start')||1);for(const li of e.children){if(li.tagName!=='LI')throw Error('Unbekannter Listeneintrag');ensure(base.leading*2);const plain=e.classList.contains('source-list'),note=li.id.match(/^kapitel-\d\d-anm-(\d+)$/),n=note?Number(note[1]):Number(li.getAttribute('value')||number),prefix=note?n+'. ':plain?'':tag==='ol'?n+'. ':'• ';const runs=[...literal(prefix,base),...inline(li,base,opts)];paragraph(runs,base,{onStart:()=>markTree(li),indent:0,keep:plain||!!li.id,gap:plain?5:3});number=n+1;}return;}
    if(tag==='dl'){for(const c of e.children){if(c.tagName==='DT')ensure(base.leading*3);walk(c,base,opts);}return;}
    if(['div','section','article','main','header'].includes(tag)){for(const n of e.childNodes){if(n.nodeType===3&&n.textContent.trim())paragraph(literal(n.textContent,base),base,{indent:0});else if(n.nodeType===1)walk(n,base,opts);}return;}
    if(e.textContent.trim()){markTree(e);paragraph(inline(e,base,opts),base,{indent:0});}
  }
  function centered(unit){
    pageStart(unit.id,'display',true);const lines=[];function add(el,size,leading,style='normal',gap=0){const b={size,leading,style,indent:0,align:'center'};for(const l of wrap(inline(el,b),BODY-10))lines.push({l,b,gap:0});if(lines.length)lines.at(-1).gap=gap;}
    if(unit.id==='haupttitel'){add(unit.querySelector('.author'),14.7,20,'normal',27);add(unit.querySelector('h1'),28,34,'normal',17);add(unit.querySelector('.subtitle'),13.4,20);}
    else if(unit.classList.contains('part')){const num=unit.querySelector('.partnum');if(num)add(num,13,19,'normal',17);add(unit.querySelector('h1'),22,27);}
    else add(unit.querySelector('h1'),20,26);
    const total=lines.reduce((s,x)=>s+x.b.leading+x.gap,0);y=(TOP+BOTTOM-total)/2;for(const {l,b,gap} of lines){drawLine(l,left()+5,y,BODY-10,b);y+=b.leading+gap;}
  }
  function reserveTOC(unit){
    chapterLabel='Inhaltsverzeichnis';pageStart(unit.id,'text');
    const headingEl=unit.querySelector('h1');heading(headingEl,reg,{size:21,leading:25,before:0,after:14});
    const rows=[],items=[];for(const li of unit.querySelectorAll('.toc-list li')){const a=li.querySelector('a'),b={size:10.5,leading:13,style:li.classList.contains('toc-part')?'bold':'normal',indent:0,align:'left'},indent=li.classList.contains('toc-chapter')||li.classList.contains('toc-appendix')?12:0,lines=wrap(inline(a,b),BODY-30-indent);
      items.push({lines,b,indent,href:a.getAttribute('href').slice(1),w:BODY-30-indent,h:lines.length*b.leading+(li.classList.contains('toc-part')?4:2)});
    }
    const start=page.n;for(const item of items){ensure(item.h);rows.push({...item,p:page,x:left()+item.indent,y});y+=item.h;}
    if(page.n-start>1)throw Error('Inhaltsverzeichnis passt nicht auf zwei Seiten.');
    tocSpec=rows;
  }
  function index(unit){
    pageStart(unit.id,'text');const b={...app,size:10,leading:13};
    for(const e of unit.children){if(e.tagName!=='DL')walk(e,b,{urls:true});}
    paragraph(literal('S. = automatisch ermittelte Wortfundstellen; „ab S.“ = Kapitelbeginn, wenn keine eindeutige Wortfundstelle vorliegt.',b),b,{indent:0,gap:7});
    mode='index';col=0;page.columnTop=y;
    const dl=unit.querySelector('dl');if(!dl)throw Error('Stichwortregister fehlt.');
    const norm=t=>t.toLocaleLowerCase('de-DE').normalize('NFC').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
    const pageText=new Map();
    function pageWords(n){if(pageText.has(n))return pageText.get(n);let t='';for(const l of pages[n-1].lines){t+=l.hyphenated?l.text.slice(0,-1):l.text+' ';}const v=' '+norm(t)+' ';pageText.set(n,v);return v;}
    function terms(t){const a=[t.replace(/\([^)]*\)/g,'').trim(),...Array.from(t.matchAll(/\(([^)]+)\)/g),m=>m[1])];return [...new Set(a.map(norm).filter(x=>x.length>=2))];}
    for(const dt of dl.querySelectorAll('dt')){const dd=dt.nextElementSibling;if(!dd||dd.tagName!=='DD')throw Error('Registereintrag unvollständig.');
      const bold={...b,style:'bold'},needles=terms(dt.textContent),runs=[];
      const chapterLinks=[...dd.querySelectorAll('a[href^="#kapitel-"]')];if(!chapterLinks.length)throw Error('Register ohne Kapitelzuordnung: '+dt.textContent);
      for(const a of chapterLinks){const id=a.getAttribute('href').slice(1),s=anchors.get(id)?.n,t=ends.get(id);if(!s||!t)throw Error('Registerziel '+id);
        const hits=[];for(let n=s;n<=t;n++)if(needles.some(term=>pageWords(n).includes(' '+term+' ')))hits.push(n);
        if(runs.length)runs.push(...literal('; ',b));
        runs.push(...literal('Kap. '+a.textContent.trim()+': ',b,'#'+id));
        if(!hits.length){indexFallback++;runs.push(...literal('ab S. '+s,b,'#'+id));continue;}
        indexExact++;runs.push(...literal('S. ',b));
        for(let i=0;i<hits.length;i++){const first=hits[i];let last=first;while(i+1<hits.length&&hits[i+1]===last+1)last=hits[++i];const target='register-fundstelle-p'+first;if(!anchors.has(target))anchors.set(target,{n:first,y:TOP});runs.push(...literal(String(first)+(last>first?'–'+last:''),b,'#'+target));if(i+1<hits.length)runs.push(...literal(', ',b));}
      }
      const h=(wrap(inline(dt,bold),width()).length+wrap(runs,width()).length)*b.leading+5;ensure(h);
      paragraph(inline(dt,bold),bold,{onStart:()=>markTree(dt),indent:0,gap:0,keep:true});paragraph(runs,b,{onStart:()=>markTree(dd),indent:0,gap:5,keep:true});
    }mode='normal';col=-1;
  }
  function chapter(u,base,opts){
    const start=pages.length,snapshot=new Map(anchors),hyphBefore=hyphenCount;
    const render=()=>{
      pageStart(u.id);
      const h=u.querySelector('.chapter-heading'),label=h?.querySelector('.chapter-label'),title=h?.querySelector('.chapter-title');if(!label||!title)throw Error('Kapitelüberschrift fehlt: '+u.id);
      const lb={size:9.3,leading:13,style:'normal',indent:0,align:'left',gap:8};paragraph(inline(label,lb),lb,{indent:0});heading(title,base,{size:21,leading:25,before:0,after:17});for(const e of u.children)if(e!==h)walk(e,base,opts);
    };
    render();const tail=page.lines.length;
    if(pages.length-start>=2&&tail<8){
      const original=pages.slice(start),originalAnchors=new Map(anchors),originalHyph=hyphenCount;
      pages.length=start;anchors.clear();for(const [k,v] of snapshot)anchors.set(k,v);hyphenCount=hyphBefore;
      shortenPage=original.at(-2).n;shortenBy=(9-tail)*base.leading;
      render();shortenPage=0;shortenBy=0;
      if(pages.length!==start+original.length||page.lines.length<=tail){pages.length=start;pages.push(...original);anchors.clear();for(const [k,v] of originalAnchors)anchors.set(k,v);hyphenCount=originalHyph;page=pages.at(-1);}else tailAdjusted++;
    }
    ends.set(u.id,page.n);
  }
  for(let i=0;i<units.length;i++){
    const u=units[i];chapterLabel=u.querySelector('h1')?.textContent.trim()||'Ein souveränes Geburtsrecht';progress('Buchsatz: '+(i+1)+' / '+units.length+' – '+chapterLabel);
    if(u.classList.contains('part')||u.classList.contains('titlepage')||u.classList.contains('halftitle'))centered(u);
    else if(u.id==='inhaltsverzeichnis')reserveTOC(u);
    else if(u.id==='stichwortregister')index(u);
    else if(u.id==='impressum'){pageStart(u.id,'display');y=TOP+18;const imprintPage=page.n;walk(u,{...app,leading:13});if(page.n!==imprintPage)throw Error('Impressum passt nicht auf Seite 4.');}
    else{
      const base=u.classList.contains('appendix')?app:reg,opts={urls:u.classList.contains('appendix')&&!u.classList.contains('source-register')};
      if(/^kapitel-\d\d$/.test(u.id)){
        const image=illustrations.get(u.id);
        if(image){if((pages.length+1)%2===1)newPage('blank');newPage('illustration');page.image=image;}
        chapter(u,base,opts);
      }
      else{pageStart(u.id);for(const e of u.children)walk(e,base,opts);}
    }
    if(i%2===0)await pause();
  }
  if(!tocSpec)throw Error('Inhaltsverzeichnis fehlt.');
  for(const row of tocSpec){page=row.p;let top=row.y;for(const l of row.lines){drawLine(l,row.x,top,row.w,row.b);top+=row.b.leading;}const dest=anchors.get(row.href);if(!dest)throw Error('Inhaltsverzeichnisziel fehlt: '+row.href);const t=String(dest.n);opText(t,xbase()+BODY-measure(t,row.b),row.y+row.b.size*.88,row.b,'#'+row.href);}
  if(pages.length%2)newPage('blank');
  if(pages.length>700)throw Error('Der Buchumfang überschreitet 700 Seiten. Bundsteg muss vor Ausgabe angepasst werden.');
  for(const a of book.querySelectorAll('a[href^="#"]')){const id=a.getAttribute('href').slice(1);if(!anchors.has(id))throw Error('Nicht gesetztes Sprungziel: '+id);}
  progress('PDF wird aufgebaut – '+pages.length+' Seiten …');
  let linkCount=0;for(let i=0;i<pages.length;i++){page=pages[i];if(i)doc.addPage([W,H],'portrait');doc.setTextColor(0,0,0);
    if(page.image){const a=page.image,k=Math.min(BODY/a.w,(BOTTOM-TOP)/a.h);doc.addImage(a.data,'JPEG',xbase()+(BODY-a.w*k)/2,TOP+(BOTTOM-TOP-a.h*k)/2,a.w*k,a.h*k);}
    if(page.kind==='text'){const fol={size:9,style:'normal'};const num=String(page.n);opText(num,page.n%2?W-OUTER-measure(num,fol):OUTER,H-10*mm,fol);if(i>0&&page.n%2===0){const h={size:8,style:'normal'};opText('Ein souveränes Geburtsrecht',OUTER,10*mm,h);}}
    for(const o of page.ops){if(o.rule){doc.setDrawColor(140);doc.setLineWidth(.3);doc.line(o.x1,o.y,o.x2,o.y);continue;}
      doc.setFont('Tinos',o.style);doc.setFontSize(o.size);doc.text(o.t,o.x,o.y,{baseline:'alphabetic'});
      if(o.href&&o.w>0){const a=o.href.startsWith('#')?anchors.get(o.href.slice(1)):null;if(a){doc.link(o.x,o.y-o.size,o.w,o.size*1.25,{pageNumber:a.n,top:a.y});linkCount++;}else if(/^https?:\/\//.test(o.href)){doc.link(o.x,o.y-o.size,o.w,o.size*1.25,{url:o.href});linkCount++;}}
    }if(i%15===0){progress('PDF-Seiten werden geschrieben: '+(i+1)+' / '+pages.length);await pause();}
  }
  if(doc.internal.getNumberOfPages()!==pages.length)throw Error('Seitenzahl stimmt nicht.');
  if(doc.outline?.add){for(const row of tocSpec){const a=anchors.get(row.href),unit=units.find(u=>u.id===row.href);if(unit)doc.outline.add(null,unit.querySelector('h1')?.textContent.trim()||row.href,{pageNumber:a.n});}}
  const blob=doc.output('blob');if(blob.size<100000||blob.type!=='application/pdf')throw Error('PDF-Ausgabe unvollständig.');
  return {blob,pages:pages.length,links:linkCount,notes:notes.length,sources:sources.length,chapters:chapters.length,hyphenCount,indexExact,indexFallback,tailAdjusted};
}
let busy=false;
$('make').addEventListener('click',async()=>{if(busy)return;busy=true;$('make').disabled=true;$('save').hidden=true;$('status').classList.remove('error');try{const result=await generate(s=>{$('status').textContent=s;});const filename='Ein-souveraenes-Geburtsrecht-Innenteil-Pruefausgabe-1.5.pdf';const format=result.pages+' Seiten · 152,4 × 228,6 mm · '+(result.blob.size/1048576).toFixed(2)+' MB';const token=await store(result.blob,{filename,format,created:Date.now()});$('status').textContent='PDF erstellt: '+format+' · '+result.links+' PDF-Verweise. '+result.hyphenCount+' Trennungen; '+result.tailAdjusted+' Kapitelenden verbessert; Register: '+result.indexExact+' Kapitelzuordnungen mit Wortfundstellen, '+result.indexFallback+' mit Kapitelbeginn. Prüfausgabe, keine Druckfreigabe.';$('save').href='./pdf-speichern.html?token='+encodeURIComponent(token);$('save').hidden=false;}catch(e){console.error(e);$('status').textContent='PDF konnte nicht erstellt werden: '+(e.message||String(e));$('status').classList.add('error');}finally{busy=false;$('make').disabled=false;}});
})();
