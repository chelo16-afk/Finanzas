'use strict';
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const store={get(k,d){try{return JSON.parse(localStorage.getItem('ttpcot.'+k))??d}catch{return d}},
  set(k,v){try{localStorage.setItem('ttpcot.'+k,JSON.stringify(v));return true}catch{return false}}};
const num=v=>{const n=parseFloat(String(v??'').replace(/[$,\s]/g,''));return isFinite(n)&&n>0?n:0};
const pct=v=>Math.min(100,num(v));
const cents=n=>Math.round(n*100+1e-6);
const money=c=>'$'+(c/100).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const unit=v=>'$'+num(v).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:4});
const DEF={vendedor:'',iniciales:'',...window.CONFIG};
const cfg=()=>({...DEF,...store.get('cfg',{})});

/* ---------- captura rápida ---------- */
const N='(\\d+(?:\\.\\d+)?|\\.\\d+)';
function normDim(t){
  const m=String(t).match(new RegExp(`^\\s*${N}\\s*[x×*]\\s*${N}(?:\\s*[x×*]\\s*${N})?\\s*(cm|mm|m|in|pulg(?:adas)?)?\\s*$`,'i'));
  return m?[m[1],m[2],m[3]].filter(Boolean).join(' × ')+' '+(m[4]||'cm').toLowerCase():String(t).trim();
}
function parseLine(line){
  let s=' '+line.trim()+' ',medida='',precio='',cantidad='';
  s=s.replace(/(\d)\s+por\s+(\d+(?:\.\d+)?)\s+por\s+(\d)/i,'$1x$2x$3');
  s=s.replace(new RegExp(`${N}\\s*[x×*]\\s*${N}(?:\\s*[x×*]\\s*${N})?(?:\\s*(?:cm|mm|m|in|pulg(?:adas)?)(?![a-záéíóúñ]))?`,'i'),m=>{medida=normDim(m);return ' | '});
  s=s.replace(/(\d),(?=\d{3}(?!\d))/g,'$1');
  const take=(re,fn)=>{let hit=false;s=s.replace(re,(...a)=>{hit=true;return fn(...a)});return hit};
  const P=(_,n)=>{precio=n;return ' | '};
  take(new RegExp(`(?:precio(?:\\s+unitario)?|costo|\\bp\\.?u\\.?|\\sa|@)\\s*:?\\s*(?:de\\s+)?\\$?\\s*${N}(?:\\s*(?:pesos|mxn|c\\/u|cada\\s+un[ao]))*`,'i'),P)
   ||take(new RegExp(`\\$\\s*${N}(?:\\s*(?:pesos|mxn|c\\/u|cada\\s+un[ao]))*`,'i'),P)
   ||take(new RegExp(`${N}\\s*(?:pesos|mxn|c\\/u|cada\\s+un[ao])`,'i'),P);
  take(new RegExp(`(?:cantidad|cant\\.?)\\s*:?\\s*(?:de\\s+)?${N}`,'i'),(_,n)=>{cantidad=n;return ' '})
   ||take(new RegExp(`${N}\\s*(?:pzas?\\b\\.?|pz\\b\\.?|piezas?|unidades|uds?\\b\\.?)`,'i'),(_,n)=>{cantidad=n;return ' '})
   ||take(new RegExp(`${N}(?=\\s*(?:cajas?|rollos?|paquetes?|millar(?:es)?|kg|hojas?|bolsas?|charolas?))`,'i'),(_,n)=>{cantidad=n;return ' '});
  // números sueltos: primero cantidad, luego precio (ignora especificaciones como "32 ECT")
  s=s.replace(new RegExp(`(^|[\\s,|])${N}(?=[\\s,|])(?!\\s*(?:ect|cm|mm|lbs?|libras|micras|puntos)\\b)`,'gi'),(m,a,n)=>{
    if(!cantidad){cantidad=n;return a} if(!precio){precio=n;return a} return m});
  let d=s.replace(/\bmedidas?\b\s*:?|\bprecio\b\s*:?/gi,' ').replace(/[|,;]+/g,' ').replace(/\s+/g,' ').trim()
    .replace(/^(?:(?:de|con|y|a|x|-|:)\s+)+/i,'').replace(/(?:\s+(?:de|con|y|a|x|-|:))+$/i,'').replace(/^[-:.]$/,'');
  if(!d||/^(cajas?|de)$/i.test(d))d='Caja de cartón';
  return{desc:d[0].toUpperCase()+d.slice(1),medida,cantidad,precio};
}

