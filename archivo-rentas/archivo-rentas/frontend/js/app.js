(function(){
  'use strict';
  var TRIB={predial:{n:'Impuesto predial',c:'t-predial'},arbitrios:{n:'Arbitrios',c:'t-arbitrios'},alcabala:{n:'Alcabala',c:'t-alcabala'},vehicular:{n:'Vehicular',c:'t-vehicular'},licencias:{n:'Licencia de funcionamiento',c:'t-licencias'}};
  var TIPOS={prestamo:'Préstamo',devolucion:'Devolución',falta_documento:'Falta documento',foliacion:'Foliación',ubicacion:'Ubicación',otro:'Otro'};
  var PRIO={normal:'Normal',alta:'Alta',urgente:'Urgente'};
  var ESTT={abierto:'Abierto',en_proceso:'En proceso',cerrado:'Cerrado'};
  var ROLES={archivo:'Archivo',atencion:'Atención',jefatura:'Jefatura'};
  var VIEWS=['panel','expedientes','tickets','nuevo-ticket','historial','usuarios'];
  var DIAS_PREST=7, DIAS_TIX=3;

  var S={exp:[],tix:[],hist:[],usr:[]};
  var L={exp:false,tix:false,hist:false,usr:false};
    var canWrite=true, isAdmin=false;
  var actorId=lsGet('rentas-actor')||'';
  var tixFilter='pend', histExp='', editId='', presId='', confirmDel=false;

  function $(id){return document.getElementById(id);}
  function esc(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');}
  function norm(s){return String(s==null?'':s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'');}
  function now(){return new Date().toISOString();}
  function days(iso){if(!iso)return 0;var d=Math.floor((Date.now()-new Date(iso).getTime())/86400000);return d<0?0:d;}
  function fmt(iso){if(!iso)return '';try{return new Date(iso).toLocaleString('es-PE',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'});}catch(e){return iso;}}
  function fmtDay(iso){if(!iso)return '';try{return new Date(iso).toLocaleDateString('es-PE',{day:'2-digit',month:'short',year:'numeric'});}catch(e){return iso;}}
  function dias(n){return n===0?'hoy':(n===1?'1 día':n+' días');}
  function lsGet(k){try{return localStorage.getItem(k);}catch(e){return null;}}
  function lsSet(k,v){try{localStorage.setItem(k,v);}catch(e){}}
  function byCreado(a,b){return String(b.creado||'').localeCompare(String(a.creado||''));}

  var toastT=null;
  function toast(msg,kind){var t=$('toast');t.textContent=msg;t.className='toast'+(kind==='err'?' err':'');t.hidden=false;clearTimeout(toastT);toastT=setTimeout(function(){t.hidden=true;},kind==='err'?6000:3200);}
  function errMsg(e){
    if(e&&e.status)return e.message;
    return 'Sin conexión con el servidor. Intenta de nuevo en un momento.';
  }
  async function run(fn,ok){var r=true;try{await fn();if(ok)toast(ok);}catch(e){toast(errMsg(e),'err');r=false;}refresh().catch(function(){});return r;}

  /* ---------- usuario activo y permisos ---------- */
  function actives(){return S.usr.filter(function(u){return u.activo!==false;}).sort(function(a,b){return String(a.nombre).localeCompare(String(b.nombre));});}
  function actor(){
    if(!S.usr.length)return {id:'',nombre:'Sin identificar',rol:'jefatura'};
    var u=S.usr.find(function(x){return x.id===actorId&&x.activo!==false;});
    return u?{id:u.id,nombre:u.nombre,rol:u.rol}:null;
  }
  function actorName(){var a=actor();return a?a.nombre:'Sin identificar';}
  function canW(){return canWrite!==false;}
  function canManage(){var a=actor();return canW()&&!!a&&(a.rol==='archivo'||a.rol==='jefatura');}

  /* ---------- permisos derivados ---------- */
  function computePerms(){
    var a=actor();
    isAdmin=!S.usr.length||(!!a&&a.rol==='jefatura');
    $('exports').parentNode.hidden=!isAdmin; /* los reportes son de Jefatura */
  }

  /* ---------- operaciones (el servidor valida permisos y escribe el historial) ---------- */
  function prestar(e,a,nota){return api.post('/expedientes/'+e.id+'/prestar',{prestadoA:a,nota:nota||''});}
  function devolver(e){return api.post('/expedientes/'+e.id+'/devolver');}
  function accionTicket(id,acc){return api.post('/tickets/'+id+'/accion',{accion:acc});}

  var lastSnap='';
  async function refresh(){
    var s=await api.get('/snapshot');
    var raw=JSON.stringify(s);
    if(raw===lastSnap&&L.exp)return;
    lastSnap=raw;
    S.exp=s.expedientes;S.tix=s.tickets;S.hist=s.historial;S.usr=s.usuarios;
    L.exp=L.tix=L.hist=L.usr=true;
    onData();
  }

  /* ---------- navegación ---------- */
  function route(){
    var h=(location.hash||'#panel').slice(1);
    if(VIEWS.indexOf(h)<0)h='panel';
    document.querySelectorAll('[data-view]').forEach(function(s){s.hidden=(s.id!=='v-'+h);});
    document.querySelectorAll('#nav a').forEach(function(a){if(a.getAttribute('data-v')===h)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
    window.scrollTo(0,0);
  }
  window.addEventListener('hashchange',route);

  /* ---------- render ---------- */
  var pend=false;
  function onData(){if(pend)return;pend=true;requestAnimationFrame(function(){pend=false;renderAll();});}
  function renderAll(){renderActor();computePerms();renderNav();renderBanner();renderPanel();renderExp();renderTix();renderHist();renderUsr();fillExpSelect();}

  function renderActor(){
    var sel=$('actor'),list=actives();
    if(list.length&&!list.some(function(u){return u.id===actorId;})){
      var j=list.find(function(u){return u.rol==='jefatura';})||list[0];
      actorId=j.id;lsSet('rentas-actor',actorId);
    }
    var h='';
    if(!list.length)h='<option value="">Sin usuarios</option>';
    list.forEach(function(u){h+='<option value="'+esc(u.id)+'"'+(u.id===actorId?' selected':'')+'>'+esc(u.nombre)+' · '+esc(ROLES[u.rol]||u.rol)+'</option>';});
    if(sel.getAttribute('data-h')!==h){sel.innerHTML=h;sel.setAttribute('data-h',h);}
  }
  function renderNav(){
    var n=S.tix.filter(function(t){return t.estado!=='cerrado';}).length;
    var b=$('bTix');b.textContent=n;b.hidden=n===0;
  }
  function hasExamples(){return [S.exp,S.tix,S.usr,S.hist].some(function(a){return a.some(function(d){return d.ejemplo;});});}
  function renderBanner(){
    var el=$('banner'),h='';
    if(canWrite===false)h='<span>Tienes acceso de solo lectura. Puedes consultar, pero no registrar cambios.</span>';
    else if(hasExamples()&&L.exp){
      h='<span>Hay datos de ejemplo cargados. Bórralos cuando empieces a registrar los expedientes reales.</span>'+(isAdmin?'<button type="button" class="'+(confirmDel?'danger':'ghost')+'" id="btnDelEj">'+(confirmDel?'Confirmar: borrar ejemplos':'Borrar datos de ejemplo')+'</button>':'');
    }
    el.hidden=!h;
    if(el.getAttribute('data-h')!==h){el.innerHTML=h;el.setAttribute('data-h',h);}
  }

  function bar(label,segs,max,val){
    var s='';segs.forEach(function(g){s+='<i class="seg '+g.c+'" style="width:'+(max?g.v/max*100:0)+'%"></i>';});
    return '<div class="brow"><span>'+esc(label)+'</span><div class="btrack" aria-hidden="true">'+s+'</div><span class="bval">'+val+'</span></div>';
  }
  function renderPanel(){
    var E=S.exp,tot=E.length,pr=E.filter(function(e){return e.estado==='prestado';});
    var late=pr.filter(function(e){return days(e.prestadoDesde)>DIAS_PREST;});
    var open=S.tix.filter(function(t){return t.estado!=='cerrado';});
    $('kpis').innerHTML=
      '<div class="kpi"><b>'+tot+'</b><span>Expedientes registrados</span></div>'+
      '<div class="kpi"><b>'+(tot-pr.length)+'</b><span>En archivo</span></div>'+
      '<div class="kpi"><b>'+pr.length+'</b><span>Prestados</span></div>'+
      '<div class="kpi'+(late.length?' alert':'')+'"><b>'+late.length+'</b><span>Prestados con atraso</span></div>'+
      '<div class="kpi"><b>'+open.length+'</b><span>Tickets pendientes</span></div>';
    var rows=Object.keys(TRIB).map(function(k){var a=E.filter(function(e){return e.tributo===k;});var p=a.filter(function(e){return e.estado==='prestado';}).length;return {k:k,t:a.length,p:p};});
    var mx=Math.max.apply(null,[1].concat(rows.map(function(r){return r.t;})));
    $('barsTrib').innerHTML=rows.map(function(r){return bar(TRIB[r.k].n,[{c:TRIB[r.k].c,v:r.t-r.p},{c:'pr',v:r.p}],mx,r.t);}).join('');
    var tr=Object.keys(TIPOS).map(function(k){return {k:k,n:open.filter(function(t){return t.tipo===k;}).length};});
    var m2=Math.max.apply(null,[1].concat(tr.map(function(r){return r.n;})));
    $('barsTipo').innerHTML=tr.map(function(r){return bar(TIPOS[r.k],[{c:'nv',v:r.n}],m2,r.n);}).join('');
    var att='';
    late.sort(function(a,b){return String(a.prestadoDesde).localeCompare(String(b.prestadoDesde));}).slice(0,5).forEach(function(e){
      att+='<div class="row"><span><span class="pill bad">Atraso</span> <b class="mono">'+esc(e.nroExp)+'</b> · '+esc(e.contribuyente)+' · prestado a '+esc(e.prestadoA||'sin dato')+' hace '+dias(days(e.prestadoDesde))+'</span><button type="button" class="ghost" data-go="exp" data-id="'+esc(e.id)+'">Ver</button></div>';});
    if(late.length>5)att+='<p class="note">Y '+(late.length-5)+' más con atraso.</p>';
    var oldT=S.tix.filter(function(t){return t.estado==='abierto'&&days(t.creado)>DIAS_TIX;});
    oldT.slice(0,5).forEach(function(t){
      att+='<div class="row"><span><span class="pill warn">Sin atender</span> <b class="mono">'+esc(t.codigo)+'</b> · '+esc(TIPOS[t.tipo]||t.tipo)+' · '+esc(t.expRef)+' · hace '+dias(days(t.creado))+'</span><button type="button" class="ghost" data-go="tix">Ver</button></div>';});
    if(oldT.length>5)att+='<p class="note">Y '+(oldT.length-5)+' tickets más sin atender.</p>';
    var inc=E.filter(function(e){return !e.ubicacion||!(e.folios>0);});
    inc.slice(0,5).forEach(function(e){
      att+='<div class="row"><span><span class="pill info">Incompleto</span> <b class="mono">'+esc(e.nroExp)+'</b> · '+esc(e.contribuyente)+' · '+(!e.ubicacion?'sin ubicación':'sin folios')+'</span>'+(canManage()?'<button type="button" class="ghost" data-act="editar" data-id="'+esc(e.id)+'">Completar</button>':'')+'</div>';});
    if(inc.length>5)att+='<p class="note">Y '+(inc.length-5)+' más con datos incompletos.</p>';
    if(!att)att=L.exp?'<p class="note">Nada pendiente. El archivo está al día.</p>':'<p class="note">Cargando…</p>';
    $('att').innerHTML=att;
  }

  function expPill(e){
    if(e.estado==='prestado'){var d=days(e.prestadoDesde);return '<span class="pill '+(d>DIAS_PREST?'bad':'warn')+'">Prestado</span>';}
    return '<span class="pill ok">En archivo</span>';
  }
  function renderExp(){
    var q=norm($('qExp').value),ft=$('fTrib').value,fe=$('fEst').value;
    var rows=S.exp.filter(function(e){
      if(ft&&e.tributo!==ft)return false;if(fe&&e.estado!==fe)return false;
      if(!q)return true;
      return norm([e.contribuyente,e.codigo,e.nroExp,e.ubicacion,e.periodo].join(' ')).indexOf(q)>=0;
    }).sort(byCreado);
    $('expCount').textContent=L.exp?(rows.length+' de '+S.exp.length+' expedientes'):'';
    var m=canManage();
    $('btnNuevoExp').hidden=!m;
    $('expHint').textContent=(!m&&L.exp)?'Tu usuario puede consultar y crear tickets. Entregar, recibir y editar expedientes es tarea de Archivo o Jefatura.':'';
    if(!L.exp){$('listExp').innerHTML='<div class="empty">Cargando expedientes…</div>';return;}
    if(!S.exp.length){$('listExp').innerHTML='<div class="empty">Todavía no hay expedientes. '+(m?'Registra el primero con «Nuevo expediente».':'')+'</div>';return;}
    if(!rows.length){$('listExp').innerHTML='<div class="empty">Ningún expediente coincide con la búsqueda.</div>';return;}
    $('listExp').innerHTML=rows.slice(0,200).map(function(e){
      var t=TRIB[e.tributo]||{n:e.tributo,c:''};
      var late=e.estado==='prestado'&&days(e.prestadoDesde)>DIAS_PREST;
      var acts='';
      if(m){
        acts+=(e.estado==='prestado'?'<button type="button" data-act="devolver" data-id="'+esc(e.id)+'">Recibir</button>':'<button type="button" data-act="prestar" data-id="'+esc(e.id)+'">Prestar</button>');
        acts+='<button type="button" class="ghost" data-act="editar" data-id="'+esc(e.id)+'">Editar</button>';
      }
      acts+='<button type="button" class="ghost" data-act="hist" data-id="'+esc(e.id)+'">Historial</button>';
      return '<article class="item'+(late?' late':'')+'"><div><div class="line1"><span class="nro">'+esc(e.nroExp)+'</span><span class="tag '+esc(t.c)+'">'+esc(t.n)+'</span>'+expPill(e)+(e.ejemplo?'<span class="pill">Ejemplo</span>':'')+'</div>'+
        '<h3>'+esc(e.contribuyente)+'</h3><p class="meta">Cód. '+esc(e.codigo||'-')+' · Periodo '+esc(e.periodo||'-')+' · '+esc(e.folios||0)+' folios · Ubicación '+esc(e.ubicacion||'sin asignar')+'</p>'+
        (e.estado==='prestado'?'<p class="meta'+(late?' late':'')+'">Prestado a '+esc(e.prestadoA||'sin dato')+' desde '+esc(fmtDay(e.prestadoDesde))+' ('+dias(days(e.prestadoDesde))+')</p>':'')+
        '</div><div class="acts">'+acts+'</div></article>';
    }).join('');
  }

  function tixPill(t){var c=t.estado==='cerrado'?'ok':(t.estado==='en_proceso'?'info':'warn');return '<span class="pill '+c+'">'+esc(ESTT[t.estado]||t.estado)+'</span>';}
  function renderTix(){
    document.querySelectorAll('#chipsTix .chip').forEach(function(c){c.setAttribute('aria-pressed',c.getAttribute('data-st')===tixFilter?'true':'false');});
    var q=norm($('qTix').value);
    var rows=S.tix.filter(function(t){
      if(tixFilter==='pend'&&t.estado==='cerrado')return false;
      if(tixFilter&&tixFilter!=='pend'&&t.estado!==tixFilter)return false;
      if(!q)return true;
      return norm([t.codigo,t.expRef,t.solicitante,t.detalle,TIPOS[t.tipo]].join(' ')).indexOf(q)>=0;
    }).sort(byCreado);
    if(!L.tix){$('listTix').innerHTML='<div class="empty">Cargando tickets…</div>';return;}
    if(!rows.length){$('listTix').innerHTML='<div class="empty">'+(S.tix.length?'No hay tickets con ese filtro.':'Todavía no hay tickets. Crea el primero desde «Crear ticket».')+'</div>';return;}
    var m=canManage(),w=canW();
    $('listTix').innerHTML=rows.slice(0,200).map(function(t){
      var e=S.exp.find(function(x){return x.id===t.expId;});
      var acts='';
      if(w&&t.estado!=='cerrado'){
        if(t.tipo==='prestamo'){
          if(m)acts+=(t.estado==='abierto'?'<button type="button" data-tx="entregar" data-id="'+esc(t.id)+'">Entregar expediente</button>':'<button type="button" data-tx="devolver" data-id="'+esc(t.id)+'">Recibir devolución</button>');
        }else if(t.tipo==='devolucion'){
          if(m)acts+='<button type="button" data-tx="devolver" data-id="'+esc(t.id)+'">Recibir devolución</button>';
        }else if(m){
          acts+=(t.estado==='abierto'?'<button type="button" data-tx="tomar" data-id="'+esc(t.id)+'">Tomar</button>':'<button type="button" data-tx="cerrar" data-id="'+esc(t.id)+'">Cerrar</button>');
        }
        if(m&&((t.tipo==='prestamo'||t.tipo==='devolucion')))acts+='<button type="button" class="ghost" data-tx="cerrar" data-id="'+esc(t.id)+'">Cerrar</button>';
      }
      var stale=t.estado==='abierto'&&days(t.creado)>DIAS_TIX;
      return '<article class="item'+(stale?' late':'')+'"><div><div class="line1"><span class="nro">'+esc(t.codigo)+'</span><span class="pill info">'+esc(TIPOS[t.tipo]||t.tipo)+'</span>'+tixPill(t)+(t.prioridad&&t.prioridad!=='normal'?'<span class="pill '+(t.prioridad==='urgente'?'bad':'warn')+'">'+esc(PRIO[t.prioridad])+'</span>':'')+(t.ejemplo?'<span class="pill">Ejemplo</span>':'')+'</div>'+
        '<h3>'+esc(t.expRef)+(e?' · '+esc(e.contribuyente):'')+'</h3>'+
        (t.detalle?'<p>'+esc(t.detalle)+'</p>':'')+
        '<p class="meta">Solicita '+esc(t.solicitante||'sin dato')+' · creado '+esc(fmt(t.creado))+(t.atendidoPor?' · atiende '+esc(t.atendidoPor):'')+'</p></div><div class="acts">'+acts+'</div></article>';
    }).join('');
  }

  function renderHist(){
    var q=norm($('qHist').value),fa=$('fHist').value;
    var acc={};S.hist.forEach(function(h){acc[h.accion]=1;});
    var opts='<option value="">Todas</option>'+Object.keys(acc).sort().map(function(a){return '<option value="'+esc(a)+'"'+(a===fa?' selected':'')+'>'+esc(a)+'</option>';}).join('');
    if($('fHist').getAttribute('data-h')!==opts){$('fHist').innerHTML=opts;$('fHist').setAttribute('data-h',opts);}
    var chip=$('histChip');
    if(histExp){var e=S.exp.find(function(x){return x.id===histExp;});chip.hidden=false;chip.innerHTML='<span class="pill info">Expediente '+esc(e?e.nroExp:histExp)+'</span><button type="button" class="ghost" id="clearHist">Quitar filtro</button>';}else{chip.hidden=true;chip.innerHTML='';}
    var rows=S.hist.filter(function(h){
      if(histExp&&h.expId!==histExp)return false;if(fa&&h.accion!==fa)return false;
      if(!q)return true;return norm([h.expRef,h.usuario,h.detalle,h.accion].join(' ')).indexOf(q)>=0;
    }).sort(function(a,b){return String(b.fecha).localeCompare(String(a.fecha));});
    if(!L.hist){$('listHist').innerHTML='<p class="muted">Cargando historial…</p>';return;}
    if(!rows.length){$('listHist').innerHTML='<p class="muted">No hay movimientos para mostrar.</p>';return;}
    $('listHist').innerHTML=rows.slice(0,200).map(function(h){
      return '<div class="ev"><time datetime="'+esc(h.fecha)+'">'+esc(fmt(h.fecha))+'</time><div><p><span class="pill info">'+esc(h.accion)+'</span> '+(h.expRef?'<b class="mono">'+esc(h.expRef)+'</b> · ':'')+esc(h.detalle)+'</p><p class="note">Por '+esc(h.usuario||'sin dato')+(h.ejemplo?' · ejemplo':'')+'</p></div></div>';
    }).join('');
  }

  function renderUsr(){
    $('formUsr').hidden=!isAdmin;
    if(!L.usr){$('listUsr').innerHTML='<div class="empty">Cargando usuarios…</div>';return;}
    if(!S.usr.length){$('listUsr').innerHTML='<div class="empty">Todavía no hay usuarios. Mientras no agregues ninguno, los movimientos se registran como «Sin identificar».'+(isAdmin?' Agrega el primero con el formulario.':'')+'</div>';return;}
    $('listUsr').innerHTML=S.usr.slice().sort(function(a,b){return String(a.nombre).localeCompare(String(b.nombre));}).map(function(u){
      return '<article class="item"><div><div class="line1"><span class="pill info">'+esc(ROLES[u.rol]||u.rol)+'</span>'+(u.activo===false?'<span class="pill">Inactivo</span>':'<span class="pill ok">Activo</span>')+(u.ejemplo?'<span class="pill">Ejemplo</span>':'')+'</div><h3>'+esc(u.nombre)+'</h3></div><div class="acts">'+(isAdmin?'<button type="button" class="ghost" data-ut="'+esc(u.id)+'">'+(u.activo===false?'Activar':'Desactivar')+'</button>':'')+'</div></article>';
    }).join('');
  }

  function fillExpSelect(){
    var sel=$('ntExp'),q=norm($('ntBuscar').value),cur=sel.value;
    var rows=S.exp.filter(function(e){return !q||norm([e.contribuyente,e.codigo,e.nroExp].join(' ')).indexOf(q)>=0;}).sort(function(a,b){return String(a.nroExp).localeCompare(String(b.nroExp));}).slice(0,200);
    var h=rows.length?'':'<option value="">Sin resultados</option>';
    rows.forEach(function(e){h+='<option value="'+esc(e.id)+'">'+esc(e.nroExp)+' · '+esc(e.contribuyente)+'</option>';});
    if(sel.getAttribute('data-h')!==h){sel.innerHTML=h;sel.setAttribute('data-h',h);if(cur&&rows.some(function(e){return e.id===cur;}))sel.value=cur;}
  }

  /* ---------- exportar CSV (lo genera el servidor) ---------- */
  async function exportar(k){
    try{
      var blob=await api.blob('/export/'+k);
      var url=URL.createObjectURL(blob),a=document.createElement('a');
      a.href=url;a.download=k+'.csv';document.body.appendChild(a);a.click();a.remove();
      setTimeout(function(){URL.revokeObjectURL(url);},1000);
      toast('Archivo listo.');
    }catch(e){toast(errMsg(e),'err');}
  }

  /* ---------- modales ---------- */
  function openModal(id){$(id).hidden=false;var f=$(id).querySelector('input,select');if(f)f.focus();}
  function closeModal(id){$(id).hidden=true;}
  function nextNro(){var y=new Date().getFullYear();var n=S.exp.filter(function(e){return String(e.nroExp).indexOf('EXP-'+y+'-')===0;}).length+1;return 'EXP-'+y+'-'+String(n).padStart(4,'0');}
  function openExp(e){
    editId=e?e.id:'';
    $('mExpT').textContent=e?'Editar expediente':'Nuevo expediente';
    $('eNom').value=e?e.contribuyente:'';$('eCod').value=e?(e.codigo||''):'';
    $('eTrib').value=e?e.tributo:'predial';$('ePer').value=e?(e.periodo||''):String(new Date().getFullYear());
    $('eNro').value=e?e.nroExp:nextNro();$('eFol').value=e?(e.folios||0):0;$('eUbi').value=e?(e.ubicacion||''):'';
    $('eMsg').textContent='';openModal('mExp');
  }

  /* ---------- eventos ---------- */
  document.addEventListener('keydown',function(ev){if(ev.key==='Escape'){closeModal('mExp');closeModal('mPres');}});
  document.querySelectorAll('[data-close]').forEach(function(b){b.addEventListener('click',function(){closeModal(b.getAttribute('data-close'));});});
  $('actor').addEventListener('change',function(){actorId=$('actor').value;lsSet('rentas-actor',actorId);renderAll();});
  ['qExp','fTrib','fEst'].forEach(function(id){$(id).addEventListener('input',renderExp);$(id).addEventListener('change',renderExp);});
  $('qTix').addEventListener('input',renderTix);
  $('qHist').addEventListener('input',renderHist);$('fHist').addEventListener('change',renderHist);
  $('ntBuscar').addEventListener('input',fillExpSelect);
  $('chipsTix').addEventListener('click',function(ev){var b=ev.target.closest('.chip');if(!b)return;tixFilter=b.getAttribute('data-st');renderTix();});
  $('btnNuevoExp').addEventListener('click',function(){openExp(null);});
  $('exports').addEventListener('click',function(ev){var b=ev.target.closest('[data-exp]');if(b)exportar(b.getAttribute('data-exp'));});

  $('att').addEventListener('click',function(ev){
    var b=ev.target.closest('button');if(!b)return;
    if(b.getAttribute('data-go')==='tix'){location.hash='#tickets';return;}
    if(b.getAttribute('data-go')==='exp'){var e=S.exp.find(function(x){return x.id===b.getAttribute('data-id');});$('qExp').value=e?e.nroExp:'';$('fTrib').value='';$('fEst').value='';location.hash='#expedientes';renderExp();return;}
    if(b.getAttribute('data-act')==='editar'){var e2=S.exp.find(function(x){return x.id===b.getAttribute('data-id');});if(e2)openExp(e2);}
  });

  $('listExp').addEventListener('click',function(ev){
    var b=ev.target.closest('button[data-act]');if(!b)return;
    var e=S.exp.find(function(x){return x.id===b.getAttribute('data-id');});if(!e)return;
    var act=b.getAttribute('data-act');
    if(act==='editar'){openExp(e);}
    else if(act==='hist'){histExp=e.id;location.hash='#historial';renderHist();}
    else if(act==='prestar'){presId=e.id;$('mPresInfo').textContent=e.nroExp+' · '+e.contribuyente;$('pA').value='';$('pN').value='';$('pMsg').textContent='';openModal('mPres');}
    else if(act==='devolver'){b.disabled=true;run(function(){return devolver(e,null);},'Expediente recibido en archivo.').then(function(){b.disabled=false;});}
  });

  $('formPres').addEventListener('submit',function(ev){
    ev.preventDefault();
    var e=S.exp.find(function(x){return x.id===presId;});var a=$('pA').value.trim();
    if(!e){$('pMsg').textContent='El expediente ya no existe.';return;}
    if(e.estado==='prestado'){$('pMsg').textContent='Ese expediente ya está prestado a '+(e.prestadoA||'otra persona')+'.';return;}
    if(!a){$('pMsg').textContent='Escribe a quién se presta.';return;}
    run(function(){return prestar(e,a,$('pN').value.trim(),null);},'Préstamo registrado.').then(function(ok){if(ok)closeModal('mPres');});
  });

  $('formExp').addEventListener('submit',function(ev){
    ev.preventDefault();
    var nom=$('eNom').value.trim(),nro=$('eNro').value.trim(),fol=parseInt($('eFol').value,10);
    if(!nom){$('eMsg').textContent='Escribe el nombre del contribuyente.';return;}
    if(!nro){$('eMsg').textContent='Escribe el número de expediente.';return;}
    if(isNaN(fol)||fol<0){$('eMsg').textContent='Los folios deben ser un número entero.';return;}
    if(S.exp.some(function(x){return x.nroExp===nro&&x.id!==editId;})){$('eMsg').textContent='Ya existe un expediente con ese número.';return;}
    var d={contribuyente:nom,codigo:$('eCod').value.trim(),tributo:$('eTrib').value,periodo:$('ePer').value.trim(),nroExp:nro,folios:fol,ubicacion:$('eUbi').value.trim()};
    var wasEdit=!!editId;
    run(function(){return wasEdit?api.put('/expedientes/'+editId,d):api.post('/expedientes',d);},wasEdit?'Expediente actualizado.':'Expediente registrado.').then(function(ok){if(ok)closeModal('mExp');});
  });

  $('listTix').addEventListener('click',function(ev){
    var b=ev.target.closest('button[data-tx]');if(!b)return;b.disabled=true;
    run(function(){return accionTicket(b.getAttribute('data-id'),b.getAttribute('data-tx'));},'Ticket actualizado.').then(function(){b.disabled=false;});
  });

  $('formTix').addEventListener('submit',function(ev){
    ev.preventDefault();
    var id=$('ntExp').value,e=S.exp.find(function(x){return x.id===id;});
    if(!e){$('ntMsg').textContent='Elige un expediente de la lista.';return;}
    var sol=$('ntSol').value.trim();if(!sol){$('ntMsg').textContent='Escribe quién solicita.';return;}
    var t={tipo:$('ntTipo').value,expId:e.id,solicitante:sol,prioridad:$('ntPrio').value,detalle:$('ntDet').value.trim()};
    $('btnTix').disabled=true;$('ntMsg').textContent='';
    var codigo='';
    run(async function(){var r=await api.post('/tickets',t);codigo=r.codigo;}).then(function(ok){
      $('btnTix').disabled=false;
      if(ok){toast('Ticket '+codigo+' creado.');$('ntDet').value='';$('ntSol').value='';$('ntBuscar').value='';fillExpSelect();tixFilter='pend';location.hash='#tickets';}
    });
  });

  $('formUsr').addEventListener('submit',function(ev){
    ev.preventDefault();var n=$('uNombre').value.trim();
    if(!n){$('uMsg').textContent='Escribe el nombre.';return;}
    if(S.usr.some(function(u){return norm(u.nombre)===norm(n);})){$('uMsg').textContent='Ya existe un usuario con ese nombre.';return;}
    $('uMsg').textContent='';
    run(function(){return api.post('/usuarios',{nombre:n,rol:$('uRol').value});},'Usuario agregado.').then(function(ok){if(ok)$('uNombre').value='';});
  });
  $('listUsr').addEventListener('click',function(ev){
    var b=ev.target.closest('button[data-ut]');if(!b)return;
    var u=S.usr.find(function(x){return x.id===b.getAttribute('data-ut');});if(!u)return;
    run(function(){return api.patch('/usuarios/'+u.id,{activo:u.activo===false});},'Usuario actualizado.');
  });

  document.addEventListener('click',function(ev){
    var b=ev.target.closest('#btnDelEj');
    if(b){
      if(!confirmDel){confirmDel=true;renderBanner();setTimeout(function(){confirmDel=false;renderBanner();},6000);return;}
      confirmDel=false;b.disabled=true;
      run(function(){return api.del('/ejemplos');},'Datos de ejemplo borrados.');
      return;
    }
    if(ev.target.id==='clearHist'){histExp='';renderHist();}
  });

  /* ---------- arranque ---------- */
  function fillStatic(){
    $('fTrib').innerHTML='<option value="">Todos</option>'+Object.keys(TRIB).map(function(k){return '<option value="'+k+'">'+esc(TRIB[k].n)+'</option>';}).join('');
    $('eTrib').innerHTML=Object.keys(TRIB).map(function(k){return '<option value="'+k+'">'+esc(TRIB[k].n)+'</option>';}).join('');
    $('ntTipo').innerHTML=Object.keys(TIPOS).map(function(k){return '<option value="'+k+'">'+esc(TIPOS[k])+'</option>';}).join('');
    $('ntPrio').innerHTML=Object.keys(PRIO).map(function(k){return '<option value="'+k+'">'+esc(PRIO[k])+'</option>';}).join('');
    $('uRol').innerHTML=Object.keys(ROLES).map(function(k){return '<option value="'+k+'">'+esc(ROLES[k])+'</option>';}).join('');
  }
  function setSync(txt,bad){var s=$('sync');s.textContent=txt;s.className='sync'+(bad?' bad':'');}

  async function init(){
    fillStatic();route();renderAll();
    api.setActor(function(){return actorId;});
    try{await refresh();setSync('Sincronizado');}
    catch(e){setSync('Sin conexión con el servidor',true);$('noDb').hidden=false;}
    /* Los cambios de otros usuarios aparecen solos: se consulta el servidor cada 5 s */
    setInterval(function(){
      if(document.hidden)return;
      refresh().then(function(){setSync('Sincronizado');$('noDb').hidden=true;},function(){setSync('Sin conexión con el servidor',true);});
    },5000);
  }
  init();
})();