/* ---------- descuento por volumen (por línea, solo cajas) ---------- */
const autoD=it=>!/caja|armable/i.test(it.desc)?0:cfg().descuentos.reduce((d,[n,p])=>num(it.cantidad)>=n?Math.max(d,p):d,0);
const setD=it=>{if(!it.dm)it.d=String(autoD(it)||'');return it};
// cotizaciones guardadas antes de existir este descuento: conservan su total
const mig=x=>{x.items.forEach(i=>{if(i.d===undefined){i.d='';i.dm=true}});return x};

/* ---------- cálculo (todo en centavos) ---------- */
function calc(q){
  const imp=q.items.map(i=>cents(num(i.cantidad)*num(i.precio)*(1-pct(i.d)/100)));
  const sub=imp.reduce((a,b)=>a+b,0),desc=Math.round(sub*pct(q.desc)/100),env=cents(num(q.envio)),base=sub-desc+env;
  const iva=q.iva==='mas'?Math.round(base*.16):q.iva==='inc'?base-Math.round(base/1.16):0;
  const total=q.iva==='mas'?base+iva:base;
  return{imp,sub,desc,env,base,iva,total};
}
function totRows(q,c){
  const r=[['Subtotal',money(c.sub)]];
  if(c.desc)r.push([`Descuento extra (${pct(q.desc)}%)`,'-'+money(c.desc)]);
  if(c.env)r.push(['Envío',money(c.env)]);
  if(q.iva==='mas'){if(c.desc||c.env)r.push(['Base',money(c.base)]);r.push(['IVA (16%)',money(c.iva)])}
  r.push(['TOTAL',money(c.total),'T']);
  if(q.iva==='inc')r.push(['IVA incluido (16%)',money(c.iva)]);
  return r;
}

/* ---------- estado ---------- */
const today=()=>{const d=new Date();return[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')};
const blank=()=>({desc:'',medida:'',cantidad:'',precio:'',d:'',dm:false});
function nextFolio(){
  const i=cfg().iniciales.trim().toUpperCase(),pre='COT-'+(i?i+'-':'');
  const used=new Set(store.get('hist',[]).map(h=>h.folio));let n=store.get('seq',0)+1;
  while(used.has(pre+String(n).padStart(4,'0')))n++;
  return pre+String(n).padStart(4,'0');
}
function fresh(){const c=cfg();return{id:Date.now().toString(36)+Math.random().toString(36).slice(2,6),folio:nextFolio(),fecha:today(),vigencia:c.vigencia,notas:c.notas,
  iva:c.iva||'inc',desc:'',envio:'',cliente:'',contacto:'',cTel:'',cMail:'',cDir:'',items:[blank()]}}
let q=mig(store.get('draft',null)||fresh());
const say=(t,e)=>{$('#msg').textContent=t||'';$('#msg').className=e?'e':''};

function renderItems(){
  $('#items').replaceChildren(...q.items.map((it,i)=>{
    const d=document.createElement('div');d.className='it';d.dataset.i=i;
    d.innerHTML=`<label class="d">Descripción<input data-k="desc"></label><label class="m">Medidas<input data-k="medida" placeholder="40x30x20"></label>
<label>Cantidad<input class="n" data-k="cantidad" inputmode="decimal"></label><label>Precio unitario<input class="n" data-k="precio" inputmode="decimal"></label><label>Desc. (%)<input class="n" data-k="d" inputmode="decimal"></label>
<output aria-label="Importe"></output><button class="x" data-del aria-label="Quitar línea ${i+1}">✕</button>`;
    d.querySelectorAll('[data-k]').forEach(e=>e.value=it[e.dataset.k]);return d}));
}
function refresh(){
  const c=calc(q);
  $$('.it output').forEach((o,i)=>o.textContent=money(c.imp[i]));
  $('#tot').replaceChildren(...totRows(q,c).map(([a,b,k])=>{const d=document.createElement('div');if(k)d.className=k;
    for(const t of[a,b]){const s=document.createElement('span');s.textContent=t;d.append(s)}return d}));
  $('#barT').textContent='Total '+money(c.total);store.set('draft',q);
}
function render(){$$('[data-f]').forEach(e=>e.value=q[e.dataset.f]??'');renderItems();refresh();$$('.bad').forEach(e=>e.classList.remove('bad'))}
function onColor(hex){const v=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(x=>x<=.03928?x/12.92:((x+.055)/1.055)**2.4);
  return .2126*v[0]+.7152*v[1]+.0722*v[2]>.32?'#0b2a5e':'#ffffff'}
function theme(){const c=cfg();document.documentElement.style.setProperty('--ac',c.color);document.documentElement.style.setProperty('--on',onColor(c.color));$('#hEmp').textContent=c.logo?'':c.empresa;$('#hLogo').hidden=!c.logo;if(c.logo){$('#hLogo').src=c.logo;$('#hLogo').alt=c.empresa}}
function show(v){for(const x of['vForm','vHist','vCfg'])$('#'+x).hidden=x!==v;$('#bar').hidden=v!=='vForm';scrollTo(0,0)}

/* ---------- PDF ---------- */
const clean=t=>String(t??'').replace(/[“”]/g,'"').replace(/[‘’]/g,"'").replace(/[–—]/g,'-').replace(/…/g,'...').replace(/[^\n\x20-\x7e\xa0-\xff]/g,'');
const dmy=s=>{const[y,m,d]=s.split('-');return`${d}/${m}/${y}`};
function until(f,days){const[y,m,d]=f.split('-').map(Number),x=new Date(y,m-1,d+Math.round(num(days)));return[x.getDate(),x.getMonth()+1].map(n=>String(n).padStart(2,'0')).join('/')+'/'+x.getFullYear()}
function makePDF(q){
  const co=cfg(),c=calc(q),doc=new jspdf.jsPDF({unit:'mm',format:'letter'}),W=215.9,H=279.4,M=18,R=W-M,INK='#0b2a5e',MUT='#5c6675';
  // el color de marca puede ser muy claro para usarse como texto sobre blanco
  const TX=onColor(co.color)==='#ffffff'?co.color:INK;
  const T=(t,x,y,o={})=>{doc.setFont('helvetica',o.b?'bold':'normal').setFontSize(o.s||9.5).setTextColor(o.c||INK);
    const L=o.w?doc.splitTextToSize(clean(t),o.w):[clean(t)];doc.text(L,x,y,{align:o.a||'left',lineHeightFactor:1.3});return y+L.length*(o.s||9.5)*.3528*1.3};
  const room=(y,h)=>{if(y+h>H-18){doc.addPage();return M+4}return y};
  let y=M+4,ly=y;
  if(co.logo){try{const p=doc.getImageProperties(co.logo),k=Math.min(50/p.width,20/p.height);doc.addImage(co.logo,p.fileType,M,M-2,p.width*k,p.height*k);ly=M-2+p.height*k+6}catch{}}
  if(ly===y)ly=T(co.empresa,M,ly,{b:1,s:13,w:95});
  for(const l of[[co.telefono,co.correo].filter(Boolean).join('  ·  '),co.direccion,co.sitio])if(l)ly=T(l,M,ly,{c:MUT,s:9,w:95});
  T('COTIZACIÓN',R,y,{b:1,s:20,a:'right',c:TX});let ry=y+7;
  ry=T('No. '+q.folio,R,ry,{a:'right',b:1});ry=T('Fecha: '+dmy(q.fecha),R,ry,{a:'right',c:MUT});
  if(num(q.vigencia))ry=T('Válida hasta: '+until(q.fecha,q.vigencia),R,ry,{a:'right',c:MUT});
  if(co.vendedor)ry=T('Atendido por: '+co.vendedor,R,ry,{a:'right',c:MUT,w:80});
  y=Math.max(ly,ry)+7;
  T('COTIZADO PARA',M,y,{b:1,s:8,c:TX});
  let a=T(q.cliente,M,y+5.5,{b:1,w:R-M});
  for(const l of[q.contacto,q.cTel,q.cMail,q.cDir])if(l)a=T(l,M,a,{w:R-M});
  const D=q.items.some(i=>pct(i.d)),cut=r=>D?r:r.filter((_,n)=>n!==4);
  const wid=cut([0,D?36:39,D?17:20,D?27:29,16,D?30:32]);
  doc.autoTable({startY:a+5,margin:{left:M,right:M,top:M,bottom:20},theme:'plain',rowPageBreak:'avoid',
    head:[cut(['DESCRIPCIÓN','MEDIDAS','CANT.','PRECIO UNIT.','DESC.','IMPORTE'])],
    body:q.items.map((i,n)=>cut([clean(i.desc),clean(i.medida),num(i.cantidad).toLocaleString('en-US'),unit(i.precio),pct(i.d)?pct(i.d)+'%':'-',money(c.imp[n])])),
    styles:{font:'helvetica',fontSize:9.5,cellPadding:{top:2.6,bottom:2.6,left:3,right:3},textColor:INK,lineColor:'#dcdfe6',lineWidth:{bottom:.2},overflow:'linebreak'},
    headStyles:{fillColor:co.color,textColor:onColor(co.color),fontStyle:'bold',fontSize:8},
    columnStyles:Object.fromEntries(wid.map((w,n)=>[n,n?{cellWidth:w,halign:n>1?'right':'left'}:{}])),
    didParseCell:d=>{if(d.section==='head'&&d.column.index>1)d.cell.styles.halign='right'}});
  const rows=totRows(q,c);y=room(doc.lastAutoTable.finalY+8,rows.length*6+6);
  for(const[l,v,k]of rows){
    if(k){doc.setFillColor(co.color).rect(R-82,y-3.5,82,9.5,'F');const o={b:1,s:12,c:onColor(co.color)};T(l,R-79,y+2.8,o);T(v,R-3,y+2.8,{...o,a:'right'});y+=11.5}
    else{T(l,R-79,y);T(v,R-3,y,{a:'right'});y+=6}}
  for(const[h,t]of[['DATOS PARA PAGO',co.banco],['NOTAS',q.notas]])if(String(t||'').trim()){
    doc.setFont('helvetica','normal').setFontSize(9);const L=doc.splitTextToSize(clean(t),R-M);
    y=room(y+5,10);T(h,M,y,{b:1,s:8,c:TX});y+=5;for(const l of L){y=room(y,4);y=T(l,M,y,{s:9,c:MUT})}}
  y=room(y+18,8);doc.setDrawColor(MUT).setLineWidth(.2).line(M,y,M+75,y);T('Nombre y firma de aceptación',M,y+4.5,{s:8.5,c:MUT});
  const n=doc.getNumberOfPages();for(let i=1;i<=n;i++){doc.setPage(i);T(`${q.folio}  ·  Página ${i} de ${n}`,R,H-9,{s:8,c:MUT,a:'right'})}
  doc.setProperties({title:'Cotización '+q.folio});return doc;
}
const fname=()=>`${q.folio}-${q.cliente}`.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^\w-]+/g,'-').replace(/-+$/,'').slice(0,70)+'.pdf';

function ready(){
  $$('.bad').forEach(e=>e.classList.remove('bad'));const bad=[];
  // las líneas totalmente vacías se ignoran
  const keep=q.items.filter(i=>i.desc||i.medida||i.cantidad||i.precio);if(keep.length&&keep.length<q.items.length){q.items=keep;renderItems();refresh()}
  for(const f of['cliente','folio','fecha'])if(!String(q[f]).trim())bad.push($(`[data-f=${f}]`));
  $$('.it').forEach((d,i)=>{const it=q.items[i];if(!it.desc.trim())bad.push(d.querySelector('[data-k=desc]'));
    for(const k of['cantidad','precio'])if(!num(it[k]))bad.push(d.querySelector(`[data-k=${k}]`))});
  if(bad.length){bad.forEach(e=>e.classList.add('bad'));say('Faltan datos: revisa los campos marcados en rojo.',1);bad[0].scrollIntoView({block:'center'});bad[0].focus({preventScroll:true});return false}
  const hist=store.get('hist',[]);
  if(hist.some(h=>h.folio===q.folio&&h.id!==q.id)){const e=$('[data-f=folio]');e.classList.add('bad');e.scrollIntoView({block:'center'});say('Ese folio ya lo usa otra cotización.',1);return false}
  const isNew=!hist.some(h=>h.id===q.id);
  const ok=store.set('hist',[{...structuredClone(q),total:calc(q).total},...hist.filter(h=>h.id!==q.id)]);
  if(isNew){const m=q.folio.match(/(\d+)$/);if(m&&q.folio.startsWith('COT-'))store.set('seq',Math.max(store.get('seq',0),+m[1]))}
  say(ok?'Guardada en el historial.':'No se pudo guardar en este navegador; el PDF sí se generó.',!ok);return true;
}
function download(){const b=makePDF(q).output('blob'),a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=fname();document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),6e4)}

/* ---------- eventos ---------- */
$('#vForm').addEventListener('input',e=>{const t=e.target;t.classList.remove('bad');
  if(t.dataset.f)q[t.dataset.f]=t.value;else if(t.dataset.k){const row=t.closest('.it'),it=q.items[row.dataset.i],k=t.dataset.k;it[k]=t.value;
    if(k==='d')it.dm=true;else if(k==='cantidad'||k==='desc'){setD(it);row.querySelector('[data-k=d]').value=it.d}}else return;say('');refresh()});
$('#items').addEventListener('change',e=>{if(e.target.dataset.k==='medida'){const i=e.target.closest('.it').dataset.i;e.target.value=q.items[i].medida=normDim(e.target.value);refresh()}
  // borrar el campo regresa al descuento automático
  if(e.target.dataset.k==='d'&&!e.target.value.trim()){const it=q.items[e.target.closest('.it').dataset.i];it.dm=false;e.target.value=setD(it).d;refresh()}});
$('#items').addEventListener('click',e=>{if(!e.target.closest('[data-del]'))return;q.items.splice(e.target.closest('.it').dataset.i,1);if(!q.items.length)q.items=[blank()];renderItems();refresh()});
$('#bAdd').onclick=()=>{q.items.push(blank());renderItems();refresh();$('.it:last-child input').focus()};
$('#bQuick').onclick=()=>{
  const add=$('#quick').value.split('\n').filter(l=>l.trim()).map(l=>setD({...parseLine(l),dm:false}));if(!add.length)return;
  q.items=q.items.filter(i=>i.desc||i.medida||i.cantidad||i.precio);const at=q.items.length;q.items.push(...add);renderItems();refresh();$('#quick').value='';
  let miss=0;add.forEach((x,j)=>['medida','cantidad','precio'].forEach(k=>{if(!x[k]&&(k!=='medida'||/caja/i.test(x.desc))){miss++;$(`.it[data-i="${at+j}"] [data-k=${k}]`).classList.add('bad')}}));
  $('#qMsg').textContent=`${add.length} ${add.length===1?'producto agregado':'productos agregados'}. `+(miss?'No encontré algunos datos: están marcados en rojo.':'Revisa que cantidad y precio estén correctos.')};
$('#bNew').onclick=()=>{const dirty=q.cliente||q.items.some(i=>i.desc||i.cantidad||i.precio),saved=store.get('hist',[]).find(h=>h.id===q.id);
  let same=false;if(saved){const{total,...s}=saved;same=JSON.stringify(s)===JSON.stringify(q)}
  if(dirty&&!same&&!confirm('Hay cambios sin guardar en esta cotización. ¿Empezar una nueva y descartarlos?'))return;q=fresh();say('');render();show('vForm')};
$('#bView').onclick=()=>{if(ready()){const u=URL.createObjectURL(makePDF(q).output('blob'));if(!window.open(u,'_blank'))download()}};
$('#bDown').onclick=()=>{if(ready())download()};
$('#bShare').onclick=async()=>{if(!ready())return;const f=new File([makePDF(q).output('blob')],fname(),{type:'application/pdf'});
  if(navigator.canShare?.({files:[f]})){try{await navigator.share({files:[f],title:'Cotización '+q.folio})}catch(e){if(e.name!=='AbortError')download()}}
  else{download();say('Este navegador no permite compartir archivos: se descargó el PDF.')}};
function drawHist(){const h=store.get('hist',[]);$('#hist').replaceChildren(...(h.length?h.map(x=>{const d=document.createElement('div');d.className='h';d.dataset.id=x.id;
  const s=document.createElement('span'),m=document.createElement('small');s.textContent=`${x.folio} · ${x.cliente}`;m.textContent=`${dmy(x.fecha)} · ${money(x.total)}`;s.append(m);d.append(s);
  for(const[k,t]of[['open','Abrir'],['dup','Duplicar'],['rm','Borrar']]){const b=document.createElement('button');b.dataset.a=k;b.textContent=t;d.append(b)}return d}):['Todavía no hay cotizaciones guardadas.']))}
$('#bHist').onclick=()=>{drawHist();show('vHist')};
$('#hist').onclick=e=>{const a=e.target.dataset.a;if(!a)return;const id=e.target.closest('.h').dataset.id,h=store.get('hist',[]),x=h.find(y=>y.id===id);
  if(a==='rm'){if(confirm(`¿Borrar ${x.folio}? No se puede recuperar.`)){store.set('hist',h.filter(y=>y.id!==id));drawHist()}return}
  const{total,...s}=x;mig(s);if(a==='dup'){const f=fresh();q={...s,id:f.id,folio:f.folio,fecha:f.fecha}}else q=s;say('');render();show('vForm')};
let logo='';const drawLogo=()=>{$('#logoPrev').hidden=$('#bNoLogo').hidden=!logo;if(logo)$('#logoPrev').src=logo};
$('#bCfg').onclick=()=>{const c=cfg();$$('[data-c]').forEach(e=>e.value=c[e.dataset.c]);logo=c.logo;$('#logoIn').value='';drawLogo();show('vCfg')};
$('#logoIn').onchange=e=>{const f=e.target.files[0];if(!f)return;const im=new Image();im.onload=()=>{const k=Math.min(1,700/im.width,400/im.height),v=document.createElement('canvas');v.width=Math.max(1,im.width*k);v.height=Math.max(1,im.height*k);v.getContext('2d').drawImage(im,0,0,v.width,v.height);logo=v.toDataURL('image/png');URL.revokeObjectURL(im.src);drawLogo()};
  im.onerror=()=>alert('No pude leer esa imagen. Usa PNG o JPG.');im.src=URL.createObjectURL(f)};
$('#bNoLogo').onclick=()=>{logo='';drawLogo()};
$('#bSaveCfg').onclick=()=>{const o={};for(const e of $$('[data-c]'))if(e.value!==String(DEF[e.dataset.c]))o[e.dataset.c]=e.value;if(logo!==DEF.logo)o.logo=logo;
  if(!store.set('cfg',o))return alert('No se pudieron guardar los ajustes en este navegador.');
  const old=q.folio;if(!store.get('hist',[]).some(h=>h.id===q.id)&&/^COT-/.test(old))q.folio=nextFolio();theme();render();say('Ajustes guardados.');show('vForm')};
$$('[data-back]').forEach(b=>b.onclick=()=>show('vForm'));
$('#tiers').textContent='Descuento automático por medida, solo en cajas: '+cfg().descuentos.map(([n,p])=>`${p}% desde ${n} pzas`).join(' · ')+'. Escribe otro porcentaje para cambiarlo; escribe 0 para quitarlo.';
theme();render();
