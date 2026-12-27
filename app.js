const STORAGE_KEY = "ordemverso-library-v1";
const THEME_KEY = "ordemverso-theme";
function safeStorageGet(key){try{return localStorage.getItem(key)}catch(error){console.warn("Armazenamento local indisponível:",error);return null}}
function safeStorageSet(key,value){try{localStorage.setItem(key,value);return true}catch(error){console.warn("Não foi possível salvar os dados localmente:",error);return false}}
function safeStorageRemove(key){try{localStorage.removeItem(key)}catch(error){console.warn("Não foi possível limpar o armazenamento local:",error)}}
const SUPABASE_URL = "https://xqnxubivpoxtcstrwxcr.supabase.co";
const SUPABASE_KEY = "sb_publishable_FC6W9PpIgllYL2QAw47-_w_ReKxjxOI";
let supabase = null;
let supabaseLoadPromise = null;
async function ensureSupabase(){
  if(supabase) return supabase;
  if(!supabaseLoadPromise){
    supabaseLoadPromise = new Promise((resolve,reject)=>{
      if(window.supabase?.createClient){resolve();return}
      const script=document.createElement("script");
      script.src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2";
      script.async=true;
      script.onload=resolve;
      script.onerror=()=>reject(new Error("Não foi possível carregar o serviço de sincronização."));
      document.head.appendChild(script);
    }).then(()=>{
      if(!window.supabase?.createClient) throw new Error("Biblioteca de sincronização indisponível.");
      supabase=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY);
      return supabase;
    }).catch(error=>{supabaseLoadPromise=null;throw error});
  }
  return await supabaseLoadPromise;
}
let currentUser = null;
let cloudReady = false;
let cloudSaving = Promise.resolve();
const starterItems = [];
let items = loadItems();
let activeView = "library";
let quickStatus = "Todos";
let activeGuideId = window.ORDER_GUIDES?.[0]?.id || null;
let orderChecks = loadOrderChecks();
function loadOrderChecks(){try{const value=JSON.parse(safeStorageGet("ordemverso-order-checks")||"{}");return value&&typeof value==="object"&&!Array.isArray(value)?value:{}}catch{return {}}}
function saveOrderChecks(){
  safeStorageSet("ordemverso-order-checks",JSON.stringify(orderChecks));
  if(!currentUser||!cloudReady||!supabase)return;
  const userId=currentUser.id;
  const rows=Object.entries(orderChecks).map(([key,completed])=>{
    const separator=key.lastIndexOf("-");
    const guideId=key.slice(0,separator);
    const entryIndex=Number(key.slice(separator+1));
    return guideId&&Number.isInteger(entryIndex)&&entryIndex>=0?{user_id:userId,guide_id:guideId,entry_index:entryIndex,completed:!!completed}:null;
  }).filter(Boolean);
  if(!rows.length)return;
  cloudSaving=cloudSaving.then(async()=>{
    const {error}=await supabase.from("guide_progress").upsert(rows,{onConflict:"user_id,guide_id,entry_index"});
    if(error)throw error;
  }).catch(error=>console.error("Cloud guide progress:",error));
}
const $ = (id) => document.getElementById(id);
function loadItems(){try{const saved=safeStorageGet(STORAGE_KEY);const parsed=saved?JSON.parse(saved):[];if(!Array.isArray(parsed))return [];return parsed.filter(item=>item&&typeof item==="object"&&item.id!=null&&typeof item.title==="string"&&!String(item.id).startsWith("seed-"))}catch{return []}}
function save(){
  safeStorageSet(STORAGE_KEY,JSON.stringify(items));
  render();
  if(currentUser&&cloudReady&&supabase){
    const userId=currentUser.id;
    const snapshot=items.map(item=>({user_id:userId,client_id:String(item.id),title:item.title,type:item.type,universe:item.universe||"",author:item.author||"",status:item.status,progress:Math.max(0,Number(item.progress)||0),total:Math.max(0,Number(item.total)||0),description:item.description||"",link:item.link||"",favorite:!!item.favorite,cover_url:item.cover_url||"",created:Number(item.created)||Date.now()}));
    cloudSaving=cloudSaving.then(async()=>{
      if(!snapshot.length)return;
      const {error}=await supabase.from("library_items").upsert(snapshot,{onConflict:"user_id,client_id"});
      if(error)throw error;
    }).catch(error=>console.error("Cloud save:",error));
  }
}
function escapeHTML(value=""){return String(value).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function safeHttpUrl(value=""){try{const u=new URL(String(value),location.href); if(u.protocol==="https:"||u.protocol==="http:") return u.href;}catch{} return "";}
function slugify(value=""){return String(value).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,80)||"obra";}
function workId(item){return item?.id?String(item.id):slugify(item?.title||"obra");}
function progressPercent(item){if(item.total>0)return Math.min(100,Math.round(item.progress/item.total*100));return item.status==="Concluído"?100:0}
function renderStats(){
  $("stat-total").textContent=items.length;
  $("stat-done").textContent=items.filter(x=>x.status==="Concluído").length;
  $("stat-progress").textContent=items.filter(x=>x.status==="Em andamento").length;
  $("stat-planned").textContent=items.filter(x=>x.status==="Quero começar").length;
  $("count-hq").textContent=items.filter(x=>x.type==="HQ").length;
  $("count-manga").textContent=items.filter(x=>x.type==="Mangá").length;
  $("count-anime").textContent=items.filter(x=>x.type==="Anime").length;
  $("count-novel").textContent=items.filter(x=>x.type==="Novel"||x.type==="Novel chinesa").length;
  if($("count-chinese-novel"))$("count-chinese-novel").textContent=items.filter(x=>x.type==="Novel chinesa").length;
}
function getVisibleItems(){
  const query=$("search-input").value.trim().toLocaleLowerCase("pt-BR");
  const type=$("type-filter").value,status=$("status-filter").value,sort=$("sort-filter").value;
  let result=items.filter(item=>{
    const matches=[item.title,item.universe,item.author].join(" ").toLocaleLowerCase("pt-BR").includes(query);
    return matches&&(type==="Todos"||item.type===type)&&(status==="Todos"||item.status===status)&&(quickStatus==="Todos"||item.status===quickStatus)&&(activeView!=="favorites"||item.favorite);
  });
  if(activeView==="discover")result=result.filter(x=>x.status==="Quero começar");
  if(sort==="az")result.sort((a,b)=>a.title.localeCompare(b.title,"pt-BR"));
  else if(sort==="progress")result.sort((a,b)=>progressPercent(b)-progressPercent(a));
  else result.sort((a,b)=>b.created-a.created);
  return result;
}
let libraryCoverLookupRunning=false;
function ensureLibraryCovers(){
  if(libraryCoverLookupRunning)return;
  const pending=items.filter(item=>!item.cover_url&&!item._coverLookupDone).slice(0,30);
  if(!pending.length)return;
  libraryCoverLookupRunning=true;
  pending.forEach(item=>item._coverLookupDone=true);
  const lookup=pending.map(item=>({...item,cover:""}));
  let changed=false;
  ensureRealCovers(lookup,()=>{
    lookup.forEach(found=>{
      if(found.cover){
        const original=items.find(item=>item.id===found.id);
        if(original&&!original.cover_url){original.cover_url=found.cover;changed=true}
      }
    });
    if(changed){
      try{localStorage.setItem(STORAGE_KEY,JSON.stringify(items))}catch{}
      renderCards();
    }
  }).then(()=>{
    libraryCoverLookupRunning=false;
    if(changed)save();
    const stillMissing=items.some(item=>!item.cover_url&&!item._coverLookupDone);
    if(stillMissing)ensureLibraryCovers();
  }).catch(error=>{libraryCoverLookupRunning=false;console.warn("Busca de capas da biblioteca:",error)});
}
function renderCards(){
  ensureLibraryCovers();
  const list=getVisibleItems();$("title-grid").innerHTML=list.map(item=>{
    const percent=progressPercent(item),kind=item.type==="HQ"?"cover-hq":item.type==="Mangá"?"cover-manga":item.type==="Novel"?"cover-gold":"cover-anime";
    const statusClass=item.status==="Concluído"?"done":item.status==="Em andamento"?"progress":"";
    const progressText=item.total>0?item.progress+" / "+item.total:(item.status==="Concluído"?"Finalizado":item.progress+" registrados");
    return `<article class="title-card"><div class="cover ${kind}">${item.cover_url?`<img src="${escapeHTML(item.cover_url)}" alt="Capa de ${escapeHTML(item.title)}" loading="lazy" referrerpolicy="no-referrer">`:`<div class="cover-word">${escapeHTML(item.title)}</div>`}<span class="cover-tag">${escapeHTML(item.type.toUpperCase())}</span></div><div class="card-content"><div class="card-top"><h3 class="card-title">${escapeHTML(item.title)}</h3><button class="favorite-btn ${item.favorite?"active":""}" data-favorite="${item.id}" title="Favoritar">${item.favorite?"♥":"♡"}</button></div><div class="card-meta">${escapeHTML(item.universe||"Sem universo")} · ${escapeHTML(item.author||"Autor não informado")}</div><div class="status-line"><span class="status-pill ${statusClass}">${escapeHTML(item.status)}</span><span>${progressText}</span></div><div class="progress-track"><div class="progress-fill" style="width:${percent}%"></div></div><div class="card-actions"><button data-edit="${item.id}">Editar</button><button data-next="${item.id}">Atualizar progresso</button>${safeHttpUrl(item.link)?'<button data-link="'+escapeHTML(item.id)+'">Link oficial ↗</button>':""}</div></div></article>`;
  }).join("");
  $("empty-state").hidden=list.length!==0;
}
function render(){
  renderStats();
  const isOrders=activeView==="orders";
  const isCatalog=activeView==="discover";
  $("library-section").hidden=isOrders||isCatalog;
  $("catalog-section").hidden=!isCatalog;
  $("orders-section").hidden=!isOrders;
  document.querySelector(".welcome").hidden=isOrders||isCatalog;
  document.querySelector(".stats-grid").hidden=isOrders||isCatalog;
  if(isOrders){renderOrderGuides();renderOrderDetail();}
  else if(isCatalog){renderCatalogMessage();}
  else renderCards();
  const names={library:"Minha biblioteca",discover:"Explorar catálogo",orders:"Ordens de leitura",favorites:"Favoritos"};
  $("breadcrumb-current").textContent=names[activeView]||"Minha biblioteca";
  $("section-title").textContent=activeView==="discover"?"Para descobrir":activeView==="favorites"?"Meus favoritos":activeView==="orders"?"Ordens de leitura":"Minha biblioteca";
  $("section-subtitle").textContent=activeView==="discover"?"Títulos que estão esperando por você.":activeView==="favorites"?"Suas histórias favoritas reunidas.":"Tudo o que você acompanha, em um só lugar.";
}
function openDialog(item=null){
  $("title-form").reset();$("edit-id").value=item?.id||"";
  $("dialog-title").textContent=item?"Editar título":"Adicionar título";
  $("field-title").value=item?.title||"";$("field-type").value=item?.type||"HQ";$("field-status").value=item?.status||"Quero começar";
  $("field-universe").value=item?.universe||"";$("field-author").value=item?.author||"";
  $("field-progress").value=item?.progress??0;$("field-total").value=item?.total||"";
  $("field-link").value=item?.link||"";$("field-description").value=item?.description||"";
  $("title-dialog").showModal();
}
function updateStatus(id,status){const item=items.find(x=>x.id===id);if(!item)return;item.status=status;if(status==="Concluído"&&item.total>0)item.progress=item.total;save()}
$("open-add").addEventListener("click",()=>openDialog());$("empty-add").addEventListener("click",()=>openDialog());
$("close-dialog").addEventListener("click",()=>$("title-dialog").close());$("cancel-dialog").addEventListener("click",()=>$("title-dialog").close());
$("title-form").addEventListener("submit",e=>{
  e.preventDefault();const id=$("edit-id").value;
  const rawLink=$("field-link").value.trim();
  const safeLink=rawLink?safeHttpUrl(rawLink):"";
  if(rawLink && !safeLink){ alert("Use um link válido começando com http:// ou https://"); return; }
  const item={id:id||"item-"+Date.now(),title:$("field-title").value.trim(),type:$("field-type").value,status:$("field-status").value,universe:$("field-universe").value.trim(),author:$("field-author").value.trim(),progress:Math.max(0,Number($("field-progress").value)||0),total:Math.max(0,Number($("field-total").value)||0),link:safeLink,description:$("field-description").value.trim(),cover_url:"",favorite:false,created:Date.now()};
  if(item.total>0)item.progress=Math.min(item.progress,item.total);
  const existing=items.find(x=>x.id===id);if(existing){item.favorite=existing.favorite;item.cover_url=existing.cover_url||"";item.created=existing.created||item.created;}
  if(id){items=items.map(x=>x.id===id?item:x);}else{
    const norm=v=>String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
    const dup=items.find(x=>norm(x.title)===norm(item.title)&&x.type===item.type);
    if(dup){ alert("Esse título já está na sua biblioteca."); return; }
    items.unshift(item);
  }
  save();$("title-dialog").close();
});
$("title-grid").addEventListener("click",e=>{
  const fav=e.target.closest("[data-favorite]");if(fav){const item=items.find(x=>x.id===fav.dataset.favorite);item.favorite=!item.favorite;save();return}
  const edit=e.target.closest("[data-edit]");if(edit){openDialog(items.find(x=>x.id===edit.dataset.edit));return}
  const next=e.target.closest("[data-next]");if(next){const item=items.find(x=>x.id===next.dataset.next);if(item.total>0)item.progress=Math.min(item.total,item.progress+1);else item.progress++;if(item.total>0&&item.progress>=item.total)item.status="Concluído";else item.status="Em andamento";save();return}
  const remove=e.target.closest("[data-remove]");if(remove){const item=items.find(x=>x.id===remove.dataset.remove); if(!item) return; if(confirm('Remover "'+item.title+'" da sua biblioteca?')){items=items.filter(x=>x.id!==item.id); save();} return}
  const link=e.target.closest("[data-link]");if(link){const item=items.find(x=>x.id===link.dataset.link);const url=safeHttpUrl(item?.link); if(url)window.open(url,"_blank","noopener,noreferrer")}
});
$("search-input").addEventListener("input",renderCards);
["type-filter","status-filter","sort-filter"].forEach(id=>$(id).addEventListener("change",renderCards));
document.querySelectorAll(".chip").forEach(chip=>chip.addEventListener("click",()=>{quickStatus=chip.dataset.status;document.querySelectorAll(".chip").forEach(c=>c.classList.toggle("selected",c===chip));$("status-filter").value="Todos";renderCards()}));
function setView(view,{pushHash=true}={}){
  activeView=["library","discover","orders","favorites"].includes(view)?view:"library";
  quickStatus="Todos";
  document.querySelectorAll(".nav-item").forEach(x=>x.classList.toggle("active",x.dataset.view===activeView));
  document.querySelectorAll(".chip").forEach(c=>c.classList.toggle("selected",c.dataset.status==="Todos"));
  if($("status-filter")) $("status-filter").value="Todos";
  render();
  if(pushHash){
    const hash="#/"+activeView;
    if(location.hash!==hash) history.pushState({view:activeView},"",hash);
  }
}
window.addEventListener("popstate",(e)=>{
  if(catalogDetailOpen && !(location.hash||"").startsWith("#obra/")){
    catalogDetailOpen=false;
    renderCatalogResults(catalogItems);
    return;
  }
  if((location.hash||"").startsWith("#obra/")){
    // Sem estado para reconstruir a obra, volta para o catálogo.
    if(!catalogDetailOpen){ setView("discover",{pushHash:false}); }
    return;
  }
  const view=e.state?.view || (location.hash||"").replace("#/","");
  setView(view||"library",{pushHash:false});
});
document.querySelectorAll(".nav-item,[data-view]").forEach(btn=>btn.addEventListener("click",()=>{setView(btn.dataset.view)}));
document.querySelector(".brand")?.addEventListener("click",e=>{e.preventDefault();setView("library");window.scrollTo({top:0,behavior:"smooth"})});
document.querySelectorAll("[data-filter-type]").forEach(btn=>btn.addEventListener("click",()=>{$("type-filter").value=btn.dataset.filterType;setView("library");}));
$("clear-filters").addEventListener("click",()=>{$("search-input").value="";$("type-filter").value="Todos";$("status-filter").value="Todos";$("sort-filter").value="recent";quickStatus="Todos";document.querySelectorAll(".chip").forEach(c=>c.classList.toggle("selected",c.dataset.status==="Todos"));render()});
if(safeStorageGet(THEME_KEY)==="light")document.body.classList.add("light-mode");
$("theme-toggle").addEventListener("click",()=>{
  const isLight=document.body.classList.toggle("light-mode");
  safeStorageSet(THEME_KEY,isLight?"light":"dark");
});

function renderOrderGuides(){
 const raw=($("order-search").value||"").toLocaleLowerCase("pt-BR").trim();
 const query=raw.replace(/ordem\s+(?:de\s+leitura|para\s+ler|pra\s+ler)\s*/g,"").replace(/como\s+ler\s*/g,"").trim();
 const universe=$("order-universe").value||"Todos";
 const guides=(window.ORDER_GUIDES||[]).filter(g=>(universe==="Todos"||g.universe===universe)&&[g.title,g.universe,g.creator,g.description,g.keywords||[]].flat().join(" ").toLocaleLowerCase("pt-BR").includes(query));
 if(guides.length&&!guides.some(g=>g.id===activeGuideId))activeGuideId=guides[0].id;
 $("order-guide-list").innerHTML=guides.length?guides.map(g=>'<button class="guide-choice '+(g.id===activeGuideId?'active':'')+'" data-guide="'+g.id+'"><span class="guide-type">'+escapeHTML(g.universe)+' · '+escapeHTML(g.type)+'</span><strong>'+escapeHTML(g.title)+'</strong><small>'+escapeHTML(g.years)+' · '+g.entries.length+' etapas</small></button>').join(""):'<div class="order-empty">Nenhum guia encontrado. Experimente pesquisar pelo nome do herói, como “Batman”.</div>';
}
function renderOrderDetail(){
 const guide=(window.ORDER_GUIDES||[]).find(g=>g.id===activeGuideId);if(!guide){$("order-detail").innerHTML='<div class="order-empty">Selecione um guia para ver a ordem.</div>';return}
 const done=guide.entries.filter((entry,i)=>orderChecks[guide.id+"-"+i]).length;const pct=Math.round(done/guide.entries.length*100);let lastPhase="";let body="";
 guide.entries.forEach((entry,i)=>{if(entry.phase!==lastPhase){body+=`<h4 class="order-phase">${escapeHTML(entry.phase)}</h4>`;lastPhase=entry.phase}const key=guide.id+"-"+i;const checked=!!orderChecks[key];const optional=/opcional|complementar|paralelo/i.test(entry.kind);body+=`<article class="order-entry ${checked?"completed":""}"><input class="order-check" type="checkbox" data-order-check="${key}" ${checked?"checked":""} aria-label="Marcar ${escapeHTML(entry.title)} como concluído"><div><div class="entry-title">${escapeHTML(entry.title)}</div><div class="entry-detail">${escapeHTML(entry.detail)}</div><div class="entry-meta"><span>${escapeHTML(entry.year)}</span><span>${escapeHTML(entry.author)}</span></div><a class="entry-link" href="${escapeHTML(entry.link)}" target="_blank" rel="noopener noreferrer">Detalhes e referência ↗</a></div><span class="entry-kind ${optional?"optional":""}">${escapeHTML(entry.kind)}</span></article>`});
 $("order-detail").innerHTML=`<div class="order-detail-head"><div class="eyebrow">${escapeHTML(guide.universe)} · GUIA DE ${escapeHTML(guide.type)}</div><h3>${escapeHTML(guide.title)}</h3><p>${escapeHTML(guide.description)}</p><div class="guide-meta"><span>${escapeHTML(guide.years)}</span><span>${escapeHTML(guide.creator)}</span><span>${escapeHTML(guide.level)}</span></div></div><div class="guide-progress"><div class="guide-progress-top"><span>Seu progresso neste guia</span><strong>${done}/${guide.entries.length} etapas · ${pct}%</strong></div><div class="guide-progress-track"><div class="guide-progress-fill" style="width:${pct}%"></div></div></div><div class="order-entries">${body}</div><div class="order-sources"><strong>FONTES E LEITURAS DE REFERÊNCIA</strong>${guide.sources.map(s=>`<a href="${escapeHTML(s.url)}" target="_blank" rel="noopener noreferrer">${escapeHTML(s.label)} ↗</a>`).join("")}</div>`;
}
$("order-guide-list").addEventListener("click",e=>{const btn=e.target.closest("[data-guide]");if(!btn)return;activeGuideId=btn.dataset.guide;renderOrderGuides();renderOrderDetail()});
$("order-detail").addEventListener("change",e=>{const check=e.target.closest("[data-order-check]");if(!check)return;orderChecks[check.dataset.orderCheck]=check.checked;saveOrderChecks();renderOrderDetail()});
$("order-search").addEventListener("input",()=>{renderOrderGuides();renderOrderDetail()});$("order-universe").addEventListener("change",()=>{renderOrderGuides();renderOrderDetail()});



let catalogItems=[];
let allCatalogItems=[];
let featuredLoaded=false;
function renderCatalogMessage(){
  if(!featuredLoaded){
    $("catalog-results").innerHTML='<div class="catalog-loading">Carregando sugestões de mangás e HQs para você explorar…</div>';
    loadFeaturedCatalog();
  }
}
const featuredFallback=[
 {id:"featured-batman-year-one",title:"Batman: Ano Um",author:"Frank Miller e David Mazzucchelli",type:"HQ",year:"1987",url:"https://openlibrary.org/search?q=Batman+Year+One",shelf:"HQs para começar"},
 {id:"featured-watchmen",title:"Watchmen",author:"Alan Moore e Dave Gibbons",type:"HQ",year:"1986",url:"https://openlibrary.org/search?q=Watchmen+Alan+Moore",shelf:"HQs para começar"},
 {id:"featured-sandman",title:"Sandman",author:"Neil Gaiman",type:"HQ",year:"1989",url:"https://openlibrary.org/search?q=The+Sandman+Neil+Gaiman",shelf:"HQs para começar"},
 {id:"featured-superman",title:"All-Star Superman",author:"Grant Morrison e Frank Quitely",type:"HQ",year:"2005",url:"https://openlibrary.org/search?q=All+Star+Superman",shelf:"HQs para começar"},
 {id:"featured-spiderman",title:"Homem-Aranha: Azul",author:"Jeph Loeb e Tim Sale",type:"HQ",year:"2002",url:"https://openlibrary.org/search?q=Spider-Man+Blue",shelf:"HQs para começar"},
 {id:"featured-akira",title:"Akira",author:"Katsuhiro Otomo",type:"Mangá",year:"1982",url:"https://openlibrary.org/search?q=Akira+Katsuhiro+Otomo",shelf:"Mangás para descobrir"},
 {id:"featured-onepiece",title:"One Piece",author:"Eiichiro Oda",type:"Mangá",year:"1997",url:"https://openlibrary.org/search?q=One+Piece+Eiichiro+Oda",shelf:"Mangás para descobrir"},
 {id:"featured-berserk",title:"Berserk",author:"Kentaro Miura",type:"Mangá",year:"1989",url:"https://openlibrary.org/search?q=Berserk+Kentaro+Miura",shelf:"Mangás para descobrir"},
 {id:"featured-deathnote",title:"Death Note",author:"Tsugumi Ohba e Takeshi Obata",type:"Mangá",year:"2003",url:"https://openlibrary.org/search?q=Death+Note",shelf:"Mangás para descobrir"},
 {id:"featured-fullmetal",title:"Fullmetal Alchemist",author:"Hiromu Arakawa",type:"Mangá",year:"2001",url:"https://openlibrary.org/search?q=Fullmetal+Alchemist",shelf:"Mangás para descobrir"},
 {id:"featured-naruto",title:"Naruto",author:"Masashi Kishimoto",type:"Mangá",year:"1999",url:"https://openlibrary.org/search?q=Naruto+Masashi+Kishimoto",shelf:"Mangás para descobrir"},
 {id:"featured-vinland",title:"Vinland Saga",author:"Makoto Yukimura",type:"Mangá",year:"2005",url:"https://openlibrary.org/search?q=Vinland+Saga",shelf:"Mangás para descobrir"}
];
  const featuredCovers={
    "Batman: Ano Um": "https://covers.openlibrary.org/b/id/6462744-L.jpg",
    "Watchmen": "https://covers.openlibrary.org/b/id/7774899-L.jpg",
    "Sandman": "https://covers.openlibrary.org/b/id/7508162-L.jpg",
    "All-Star Superman": "https://covers.openlibrary.org/b/id/11956378-L.jpg",
    "Homem-Aranha: Azul": "https://covers.openlibrary.org/b/id/535727-L.jpg"
  };
  featuredFallback.forEach(item=>{if(featuredCovers[item.title])item.cover=featuredCovers[item.title]});
const WORK_META={"Sakamoto Days":{"synopsis":"Taro Sakamoto was the ultimate assassin, feared by villains and admired by hitmen. But one day...he fell in love! Retirement, marriage, fatherhood and then... Sakamoto gained weight! The chubby guy who runs the neighborhood store is actually a former legendary hitman! Can he protect his family from danger? Get ready to experience a new kind of action comedy series!","genres":["Action","Comedy"],"status":"Concluído","publication":"21/11/2020 — 23/11/2026","format":"Mangá","length":"31 volume(s), 284 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 79%"},"Dandadan":{"synopsis":"Momo Ayase strikes up an unusual friendship with her school’s UFO fanatic, whom she nicknames “Okarun” because he has a name that is not to be said aloud. While Momo believes in spirits, she thinks aliens are nothing but nonsense. Her new friend, meanwhile, thinks the exact opposite. To settle matters, the two set out to prove each other wrong—Momo to a UFO hotspot and Okarun to a haunted tunnel! What unfolds next is a beautiful story of young love…and oddly horny aliens and spirits?\n\n \n\nNote: Nominated for the 15th Manga Taisho Award in 2022.","genres":["Action","Comedy","Drama","Romance","Sci-Fi","Supernatural"],"status":"Em publicação","publication":"06/04/2021 — presente","format":"Mangá","length":"Mangá","moreInfo":"Origem: Original · País: JP · Nota média: 82%"},"Frieren e a Jornada para o Além":{"synopsis":"The adventure is over but life goes on for an elf mage just beginning to learn what living is all about.\n\nElf mage Frieren and her courageous fellow adventurers have defeated the Demon King and brought peace to the land. With the great struggle over, they all go their separate ways to live a quiet life. But as an elf, Frieren, nearly immortal, will long outlive the rest of her former party. How will she come to terms with the mortality of her friends? How can she find fulfillment in her own life, and can she learn to understand what life means to the humans around her? Frieren begins a new journey to find the answer.\n\n\n\nNotes:\n\n- Winner of the Grand Prize at the 14th Manga Taisho Awards.\n\n- Nominated for the 25th Annual Tezuka Osamu Cultural Prize.\n\n- Placed 3rd at the 7th Annual Next Manga Award.","genres":["Adventure","Drama","Fantasy"],"status":"Em hiato","publication":"28/04/2020","format":"Mangá","length":"Mangá","moreInfo":"Origem: Original · País: JP · Nota média: 87%"},"Blue Lock":{"synopsis":"After a disastrous defeat at the 2018 World Cup, Japan's team struggles to regroup. But what's missing? An absolute Ace Striker, who can guide them to the win. The Japan Football Union is hell-bent on creating a striker who hungers for goals and thirsts for victory, and who can be the decisive instrument in turning around a losing match...and to do so, they've gathered 300 of Japan's best and brightest youth players. Who will emerge to lead the team...and will they be able to out-muscle and out-ego everyone who stands in their way?\n\n\n\nNote: Winner of the 45th Kodansha Manga Award in the Shounen Category in 2021.","genres":["Action","Drama","Sports"],"status":"Em publicação","publication":"01/08/2018 — presente","format":"Mangá","length":"Mangá","moreInfo":"Origem: Original · País: JP · Nota média: 82%"},"Spy x Family":{"synopsis":"The master spy codenamed &lt;Twilight&gt; has spent his days on undercover missions, all for the dream of a better world. But one day, he receives a particularly difficult new order from command. For his mission, he must form a temporary family and start a new life?! A Spy/Action/Comedy about a one-of-a-kind family!\n\n\n\nNotes:\n\n- Nominated for the 24th Tezuka Osamu Cultural Prize in 2020.\n\n- Nominated for the 13th and 14th Manga Taisho Award in 2020 and 2021.\n\n- Nominated for the 44th Kodansha Manga Award in the Shounen Category in 2020.","genres":["Action","Comedy","Slice of Life","Supernatural"],"status":"Em publicação","publication":"25/03/2019 — presente","format":"Mangá","length":"Mangá","moreInfo":"Origem: Original · País: JP · Nota média: 83%"},"Jujutsu Kaisen":{"synopsis":"Although Yuji Itadori looks like your average teenager, his immense physical strength is something to behold! Every sports club wants him to join, but Itadori would rather hang out with the school outcasts in the Occult Research Club. One day, the club manages to get their hands on a sealed cursed object. Little do they know the terror they’ll unleash when they break the seal…\n\n\n\nNotes:\n\n- Ranked 1st in Japan's Bookstore Employees Top Manga of 2018.\n\n- Nominated for the 25th Annual Tezuka Osamu Cultural Prize in 2021.\n\n- Nominated for the 65th Shogakukan Manga Award in the Shounen Category in 2019.\n\n- Includes one extra chapter.","genres":["Action","Drama","Supernatural"],"status":"Concluído","publication":"05/03/2018 — 30/09/2024","format":"Mangá","length":"30 volume(s), 272 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 80%"},"Kaiju No. 8":{"synopsis":"A comedic spin-off about the off-duty activities of Defense Corps members.","genres":["Comedy","Sci-Fi","Slice of Life"],"status":"Em publicação","publication":"07/06/2024 — presente","format":"Mangá","length":"Mangá","moreInfo":"Origem: Mangá · País: JP · Nota média: 62%"},"Chainsaw Man":{"synopsis":"The name says it all! Denji's life of poverty is changed forever when he merges with his pet chainsaw dog, Pochita! Now he's living in the big city and an official Devil Hunter. But he's got a lot to learn about his new job and chainsaw powers!\n\n\n\nNotes:\n\n- Nominated for the 2020 Manga Taisho Award.\n\n- Winner of the 2021 Kono Manga ga Sugoi Award.\n\n- Winner of the 66th Shogakukan Manga Award in the shounen category.\n\n- Winner of the 2021 and 2022 Harvey Award for Best Manga.\n\n- Chapters 1-97 were released in Weekly Shounen Jump from Dec 3, 2018 to Dec 13, 2020. The series resumed from Ch. 98 in Shounen Jump+ on July 12, 2022","genres":["Action","Comedy","Drama","Horror","Supernatural"],"status":"Concluído","publication":"03/12/2018 — 25/03/2026","format":"Mangá","length":"24 volume(s), 232 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 84%"},"Tokyo Ghoul":{"synopsis":"Shy Ken Kaneki is thrilled to go on a date with the beautiful Rize. But it turns out that she’s only interested in his body—eating it, that is. When a morally questionable rescue transforms him into the first half-human half-Ghoul hybrid, Ken is drawn into the dark and violent world of Ghouls, which exists alongside our own.\n\n\n\nNote: Includes one extra chapter.","genres":["Action","Horror","Mystery","Psychological","Supernatural"],"status":"Concluído","publication":"22/09/2011 — 18/09/2014","format":"Mangá","length":"14 volume(s), 144 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 85%"},"Monster":{"synopsis":"Everyone faces uncertainty at some point in their lives. Even a brilliant surgeon like Kenzo Tenma is no exception. But there’s no way he could have known that his decision to stop chasing professional success and instead concentrate on his oath to save peoples’ lives would result in the birth of an abomination. The questions of good and evil now take on a terrifyingly real dimension.\n\nYears later, in Germany during the tumultuous post-reunification period, middle-aged childless couples are being killed one after another. The serial killer’s identity is known. The reasons why he kills are not. Dr. Tenma sets out on a journey to find the killer’s twin sister, who may hold some clues to solving the enigma of the “Monster.”","genres":["Drama","Mystery","Psychological","Thriller"],"status":"Concluído","publication":"05/12/1994 — 20/12/2001","format":"Mangá","length":"18 volume(s), 162 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 90%"},"One Piece":{"synopsis":"As a child, Monkey D. Luffy was inspired to become a pirate by listening to the tales of the buccaneer \"Red-Haired\" Shanks. But his life changed when Luffy accidentally ate the Gum-Gum Devil Fruit and gained the power to stretch like rubber...at the cost of never being able to swim again! Years later, still vowing to become the king of the pirates, Luffy sets out on his adventure...one guy alone in a rowboat, in search of the legendary \"One Piece,\" said to be the greatest treasure in the world...","genres":["Action","Adventure","Comedy","Fantasy"],"status":"Em publicação","publication":"22/07/1997 — presente","format":"Mangá","length":"Mangá","moreInfo":"Origem: Original · País: JP · Nota média: 91%"},"Naruto":{"synopsis":"Twelve years ago the Village Hidden in the Leaves was attacked by a fearsome threat. A nine-tailed fox spirit claimed the life of the village leader, the Hokage, and many others. Today, the village is at peace and a troublemaking kid named Naruto is struggling to graduate from Ninja Academy. His goal may be to become the next Hokage, but his true destiny will be much more complicated. The adventure begins now!","genres":["Action","Adventure","Supernatural"],"status":"Concluído","publication":"21/09/1999 — 10/11/2014","format":"Mangá","length":"72 volume(s), 700 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 80%"},"Berserk":{"synopsis":"His name is Guts, the Black Swordsman, a feared warrior spoken of only in whispers. Bearer of a gigantic sword, an iron hand, and the scars of countless battles and tortures, his flesh is also indelibly marked with The Brand, an unholy symbol that draws the forces of darkness to him and dooms him as their sacrifice. But Guts won't take his fate lying down; he'll cut a crimson swath of carnage through the ranks of the damned—and anyone else foolish enough to oppose him! Accompanied by Puck the Elf, more an annoyance than a companion, Guts relentlessly follows a dark, bloodstained path that leads only to death...or vengeance.\n\n\n\nNotes:\n\n- Volumes 1-5 contain the 16 prequel chapters 0A - 0P.\n\n- Chapter 83 was omitted from Volume 13 due to the author’s request.\n\n- Volume 14 includes “Berserk: The Prototype”.\n\n- Due to the author's passing, starting from Chapter 365, the manga is illustrated…","genres":["Action","Adventure","Drama","Fantasy","Horror","Psychological"],"status":"Em publicação","publication":"25/08/1989 — presente","format":"Mangá","length":"Mangá","moreInfo":"Origem: Original · País: JP · Nota média: 92%"},"Akira":{"synopsis":"Welcome to Neo-Tokyo, built on the ashes of a Tokyo annihilated by a blast of unknown origin that triggered World War III. The lives of two streetwise teenage friends, Tetsuo and Kaneda, change forever when paranormal abilities begin to waken in Tetsuo, making him a target for a shadowy agency that will stop at nothing to prevent another catastrophe like the one that leveled Tokyo. At the core of the agency's motivation is a raw, all-consuming fear of an unthinkable, monstrous power known only as Akira.","genres":["Action","Horror","Psychological","Sci-Fi"],"status":"Concluído","publication":"20/12/1982 — 25/06/1990","format":"Mangá","length":"6 volume(s), 120 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 84%"},"Fumando Atrás do Supermercado com Você":{"synopsis":"At age forty-five, office worker Sasaki has had enough of the corporate grind. His only solace is smoking-and the friendly smile of supermarket cashier Yamada. When Sasaki can't find Yamada after a particularly trying day, a striking woman invites him to smoke with her. The despondent man thinks he's made a new smoking buddy in the cool, teasing Tayama, but Sasaki doesn't realize he already knows her!\n\n\n\nNote: On June 23, 2022 it was announced that the manga got licensed by Square Enix. It started being published in the magazine Big Gangan on August 25, 2022.\n\nWinner of the Next Manga Award 2022 in the Web Manga Category.","genres":["Comedy","Romance","Slice of Life"],"status":"Em publicação","publication":"09/03/2022 — presente","format":"Mangá","length":"Mangá","moreInfo":"Origem: Original · País: JP · Nota média: 81%"},"Ten Count":{"synopsis":"Corporate secretary Shirotani suffers from obsessive-compulsive disorder. One day he meets Kurose, a therapist who offers to take him through a ten-step program to cure him of his compulsion. As the two go through each of the ten steps, Shirotani 's attraction to his counselor grows.","genres":["Drama","Psychological","Romance","Slice of Life"],"status":"Concluído","publication":"13/07/2013 — 14/11/2017","format":"Mangá","length":"6 volume(s), 48 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 73%"},"Hitorijime My Hero":{"synopsis":"Masahiro Setagawa doesn't believe in heroes, but wishes he could: he's found himself trapped in a gang of small-time street bullies, and with no prospects for a real future. But when high school teacher (and scourge of the streets) Kousuke Ohshiba comes to his rescue, he finds he may start believing after all...in heroes, and in his budding feelings, too.","genres":["Comedy","Drama","Romance","Slice of Life"],"status":"Em publicação","publication":"15/02/2012 — presente","format":"Mangá","length":"Mangá","moreInfo":"Origem: Original · País: JP · Nota média: 72%"},"Love Stage!!":{"synopsis":"Though his family is packed with famous celebrities, Izumi Sena is just your average guy. Currently a college student, he's a huge otaku with aspirations of becoming a manga creator. But one day he gets roped into filming a TV commercial and meets hot young actor Ryoma Ichijo. Not only does Ryoma remember Sena from a commercial they were in together as children, but he’s also been carrying a torch all these years for the girl he thinks starred opposite him! What will he do when he finds out she is really a he?\n\n\n\nNote: Includes 10 extra chapters.","genres":["Comedy","Romance"],"status":"Concluído","publication":"01/07/2010 — 01/09/2016","format":"Mangá","length":"7 volume(s), 43 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 71%"},"Sekaiichi Hatsukoi":{"synopsis":"A novel to celebrate Animate's 30th anniversary. The story revolves around Keiki Tezuka and Kensuke Saigusa, two characters that were introduced in The Case of Takafumi Yokozawa 3.","genres":["Comedy","Drama","Romance"],"status":"Concluído","publication":"01/05/2017","format":"Novel","length":"1 volume(s)","moreInfo":"Origem: Original · País: JP"},"Yuri!!! on Ice":{"synopsis":"Yuri Katsuki makes his way to the Grand Prix ice skating competition as Japan’s top representative with his eyes on the prize. However, instead of celebrating, Yuri walks away defeated and ready to retire for good. But a run-in with champion Viktor Nikiforov and rising star Yuri Plisetsky ignites a new fire within him. With the two of them close by his side, Yuri will take to the ice once more.","genres":["Comedy","Drama","Sports"],"status":"Concluído","publication":"06/10/2016 — 22/12/2016","format":"Série de TV","length":"12 episódio(s)","moreInfo":"Origem: Original · País: JP · Nota média: 78% · Estúdio: MAPPA"},"Junjou Romantica":{"synopsis":"The Junjou Romantica series features the stories of three couples, which are all loosely interconnected.\n\nJunjou Romantica\n\nMisaki Takahashi, struggling to pass his college entrance exams, is in need of a tutor to help pump up his failing grades. Unfortunately, his only option is the cool and sexy Akihiko Usami. Usami happens to be a famous boys’ love novelist, which doesn’t exactly float Misaki’s boat, especially since his main characters are “Akihiko” and “Takahiro,” the name of Misaki’s older brother and Usami’s childhood friend. Understandably, Misaki is pretty disgusted by the thought of someone using his older brother as his personal fantasy-material, but then after some tender loving from Usami, Misaki is also pretty confused. He may even be developing feelings for the older man...And when Takahiro introduces them to his lovely (female) fiancée, so begins the bumpy relationship…","genres":["Comedy","Drama","Romance"],"status":"Em publicação","publication":"30/04/2002 — presente","format":"Mangá","length":"Mangá","moreInfo":"Origem: Original · País: JP · Nota média: 71%"},"Pink Heart Jam":{"synopsis":"Country boy Haiga has many questions he wants to learn the answers to when he moves to the bustling capital for his university life - and one of them happens to be, \"do I like guys, too?\" When his upperclassmen dare him to check out a box spa behind Shinjuku's Nichoume District, Haiga uses this opportunity to find out the answer to his question - and runs into his senior Kanae, who has one simple solution for him - clothes, off!\n\n\n\nNote: Includes one extra chapter.","genres":["Drama","Music","Romance"],"status":"Concluído","publication":"25/08/2020 — 25/04/2022","format":"Mangá","length":"2 volume(s), 11 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 80%"},"Haru wo Daiteita":{"synopsis":"Iwaki Kyousuke and Katou Yoji are two hugely popular adult film stars looking for a way out of the industry. Their chance arrives when they’re both invited to audition for a new erotic film. Imagine their surprise when the director decides the only way for him to choose who will get the coveted lead role is for them to perform one of the film’s love scenes on the spot—with each other! Things get even crazier when Katou decides to take drastic measures to ensure he can continue seeing Iwaki after film production wraps. How will Iwaki respond to Katou’s impulsive act?\n\n \n\nNote: Includes the one-shot \"Fuyu no Semi\".","genres":["Comedy","Drama","Romance","Slice of Life"],"status":"Concluído","publication":"11/11/1997 — 01/11/2009","format":"Mangá","length":"14 volume(s), 50 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 74%"},"Hana no Miyako de":{"synopsis":"1-3. Hana no Miyako de\n\nThe successor of the Tsujimura clinic, Motoharu has always held his childhood friend, Hazumi Akira, close to his heart. He confessed to Akira and then was rejected. Even so, he still entered the same university and same department as Akira. Ever since the confession, the two have been distancing each other, but Akira suggested that they make up and for the first time in a while, they walk home together. But on the way back, Akira suddenly kisses Motoharu, causing Motoharu's hope to grow. However, the next day, Akira tells him to &ldquo;forget it&rdquo;, causing Motoharu to blame Akira...\n\n4-5. Hana no Migoro ni\n\nArikawa and Misaki are living together since some time and Arikawa's mother wants to meet Misaki. And there's also Arikawa's elder sister...","genres":["Drama","Romance","Slice of Life"],"status":"Concluído","publication":"29/09/2012 — 31/01/2013","format":"Mangá","length":"1 volume(s), 5 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 74%"},"Escape Journey":{"synopsis":"Kuromi's new journey into the multiverse and met Niko.","genres":["Adventure","Comedy"],"status":"Concluído","publication":"31/10/2024 — 12/12/2024","format":"ONA","length":"19 episódio(s)","moreInfo":"Origem: Original · País: JP · Nota média: 63% · Estúdio: Qzil.la, Imagica Infos, Studio Nanahoshi"},"Therapy Game":{"synopsis":"Recently dumped, and very straight, Shizuma tries to drink his sorrow away, only to wake up being spooned by a man! When he explains to Minato, his drunken fling, that he doesn’t remember a thing about their night together, Minato secretly vows to seduce him again—and then dump him as revenge! But even the best-laid plans can go awry when Cupid has his way.","genres":["Romance"],"status":"Concluído","publication":"14/11/2017 — 2018","format":"Mangá","length":"2 volume(s), 9 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 79%"},"Fangs":{"synopsis":"Bitten by a vampire at a club, nineteen-year-old En barely survived. Taken under the wing of Ichii — a member of the health and welfare division of the vampire rights organization known as FANGS — En learns he's to be taught about this new \"world\" he must survive in.\n\nIn order to control the urge to suck blood and attack innocents, FANGS established a \"pairing system\", where two vampires support one another with regular meals. As a young, virginal vampire, En is highly sought after by many senior vamps. That is, until he declares his intention to pair with his guardian, Ichii...","genres":["Drama","Romance","Supernatural"],"status":"Em publicação","publication":"08/06/2019 — presente","format":"Mangá","length":"Mangá","moreInfo":"Origem: Original · País: JP · Nota média: 80%"},"Coyote":{"synopsis":"In order to conceal that he’s a werewolf, Coyote avoids getting too involved with humans. But Marleen, a pianist at a bar he frequents, is interested in him and just won’t take no for an answer. When Coyote unexpectedly goes into heat for the first time, Marleen catches him while he’s unable to maintain his human form and offers up a tempting invitation. Coyote wants to resist, but can he?","genres":["Action","Romance","Supernatural"],"status":"Em publicação","publication":"22/02/2016 — presente","format":"Mangá","length":"Mangá","moreInfo":"Origem: Original · País: JP · Nota média: 76%"},"The Yakuza’s Bias":{"synopsis":"Ken Kanashiro is one of the top lieutenants in the feared yakuza outfit the Washio Clan. He lives his life by the code of the Japanese underworld, where nothing is more important than loyalty, and ties between soldiers and their aniki are sacred bonds. Ken’s never had time for hobbies... until the boss’s only daughter Megumi drags him to a K-pop concert, and he sees the glittering, charismatic Jun for the first time. Smitten like a new recruit on his first job, Ken plunges into fandom with the solemnity and passion only a true man who walks the way of the yakuza could muster.","genres":["Comedy","Romance"],"status":"Em hiato","publication":"11/06/2021","format":"Mangá","length":"Mangá","moreInfo":"Origem: Original · País: JP · Nota média: 69%"},"Twittering Birds Never Fly":{"synopsis":"Yashiro is the young leader of Shinseikai and the president of the Shinseikai Enterprise, but like so many powerful men, he leads a double life as a deviant and a masochist. Chikara Doumeki comes to work as a bodyguard for him and, although Yashiro had decided that he would never lay a hand on his own men, he finds there's something about Doumeki that he can't resist. Yashiro makes advances toward Doumeki, but Doumeki has mysterious reasons for denying. Yashiro, who abuses his power just to abuse himself, and Doumeki, who faithfully obeys his every command, begin the tumultuous affair of two men with songs in their hearts and no wings to fly.\n\n\n\nNote: Volume 1 includes the one-shots \"Don't Stay Gold\" and \"Tadayoedo Shizumazu, Saredo Naki mo Sezu\" (Though They Drift, They Do Not Sink, But Nor Do They Sing).","genres":["Action","Drama","Romance"],"status":"Em publicação","publication":"01/08/2011 — presente","format":"Mangá","length":"Mangá","moreInfo":"Origem: Original · País: JP · Nota média: 81%"},"Dakaichi":{"synopsis":"Takato Saijyo has reigned as the idol industry's \"Most Huggable\" for five years, that is, until freshman actor Junta Azumaya. Takato was always considered brusque while Azumaya's smile is winning over admirers by comparison. The whole fiasco drives Takato to over indulge in alcohol and his actions catch the attention of the last person he wants to see. To his surprise, Azumaya uses this new info to blackmail Takato for physical affection.","genres":["Comedy","Drama","Romance"],"status":"Concluído","publication":"06/10/2018 — 29/12/2018","format":"Série de TV","length":"13 episódio(s)","moreInfo":"Origem: Mangá · País: JP · Nota média: 70% · Estúdio: CloverWorks"},"Megumi to Tsugumi":{"synopsis":"When alpha male Megumi hears about a masked man with an iron pipe and a killer glare attacking people, he knows this spells trouble. When he summons the man in question, Tsugumi Yamada, the fearsome delinquent who appears crackles with hostility. Just when they're raring for a fight, omega pheromones drift to the alpha, bewildering him. That's when Tsugumi smugly says the unthinkable: the pheromones are coming from him! An omega is shocking enough, but for an omega to pick a fight while in heat, and without using any suppressants!!? Tsugumi's existence baffles Megumi. He's determined to do something about the heat. Bring on the unprecedented omega problem child!","genres":["Comedy","Romance"],"status":"Em publicação","publication":"25/12/2017 — presente","format":"Mangá","length":"Mangá","moreInfo":"Origem: Original · País: JP · Nota média: 76%"},"Kieta Hatsukoi (My Love Mix-Up!)":{"synopsis":"Mistaken identity leads to a blossoming romance between two boys.\n\nAoki has a crush on Hashimoto, the girl in the seat next to him in class. But he despairs when he borrows her eraser and sees she’s written the name of another boy—Ida—on it. To make matters more confusing, Ida sees Aoki holding that very eraser and thinks Aoki has a crush on him!\n\n\n\nNotes:\n\n- Winner of the 67th Shogakukan Manga Award in the Shoujo Category in 2021.\n\n- Includes five extra chapters.","genres":["Comedy","Romance"],"status":"Concluído","publication":"13/06/2019 — 13/06/2022","format":"Mangá","length":"9 volume(s), 41 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 83%"},"The Cornered Mouse Dreams of Cheese":{"synopsis":"Ootomo Kyoichi, a weak-willed salaryman in a troubled marriage, is cheating on his wife. To his surprise, his wife hires a private eye to expose his affair - and the private eye is none other than Imagase, an underclassman Kyoichi knew in college. Imagase explains that he's gay and always had a crush on Kyoichi, so he offers to hide the infidelity in exchange for the make-out session he'd always fantasized about back in college. Kyoichi reluctantly agrees, thinking it will save his marriage, but things with Imagase soon spiral out of control.\n\n\n\nNote: Includes two extra chapters, with one first released in the 2009 edition.","genres":["Drama"],"status":"Concluído","publication":"08/06/2004 — 08/10/2005","format":"Mangá","length":"1 volume(s), 6 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 68%"},"Hidamari ga Kikoeru":{"synopsis":"Because of a hearing disability, Kouhei is often misunderstood and has trouble integrating into life on campus, so he learns to keep his distance. That is until he meets the outspoken and cheerful Taichi. He tells Kouhei that his hearing loss is not his fault. Taichi’s words cut through Kouhei’s usual defense mechanisms and open his heart. More than friends, less than lovers, their relationship changes Kouhei forever.","genres":["Drama","Slice of Life"],"status":"Concluído","publication":"21/12/2013 — 06/08/2014","format":"Mangá","length":"1 volume(s), 6 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 79%"},"Ameiro Paradox":{"synopsis":"Satoshi Onoe, a reporter for a weekly magazine, has a new stakeout partner, and he’s anything but thrilled about it. Photographer Motoharu Kaburagi’s unconventional reporting methods and overall bad attitude are enough to drive Onoe insane. But the more the two work together, the closer they get.\n\n\n\nNote: Includes 16 extra chapters.","genres":["Comedy","Drama","Romance","Slice of Life"],"status":"Concluído","publication":"14/12/2009 — 30/03/2026","format":"Mangá","length":"8 volume(s), 54 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 77%"},"The End of the World, With You":{"synopsis":"The last email I received from Takashi was blank. I have been constantly wondering what the meaning of the blank email was that you sent to me when you were seriously injured in the accident&hellip;\n\nThe day that Natsume first met Takashi was on a summer like hot day. The two of them didn&rsquo;t want to put their words into reality and only embraced each other without saying anything or asking \n\nanything. And what was it that Takashi wanted to send&hellip;!?","genres":["Drama","Romance"],"status":"Concluído","publication":"14/03/2009","format":"Mangá","length":"1 volume(s), 4 capítulo(s)","moreInfo":"Origem: Original · País: JP"},"Kiss Me, Liar":{"synopsis":"After receiving an interesting phone call from his brother, Tatsuki Hiroshi decides to go for a visit. There he encounters Miura, and as the two get to know each other,they begin dating. It is not supposed to be for anything but fun with no strings attached. So when did Tatsuki become a fool for love? What is he to do?! As he finds out, affairs of the heart are complicated!","status":"Concluído","publication":"2008 — 11/08/2016","format":"Mangá","length":"1 volume(s), 7 capítulo(s)","moreInfo":"País: JP"},"Our Not-So-Lonely Planet Travel Guide":{"synopsis":"In her first year of high school, Urara Andou fell in love at first sight with the kind stranger who saved her on the train. Too flustered to ask for his name or contact information, she swears to take action the next time she falls in love. But it turns out he's a senpai at her school!? Reunited, Urara believes it must be fate. But before she can take action, his childhood friend Misono-kun tells her \"I won't hand Aiji-kun over to you.\" What will she do?\n\nNote: Includes 2 extra chapters.","genres":["Comedy","Romance"],"status":"Concluído","publication":"20/11/2018 — 05/12/2022","format":"Mangá","length":"12 volume(s), 74 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 75%"},"Real":{"synopsis":"1, 11) Enjoy Life!! (援ジョイライフ！！); Comic Megastore Alpha 2014-11, kakioroshi\n\n2) Deai Fureai (デアフレアイ); Comic Megastore Alpha 2014-09\n\n3) Itai Oneesan wa Toshishita ga Osuki (痛いお姉さんは年下がお好き); Comic Megastore Alpha 2014-04\n\n4) FATTY STREAM; Comic Megastore Alpha 2013-11\n\n5) Real (リアル); Comic Megastore Alpha 2014-02\n\n6-7) arrogance; Comic Megastore 2013-05, 06\n\n8) Tsubuyaiter (ツブヤイター); Comic Megastore 2013-01\n\n9) Secret Love (しーくれっとらぶ); Comic Megastore 2012-11\n\n10) Toshishita no Osananajimi ga Kawaiku na tte Ita Kudan ni Tsuite (年下の幼なじみが可愛くなっていた件について); Comic Megastore Alpha 2014-07","genres":["Hentai"],"status":"Concluído","publication":"29/11/2014","format":"Mangá","length":"1 volume(s), 11 capítulo(s)","moreInfo":"Origem: Original · País: JP"},"Golden Kamuy":{"synopsis":"In the early twentieth century, Russo-Japanese War veteran Saichi “Immortal” Sugimoto scratches out a meager existence during the postwar gold rush in the wilderness of Hokkaido. When he stumbles across a map to a fortune in hidden Ainu gold, he sets off on a treacherous quest to find it. But Sugimoto is not the only interested party, and everyone who knows about the gold will kill to possess it! Faced with the harsh conditions of the northern wilderness, ruthless criminals and rogue Japanese soldiers, Sugimoto will need all his skills and luck—and the help of an Ainu girl named Asirpa—to survive.","genres":["Action","Adventure","Comedy"],"status":"Concluído","publication":"09/04/2018 — 25/06/2018","format":"Série de TV","length":"12 episódio(s)","moreInfo":"Origem: Mangá · País: JP · Nota média: 77% · Estúdio: Geno Studio"},"Dorohedoro":{"synopsis":"In a city so dismal it's known only as \"the Hole,\" a clan of Sorcerers have been plucking people off the streets to use as guinea pigs for atrocious \"experiments\" in the black arts. In a dark alley, Nikaido found Caiman, a man with a reptile head and a bad case of amnesia. To undo the spell, they're hunting and killing the Sorcerers in the Hole, hoping that eventually they'll kill the right one. But when En, the head Sorcerer, gets word of a lizard-man slaughtering his people, he sends a crew of \"cleaners\" into the Hole, igniting a war between two worlds.\n\n\n\nNote: Includes 23 side stories titled \"Extra Evil\" and the side story \"The Lizard Head and the Magic Whistle.\"","genres":["Action","Adventure","Comedy","Fantasy","Horror","Mystery"],"status":"Concluído","publication":"30/11/2000 — 12/09/2018","format":"Mangá","length":"23 volume(s), 191 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 86%"},"The Other World's Books Depend on the Bean Counter":{"synopsis":"Seiichirou Kondou is a 29-year-old accountant and major workaholic. When he's accidentally transported to another world, not only does he demand a job, he starts whipping the lackadaisical Royal Accounting Department into shape! But when he gets in over his head and nearly dies from overwork, the handsome Commander Aresh steps in to save him, and the two develop a unique, physical relationship...as a form of medical treatment?!","genres":["Adventure","Fantasy","Romance","Slice of Life"],"status":"Em publicação","publication":"28/02/2019 — presente","format":"Novel","length":"Novel","moreInfo":"Origem: Original · País: JP · Nota média: 74%"},"Witch Hat Atelier":{"synopsis":"In a world where everyone takes wonders like magic spells and dragons for granted, Coco is a girl with a simple dream: she wants to be a witch. But everybody knows magicians are born, not made, and Coco was not born with a gift for magic. Resigned to her un-magical life, Coco is about to give up on her dream to become a witch … until the day she meets Qifrey, a mysterious, traveling magician. After secretly seeing Qifrey perform magic in a way she’s never seen before, Coco soon learns what everybody “knows” might not be the truth, and discovers that her magical dream may not be as far away as it may seem...\n\n\n\nNotes:\n\n- Nominated for the 11th Manga Taishou Award in 2018.\n\n- Won the Daruma d'Or at Japan Expo in 2019.\n\n- Won Best U.S. Edition of International Material - Asia at the Eisner Awards in 2020.\n\n- Won the Best Manga Award at the Harvey Awards in 2020.","genres":["Adventure","Drama","Fantasy"],"status":"Em publicação","publication":"22/07/2016 — presente","format":"Mangá","length":"Mangá","moreInfo":"Origem: Original · País: JP · Nota média: 87%"},"The Ancient Magus' Bride":{"synopsis":"Hatori Chise has lived most of her short 15-year life full of neglect and abuse, and devoid of love. With no familial warmth, she's had more than her share of troubles and pitfalls. Just when it seems like life can't get any worse, she's now being sold at a slave auction! When a cloaked man, with the head of a beast' skull and wielding strange powers, purchases her, Chise’s life will never be the same again.\n\nThe man is a a sorcerer of great power, a kindly magus who frees Chise and then makes a bold statement: \nChise will become his apprentice–and his bride!\n\n\n\nNote: Nominated for the 8th Manga Taisho Award.","genres":["Drama","Fantasy","Romance","Slice of Life","Supernatural"],"status":"Em publicação","publication":"30/11/2013 — presente","format":"Mangá","length":"Mangá","moreInfo":"Origem: Original · País: JP · Nota média: 81%"},"The Climber":{"synopsis":"Transfer student Buntaro Mori starts his first day at his new school already on the administration’s radar. He’s withdrawn and sullen, and the teachers are just waiting for him to explode. When his annoying classmate Miyamoto promises to leave him alone forever if he climbs to the top of the school, Mori eagerly takes up the challenge and shocks everyone when he makes it all the way to the roof. Flushed with the victory of his first successful climb, Mori can’t resist the lure of the local peak, despite warnings from more experienced climbers about the risks of climbing alone. But Mori doesn’t care. A little danger is nothing in the face of his new obsession.","genres":["Adventure","Drama","Psychological","Sports"],"status":"Concluído","publication":"01/11/2007 — 10/11/2011","format":"Mangá","length":"17 volume(s), 170 capítulo(s)","moreInfo":"Origem: Novel · País: JP · Nota média: 87%"},"Land of the Lustrous":{"synopsis":"In a world inhabited by crystalline lifeforms called The Lustrous, every unique gem must fight for their way of life against the threat of lunarians who would turn them into decorations. Phosphophyllite, the most fragile and brittle of gems, longs to join the battle. When Phos is instead assigned to complete a natural history of their world, it sounds like a dull and pointless task. But this new job brings Phos into contact with Cinnabar, a gem forced to live in isolation. Can Phos’s seemingly mundane assignment lead both Phos and Cinnabar to the fulfillment they desire?\n\n\n\nNotes:\n\n- Includes 12 extra chapters.\n\n- Nominated for the 8th Manga Taisho in 2015.","genres":["Action","Drama","Fantasy","Mystery","Psychological","Sci-Fi"],"status":"Concluído","publication":"25/10/2012 — 25/04/2024","format":"Mangá","length":"13 volume(s), 120 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 89%"},"Fire Punch":{"synopsis":"Orphaned siblings Agni and Luna, like the Ice Witch who cursed their world, are two of the “blessed,” humans who hold special abilities. However, not all who are blessed are friendly, and after another of their kind attacks Agni and decimates the orphans' village, Agni fights to survive, vowing revenge.","genres":["Action","Drama","Mystery","Psychological","Supernatural","Thriller"],"status":"Concluído","publication":"18/04/2016 — 01/01/2018","format":"Mangá","length":"8 volume(s), 83 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 79%"},"Blue Period":{"synopsis":"The studious Yatora leaves a dry life of study and good manners behind for a new passion: painting. But untethering yourself from all your past expectations is dangerous as well as thrilling…\n\n\n\nNote: The anime premiered on Netflix on Sep 25, 2021 in Japan. The TV broadcast started on Oct 2, 2021.","genres":["Drama","Slice of Life"],"status":"Concluído","publication":"25/09/2021 — 11/12/2021","format":"ONA","length":"12 episódio(s)","moreInfo":"Origem: Mangá · País: JP · Nota média: 77% · Estúdio: Seven Arcs"},"Ajin: Demi-Human":{"synopsis":"High school student Kei Nagai is struck dead in a grisly traffic accident, but immediately revives to learn that he may not be like every other human. Instead, he may be a mysterious almost immortal being granted not only the powers of rejuvination but the abilities to see super-natural beings. Scared, he runs away, and is aided in his escape from society by his friend. Unfortunately for Kei, the manhunt is on and he will soon be caught within a conflict between mankind and others like him as they prepare to fight a new war based on terror.\n\n\n\nNotes: \n\n- Includes 13 extra chapters.\n\n- Nominated for the 7th annual Manga Taishou Award.\n\n- Nominated for the Readers Award in the 18th Tezuka Osamu Cultural Prize.\n\n- Nominated for the 38th Annual Kodansha Manga Awards in the Seinen category.\n\n- Nominated for the 40th Kodansha Manga Awards in 2016 in the General category.","genres":["Action","Horror","Mystery","Psychological","Supernatural"],"status":"Concluído","publication":"06/07/2012 — 05/02/2021","format":"Mangá","length":"17 volume(s), 99 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 80%"},"Barakamon":{"synopsis":"For a certain reason, a handsome, young calligrapher by the name of Seishuu Handa uproots himself and moves to an island on the westernmost edge of Japan. \"Sensei,\" as he comes to be known, is a city boy through and through, and has never experienced rural life until now. And by the looks of it, he has much to learn! Luckily(?), he has a willing teacher in Naru, the energetic expert islander, to help show him the ropes. But can Sensei keep up with the plucky first-grader, or will he get schooled?! Here unfolds a heartfelt island comedy about a gruff on the outside, soft on the inside urbanite teacher and his new, unfailingly kind island neighbors!\n\n\n\nNotes:\n- One extra and four side stories are included in volume 18+1.\n- Original serialization was completed on 2018-12-12 with 18 volumes (139 chapters).\n- A new limited-run serialization was started on 2023-04-12 and ended on 2023-09-12…","genres":["Comedy","Slice of Life"],"status":"Concluído","publication":"22/02/2008 — 12/09/2023","format":"Mangá","length":"19 volume(s), 146 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 83%"},"Yotsuba&!":{"synopsis":"Hello! This is Koiwai Yotsuba, Yotsuba Koiwai...um, YOTSUBA! Yotsuba moved with Daddy to a new house from our old house waaaaaaay over there! And moving's fun 'cos people wave! (Ohhhh!!) And Yotsuba met these nice people next door and made friends to play with (one of 'em acted like one of those bad strangers Daddy told Yotsuba not to go with, but it was okay in the end). I hope we get to play a lot. And eat ice cream! And-and-and...oh yeah! You should come play with Yotsuba too!\n\n\n\nNotes:\n\n- Includes an interlude.\n\n- Won the Excellence Award for Manga at the Japan Media Arts Festival in 2006 and the Grand Prize of the 20th Osamu Tezuka Cultural Prize in 2016.\n\n- Was nominated for the Manga Taishō award in 2008 and for the 12th and 20th Osamu Tezuka Cultural Prize in 2008 and 2016.\n\n- Was nominated for the Eisner Award in the \"Best Publication for Kids\" category.","genres":["Comedy","Slice of Life"],"status":"Em publicação","publication":"21/03/2003 — presente","format":"Mangá","length":"Mangá","moreInfo":"Origem: Original · País: JP · Nota média: 88%"},"Black Clover":{"synopsis":"The prototype one-shot of Black Clover which originally debuted on Jump NEXT!! 2014, vol 2.","genres":["Action","Comedy"],"status":"Concluído","publication":"07/05/2014","format":"One-shot","length":"1 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 70%"},"The Girl from the Other Side":{"synopsis":"In a world split between the Inside and the Outside, those living in both realms are told never to cross over to the other side, lest they be cursed. A young girl named Shiva lives on the other side, in a vacant village with a demonic guardian known only as “Teacher.” Although the two are forbidden to touch, they seem to share a bond that transcends their disparate appearances. But when Shiva leaves Teacher’s care to seek out her grandmother, the secret behind her mysterious living arrangement comes to light.","genres":["Drama","Fantasy","Mystery"],"status":"Concluído","publication":"05/09/2015 — 05/03/2021","format":"Mangá","length":"11 volume(s), 53 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 82%"},"Delicious in Dungeon":{"synopsis":"When young adventurer Laios and his company are attacked and soundly thrashed by a dragon deep in a dungeon, the party loses all its money and provisions...and a member! They're eager to go back and save her, but there is just one problem: If they set out with no food or coin to speak of, they're sure to starve on the way! But Laios comes up with a brilliant idea: \"Let's eat the monsters!\" Slimes, basilisks, and even dragons...none are safe from the appetites of these dungeon-crawling gourmands!\n\n\n\nNotes:\n\n- Nominated in the 9th, 10th, 11th, and 12th Manga Taishou Award in 2016-2019.\n\n- Ranked first in the 2016 Kono Manga ga Sugoi! (Male Readers Division).\n\n- Includes 14 extra chapters.","genres":["Adventure","Comedy","Drama","Fantasy"],"status":"Concluído","publication":"15/02/2014 — 15/09/2023","format":"Mangá","length":"14 volume(s), 111 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 88%"},"World Trigger":{"synopsis":"A gate to another dimension has burst open, and from it emerge gigantic invincible creatures that threaten all of humanity. Earth's only defense is a mysterious group of warriors who have co-opted the alien technology in order to fight back!","genres":["Action","Sci-Fi"],"status":"Em publicação","publication":"08/02/2013 — presente","format":"Mangá","length":"Mangá","moreInfo":"Origem: Original · País: JP · Nota média: 77%"},"Eyeshield 21":{"synopsis":"Wimpy Sena Kobayakawa has been running away from bullies all his life. But when the football gear comes on, things change&mdash;Sena's speed and uncanny ability to elude big bullies just might give him what it takes to become a great high school football hero! Enjoy all the bone-crushing action and slapstick comedy that this heartwarming coming-of-age story has to offer.","genres":["Comedy","Sports"],"status":"Concluído","publication":"23/07/2002 — 15/06/2009","format":"Mangá","length":"37 volume(s), 333 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 82%"},"Initial D":{"synopsis":"Only the fearless survive in the white-hot world of street racing, as teams take on dangerous roads in the shadow of Mt. Akina. Behind the wheel of the mysterious \"Ghost of Akina\" is Takumi, on his way to becoming the greatest racer ever.\n\n\n\nNote: the chapter count includes six extra chapters published in volumes 2, 3, 30, 33, 39 and 48.","genres":["Action","Drama","Sports"],"status":"Concluído","publication":"26/06/1995 — 29/07/2013","format":"Mangá","length":"48 volume(s), 725 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 82%"},"The Case Study of Vanitas":{"synopsis":"Rumors revolving around The Book of Vanitas, a clockwork grimoire of dubious reputation, draw Noé, a young vampire in search of a friend's salvation, to Paris. What awaits him in the City of Flowers, however, is not long hours treading the pavement or rifling through dusty bookshops in search of the tome. Instead, his quarry comes to him...in the arms of a man claiming to be a vampire doctor! Thrust into a conflict that threatens the peace between humans and vampires, will Noé cast in his lot with the curious and slightly unbalanced Vanitas and his quest to save vampirekind?","genres":["Action","Drama","Fantasy","Mystery","Supernatural"],"status":"Em publicação","publication":"22/12/2015 — presente","format":"Mangá","length":"Mangá","moreInfo":"Origem: Original · País: JP · Nota média: 83%"},"Magi: The Labyrinth of Magic":{"synopsis":"Deep within the deserts lie the mysterious Dungeons, vast stores of riches there for the taking by anyone lucky enough to find them and brave enough to venture into the depths from where few have ever returned. Plucky young adventurer Aladdin means to find the Dungeons and their riches, but Aladdin may be just as mysterious as the treasures he seeks. Together with the djinn Ugo and his friend Alibaba, Aladdin sets out to find his fortune in the depths of the endless dunes…","genres":["Action","Adventure","Drama","Fantasy"],"status":"Concluído","publication":"03/06/2009 — 18/10/2017","format":"Mangá","length":"37 volume(s), 369 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 82%"},"Fullmetal Alchemist: Brotherhood":{"synopsis":"\"In order for something to be obtained, something of equal value must be lost.\"\n\nAlchemy is bound by this Law of Equivalent Exchange—something the young brothers Edward and Alphonse Elric only realize after attempting human transmutation: the one forbidden act of alchemy. They pay a terrible price for their transgression—Edward loses his left leg, Alphonse his physical body. It is only by the desperate sacrifice of Edward's right arm that he is able to affix Alphonse's soul to a suit of armor. Devastated and alone, it is the hope that they would both eventually return to their original bodies that gives Edward the inspiration to obtain metal limbs called \"automail\" and become a state alchemist, the Fullmetal Alchemist.\n\nThree years of searching later, the brothers seek the Philosopher's Stone, a mythical relic that allows an alchemist to overcome the Law of Equivalent Exchange. Even…","genres":["Action","Adventure","Drama","Fantasy"],"status":"Concluído","publication":"05/04/2009 — 04/07/2010","format":"Série de TV","length":"64 episódio(s)","moreInfo":"Origem: Mangá · País: JP · Nota média: 90% · Estúdio: bones"},"Hunter x Hunter (2011)":{"synopsis":"A Hunter is one who travels the world doing all sorts of dangerous tasks. From capturing criminals to searching deep within uncharted lands for any lost treasures. Gon is a young boy whose father disappeared long ago, being a Hunter. He believes if he could also follow his father's path, he could one day reunite with him.\n\nAfter becoming 12, Gon leaves his home and takes on the task of entering the Hunter exam, notorious for its low success rate and high probability of death to become an official Hunter. He befriends the revenge-driven Kurapika, the doctor-to-be Leorio and the rebellious ex-assassin Killua in the exam, with their friendship prevailing throughout the many trials and threats they come upon taking on the dangerous career of a Hunter.","genres":["Action","Adventure","Fantasy"],"status":"Concluído","publication":"02/10/2011 — 24/09/2014","format":"Série de TV","length":"148 episódio(s)","moreInfo":"Origem: Mangá · País: JP · Nota média: 89% · Estúdio: MADHOUSE"},"Frieren: Beyond Journey's End":{"synopsis":"The adventure is over but life goes on for an elf mage just beginning to learn what living is all about. Elf mage Frieren and her courageous fellow adventurers have defeated the Demon King and brought peace to the land. But Frieren will long outlive the rest of her former party. How will she come to understand what life means to the people around her? Decades after their victory, the funeral of one her friends confronts Frieren with her own near immortality. Frieren sets out to fulfill the last wishes of her comrades and finds herself beginning a new adventure…","genres":["Adventure","Drama","Fantasy"],"status":"Concluído","publication":"29/09/2023 — 22/03/2024","format":"Série de TV","length":"28 episódio(s)","moreInfo":"Origem: Mangá · País: JP · Nota média: 90% · Estúdio: MADHOUSE"},"Vinland Saga":{"synopsis":"Thorfinn is son to one of the Vikings' greatest warriors, but when his father is killed in battle by the mercenary leader Askeladd, he swears to have his revenge. Thorfinn joins Askeladd's band in order to challenge him to a duel, and ends up caught in the middle of a war for the crown of England.","genres":["Action","Adventure","Drama"],"status":"Concluído","publication":"08/07/2019 — 30/12/2019","format":"Série de TV","length":"24 episódio(s)","moreInfo":"Origem: Mangá · País: JP · Nota média: 87% · Estúdio: WIT STUDIO"},"Mob Psycho 100":{"synopsis":"Do you or someone you know need an exorcist who works cheap? Reigen's your guy! What's his secret to busting ghosts while keeping prices low? Well, first, he's a fraud, and second, he pays the guy who's got the real psychic power—his student assistant Shigeo—less than minimum wage. Shigeo is an awkward but kind boy whose urge to help others and get along with them is bound up with the mental safety locks he's placed on his own emotions. Reigen knows he needs to exploit Shigeo to stay in business, yet for better or worse he's also his mentor and counselor. And he also knows whenever the normally repressed kid's emotions reach level 100, it may unleash more psychic energy than either of them can handle!\n\n\n\nNote: Includes 12 extra chapters.","genres":["Action","Comedy","Drama","Psychological","Slice of Life","Supernatural"],"status":"Concluído","publication":"18/04/2012 — 22/12/2017","format":"Mangá","length":"16 volume(s), 201 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 85%"},"Cowboy Bebop":{"synopsis":"Enter a world in the distant future, where Bounty Hunters roam the solar system. Spike and Jet, bounty hunting partners, set out on journeys in an ever struggling effort to win bounty rewards to survive.\n\nWhile traveling, they meet up with other very interesting people. Could Faye, the beautiful and ridiculously poor gambler, Edward, the computer genius, and Ein, the engineered dog be a good addition to the group?","genres":["Action","Adventure","Drama","Sci-Fi"],"status":"Concluído","publication":"03/04/1998 — 24/04/1999","format":"Série de TV","length":"26 episódio(s)","moreInfo":"Origem: Original · País: JP · Nota média: 86% · Estúdio: Sunrise"},"Steins;Gate":{"synopsis":"Self-proclaimed mad scientist Okabe Rintarou lives in a small room in Akihabara, where he invents \"future gadgets\" with fellow lab members Shiina Mayuri, his air-headed childhood friend, and Hashida Itaru, an otaku hacker. The three pass the time by tinkering with their latest creation, a \"Phone Microwave\" that can be controlled through text messages. \n\nThe lab members soon face a string of mysterious incidents that lead to a game-changing discovery: the Phone Microwave can send emails to the past and thus alter history. Adapted from the critically acclaimed visual novel by 5pb. and Nitroplus, Steins;Gate takes Okabe to the depths of scientific theory and human despair as he faces the dire consequences of changing the past.","genres":["Drama","Psychological","Sci-Fi","Thriller"],"status":"Concluído","publication":"06/04/2011 — 14/09/2011","format":"Série de TV","length":"24 episódio(s)","moreInfo":"Origem: Visual novel · País: JP · Nota média: 89% · Estúdio: WHITE FOX"},"Violet Evergarden":{"synopsis":"A certain point in time, in the continent of Telesis. The great war which divided the continent into North and South has ended after four years, and the people are welcoming a new generation. Violet Evergarden, a young girl formerly known as “the weapon”, has left the battlefield to start a new life at CH Postal Service. There, she is deeply moved by the work of “Auto Memories Dolls”, who carry people's thoughts and convert them into words. Violet begins her journey as an Auto Memories Doll, and comes face to face with various people's emotions and differing shapes of love. There are words Violet heard on the battlefield, which she cannot forget. These words were given to her by someone she holds dear, more than anyone else. She does not yet know their meaning but she searches to find it.","genres":["Drama","Fantasy","Slice of Life"],"status":"Concluído","publication":"11/01/2018 — 05/04/2018","format":"Série de TV","length":"13 episódio(s)","moreInfo":"Origem: Light novel · País: JP · Nota média: 85% · Estúdio: Kyoto Animation"},"A Place Further than the Universe":{"synopsis":"Mari Tamaki is in her second year of high school and wants to start something. It's then that she meets Shirase, a girl with few friends who's considered weirdo by the rest of the class and nicknamed \"Antarctic\" since it's all she ever talks about. Unlike her peers, Mari is moved by Shirase's dedication and decides that even though it's unlikely that high school girls will ever go to Antarctica, she's going to try to go with Shirase.","genres":["Adventure","Comedy","Drama"],"status":"Concluído","publication":"02/01/2018 — 27/03/2018","format":"Série de TV","length":"13 episódio(s)","moreInfo":"Origem: Original · País: JP · Nota média: 84% · Estúdio: MADHOUSE"},"The Apothecary Diaries":{"synopsis":"Maomao, a young woman trained in the art of herbal medicine, is forced to work as a lowly servant in the inner palace. Though she yearns for life outside its perfumed halls, she isn’t long for a life of drudgery! Using her wits to break a “curse” afflicting the imperial heirs, Maomao attracts the attentions of the handsome eunuch Jinshi and is promoted to attendant food taster. But Jinshi has other plans for the erstwhile apothecary, and soon Maomao is back to brewing potions and…solving mysteries?!\n\n\n\nNote: Won the Grand Prize in the Printed Manga category at the Tsugi ni Kuru Manga Award 2019.","genres":["Drama","Mystery"],"status":"Em publicação","publication":"25/05/2017 — presente","format":"Mangá","length":"Mangá","moreInfo":"Origem: Light novel · País: JP · Nota média: 85%"},"Bocchi the Rock!":{"synopsis":"Hitori Gotou, “Bocchi-chan,” is a girl who’s so introverted and shy around people that she’d always start her conversations with “Ah...”\n\nDuring her middle school years, she started playing the guitar, wanting to join a band because she thought it could be an opportunity for even someone shy like her to also shine. But because she had no friends, she ended up practicing guitar for six hours every day all by herself. After becoming a skilled guitar player, she uploaded videos of herself playing the guitar to the internet under the name “Guitar Hero” and fantasized about performing at her school’s cultural festival concert. But not only could she not find any bandmates, before she knew it, she was in high school and still wasn’t able to make a single friend!\n\nShe was really close to becoming a shut-in, but one day, Nijika Ijichi, the drummer in Kessoku Band, reached out to her. And…","genres":["Comedy","Music","Slice of Life"],"status":"Concluído","publication":"09/10/2022 — 25/12/2022","format":"Série de TV","length":"12 episódio(s)","moreInfo":"Origem: Mangá · País: JP · Nota média: 87% · Estúdio: CloverWorks"},"Odd Taxi":{"synopsis":"The taxi driver Odokawa lives a very mundane life. He has no family, doesn't really hang out with others, and he's an oddball who is narrow-minded and doesn't talk much. The only people he can call his friends are his doctor, Gouriki and his classmate from high school, Kakihana.\n\nAll of his patrons seem to be slightly odd themselves. The college student who wants the world to notice him online, Kabasawa. A nurse with secrets named Shirakawa. A comedy duo that just can't catch a break named the Homosapiens. A local hoodlum named Dobu. An idol group that's just starting out named Mystery Kiss... All these mundane conversations somehow eventually lead to a girl who's gone missing.","genres":["Drama","Mystery","Psychological","Thriller"],"status":"Concluído","publication":"06/04/2021 — 29/06/2021","format":"Série de TV","length":"13 episódio(s)","moreInfo":"Origem: Original · País: JP · Nota média: 85% · Estúdio: OLM, P.I.C.S."},"Made in Abyss":{"synopsis":"In an age when the corners of the world have been scoured for their secrets, only one place remains unexplored–a massive cave system known as the Abyss. Those who traverse its endless pits and labyrinth-like tunnels are known as Cave Raiders. A young orphan named Riko dreams of following in her mother’s footsteps as a Cave Raider, and when she meets a strange robot when exploring the Abyss, she’s one step closer to achieving her goal!\n\n\n\nNotes:\n\n- Includes the 5-chapter \"How Are You? Somewhere\" side story.\n\n- Nominated for the 11th Manga Taishou Awards (2018).","genres":["Adventure","Drama","Fantasy","Horror","Sci-Fi"],"status":"Em publicação","publication":"20/10/2012 — presente","format":"Mangá","length":"Mangá","moreInfo":"Origem: Original · País: JP · Nota média: 85%"},"Psycho-Pass":{"synopsis":"Justice, and the enforcement of it, has changed. In the 22nd century, Japan enforces the Sibyl System, an objective means of determining the threat level of each citizen by examining their mental state for signs of criminal intent, known as their Psycho-Pass. Inspectors uphold the law by subjugating, often with lethal force, anyone harboring the slightest ill-will; alongside them are Enforcers, jaded Inspectors that have become latent criminals, granted relative freedom in exchange for carrying out the Inspectors' dirty work.\n\nInto this world steps Akane Tsunemori, a young woman with an honest desire to uphold justice. However, as she works alongside veteran Enforcer Shinya Kougami, she soon learns that the Sibyl System's judgments are not as perfect as her fellow Inspectors assume. With everything she has known turned on its head, Akane wrestles with the question of what justice truly…","genres":["Action","Psychological","Sci-Fi","Thriller"],"status":"Concluído","publication":"12/10/2012 — 22/03/2013","format":"Série de TV","length":"22 episódio(s)","moreInfo":"Origem: Original · País: JP · Nota média: 81% · Estúdio: Production I.G"},"Samurai Champloo":{"synopsis":"Let's break it down. Mugen's a reckless sword-slinger with a style that's more b-boy than Shaolin. He's got a nasty streak that makes people want to stick a knife in his throat. Then there's Jin, a deadbeat ronin who speaks softly but carries a big blade. He runs game old-school style, but he can make your blood spray with the quickness. When these roughnecks bring the ruckus, it ain't good for anybody, especially them. Enter Fuu, the ditzy waitress who springs her new friends from a deadly jam. All she wants in return is help solving a riddle from her past. She and the boys are tracking the scent, but there's 99 ways to die between them and the sunflower samurai.","genres":["Action","Adventure","Comedy"],"status":"Concluído","publication":"20/05/2004 — 19/03/2005","format":"Série de TV","length":"26 episódio(s)","moreInfo":"Origem: Original · País: JP · Nota média: 84% · Estúdio: Manglobe"},"Mushishi":{"synopsis":"Neither good nor evil, they are life in its purest form. Vulgar and strange, they have inspired fear in humans since the dawn of time and have, over the ages, come to be known as \"mushi.\" The stories of the Mushi and the people they affect are all linked together by a traveling Mushi-shi, or \"Mushi Master,\" who seeks rare Mushi sightings and uses his shaman-like knowledge of Mushi to help the affected people.\n\nWhat are the Mushi and what do they want?","genres":["Adventure","Fantasy","Mystery","Psychological","Slice of Life","Supernatural"],"status":"Concluído","publication":"23/10/2005 — 19/06/2006","format":"Série de TV","length":"26 episódio(s)","moreInfo":"Origem: Mangá · País: JP · Nota média: 84% · Estúdio: Artland"},"Haikyuu!!":{"synopsis":"Ever since having witnessed the \"Little Giant\" and his astonishing skills on the volleyball court, Shouyou Hinata has been bewitched by the dynamic nature of the sport. Even though his attempt to make his debut as a volleyball regular during a middle school tournament went up in flames, he longs to prove that his less-than-impressive height ceases to be a hindrance in the face of his sheer will and perseverance.\n\nWhen Hinata enrolls in Karasuno High School, the Little Giant's alma mater, he believes that he is one step closer to his goal of becoming a professional volleyball player. Although the school only retains a shadow of its former glory, Hinata's conviction isn't shaken until he learns that Tobio Kageyama—the prodigy who humiliated Hinata's middle school volleyball team in a crushing defeat—is now his teammate.\n\nTo fulfill his desire of leaving a mark on the realm of…","genres":["Sports"],"status":"Concluído","publication":"08/01/2011","format":"One-shot","length":"1 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 71%"},"Kaguya-sama: Love Is War":{"synopsis":"As leaders of their prestigious academy’s student council, Kaguya and Miyuki are the elite of the elite! But it’s lonely at the top… Luckily for them, they’ve fallen in love! There’s just one problem—they both have too much pride to admit it. And so begins the daily scheming to get the object of their affection to confess their romantic feelings first… Love is a war you win by losing.\n\n\n\nNotes: \n\n- The first 10 chapters were published in Monthly Miracle Jump. It switched to Weekly Young Jump starting with Ch. 11, with the chapter count being reset. This entry still includes the first 10 chapters from Miracle Jump.\n\n- Winner of the 65th Shogakukan Manga Award for \"Best General Manga\" category in 2019.","genres":["Comedy","Psychological","Romance","Slice of Life"],"status":"Concluído","publication":"19/05/2015 — 02/11/2022","format":"Mangá","length":"28 volume(s), 281 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 87%"},"Attack on Titan":{"synopsis":"In this post-apocalyptic sci-fi story, humanity has been devastated by the bizarre, giant humanoids known as the Titans. Little is known about where they came from or why they are bent on consuming mankind. Seemingly unintelligent, they have roamed the world for years, killing everyone they see. For the past century, what's left of man has hidden in a giant, three-walled city. People believe their 50-meter-high walls will protect them from the Titans, but the sudden appearance of an immense Titan is about to change everything.\n\n\n\nNote: Includes two extra chapters.","genres":["Action","Drama","Fantasy","Mystery"],"status":"Concluído","publication":"09/09/2009 — 09/04/2021","format":"Mangá","length":"34 volume(s), 141 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 84%"},"Mo Dao Zu Shi (Grandmaster of Demonic Cultivation)":{"synopsis":"Feared and hated for his sinister abilities, Wei Wuxian–the grandmaster of demonic cultivation–was driven to his death when the most powerful clans united to destroy him.\n\nThirteen years later, Wei Wuxian is reborn. Summoned by a young man who sacrificed his soul in a forbidden ritual, Wei Wuxian is now bound to seek vengeance on the stranger’s behalf or risk the destruction of his own soul. But when an evil entity emerges, a familiar face from Wei Wuxian’s past suddenly appears amidst the chaos–Lan Wangji, a powerful cultivator who will help shine a light on the dark truths that surround them.","genres":["Action","Adventure","Comedy","Drama","Mystery","Romance","Supernatural"],"status":"Concluído","publication":"08/12/2017 — 26/10/2022","format":"Mangá","length":"13 volume(s), 259 capítulo(s)","moreInfo":"Origem: Web novel · País: CN · Nota média: 85%"},"Thousand Autumns":{"synopsis":"Yan Wushi, líder de uma seita demoníaca, encontra o jovem mestre taoista Shen Qiao ferido após uma batalha. Apostando que a natureza humana é egoísta, ele o acolhe para testá-lo. A convivência entre os dois se transforma em uma jornada de artes marciais, política e sentimentos em meio ao caos do jianghu.","genres":["Ação","Aventura","Drama","Fantasia","Romance"],"status":"Concluído","publication":"2015","format":"Novel","length":"Novel completa (web novel)","moreInfo":"Origem: Web novel · País: CN · Autora: Meng Xi Shi"},"Guardian: Zhen Hun":{"synopsis":"Zhao Yunlan, chefe de uma unidade especial que lida com casos sobrenaturais, cruza o caminho do reservado professor Shen Wei. Juntos, investigam incidentes ligados ao mundo espiritual e a um passado antigo que os conecta.","genres":["Ação","Mistério","Sobrenatural","Drama","Romance"],"status":"Concluído","publication":"2012 — 2013","format":"Novel","length":"Novel completa (web novel)","moreInfo":"Origem: Web novel · País: CN · Autora: Priest"},"Little Mushroom":{"synopsis":"Decades have passed since the Earth's magnetic poles disappeared, changing the balance forever. As the last remnants of humanity huddle in their bases, the remaining lifeforms have mutated into so-called xenogens and taken over the outside world.\n\nIn the midst of this war for life or death, a sentient mushroom lived his little life in the forest. That is, until humans came and took something precious from him — his spore. With his life's purpose gone, the young xenogen is ready to risk his life to reclaim it. So, donning a dead boy's face and calling himself An Zhe, the little mushroom makes an attempt to infiltrate a human base.\n\nTo get inside, he must first get past the Supreme Judge Lu Feng, whose job it is to detect and kill any mutants who try to sneak through the gate. It is said that nothing can escape his cold sight, which is now locked on An Zhe...\n\n\n\nNote: Silver Award winner…","genres":["Drama","Romance","Sci-Fi"],"status":"Em hiato","publication":"17/08/2023","format":"Mangá","length":"Mangá","moreInfo":"Origem: Web novel · País: CN · Nota média: 85%"},"The Scum Villain’s Self-Saving System":{"synopsis":"Shen Yuan morre e reencarna como Shen Qingqiu, o vilão escroque de um romance xianxia que ele odiava. Para evitar o destino trágico do personagem, ele tenta mudar a história, mas suas ações acabam aproximando-o do protagonista Luo Binghe.","genres":["Comédia","Fantasia","Ação","Romance"],"status":"Concluído","publication":"2014 — 2015","format":"Novel","length":"Novel completa (web novel)","moreInfo":"Origem: Web novel · País: CN · Autora: Mo Xiang Tong Xiu"},"Golden Terrace":{"synopsis":"Em meio a intrigas políticas e disputas de poder na corte imperial, dois homens de posições diferentes se veem ligados por alianças, ambição e sentimentos que desafiam o dever.","genres":["Drama","Histórico","Romance","Política"],"status":"Concluído","publication":"—","format":"Novel","length":"Novel (danmei)","moreInfo":"Origem: Web novel · País: CN · Autora: Cang Wu Bin Bai"},"The Earth Is Online":{"synopsis":"Tang Mo acorda em um mundo onde a Terra virou um jogo mortal de regras misteriosas. Para sobreviver, ele precisa resolver desafios absurdos e perigosos ao lado do enigmático Fu Wenduo.","genres":["Mistério","Sobrenatural","Suspense","Romance"],"status":"Concluído","publication":"2017","format":"Novel","length":"Novel completa (web novel)","moreInfo":"Origem: Web novel · País: CN · Autora: Mo Chen Huan"},"Given":{"synopsis":"Ritsuka Uenoyama is bored with it all—with school, with his basketball club, and even with his one true passion: playing guitar. That is, until the day he finds his favorite hidden napping spot occupied by a strange boy cradling a broken-stringed guitar. At first, Uenoyama is nonplussed by Mafuyu Sato and his slightly odd behavior, but when, on a whim, he asks Mafuyu to sing, the power of that song pierces him to the core.","genres":["Drama","Music","Romance","Slice of Life"],"status":"Concluído","publication":"30/04/2013 — 30/03/2023","format":"Mangá","length":"9 volume(s), 51 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 84%"},"Sasaki e Miyano":{"synopsis":"Miyano spends his days peacefully reading Boys' Love comics and worrying about how girly his face is-until a chance encounter leads to a scuffle with his senior Sasaki. Intrigued by his feisty junior Miyano, delinquent Sasaki uses every opportunity he can to get closer...","genres":["Comedy","Romance","Slice of Life"],"status":"Em publicação","publication":"26/02/2016 — presente","format":"Mangá","length":"Mangá","moreInfo":"Origem: Original · País: JP · Nota média: 84%"},"The Disabled Tyrant’s Beloved Pet Fish":{"synopsis":"Li Yu transmigra para um romance como um peixe carpa no tanque do tirano do reino. Tentando sobreviver, ele acaba chamando a atenção do príncipe doente e temido, mudando o rumo da história com humor e afeto.","genres":["Comédia","Fantasia","Romance","Histórico"],"status":"Concluído","publication":"2019","format":"Novel","length":"Novel completa (web novel)","moreInfo":"Origem: Web novel · País: CN · Autora: Xue Shan Fei Hu"},"Cherry Magic!":{"synopsis":"Adachi, a thirty-year-old virgin, has developed the power to read people's minds by touching them. After a brush with his very handsome colleague, Adachi realizes the guy has a raging crush on none other than Adachi himself!\n\n\n\nNote: Originally published on Twitter and collated by Square Enix for print release.","genres":["Comedy","Romance","Slice of Life","Supernatural"],"status":"Em publicação","publication":"26/01/2018 — presente","format":"Mangá","length":"17 volume(s)","moreInfo":"Origem: Original · País: JP · Nota média: 80%"},"Doukyusei (Classmates)":{"synopsis":"In this emotional continuation of classmates, Rihito Sajou and Hikaru “Beyan” Kusakabe deepen their relationship and mature along with it. As could be imagined, Kusakabe’s free-spirit ways clashes with Sajou’s dedication to propriety. Their relationship’s in for a bumpy ride as graduation grows near and the boys come face to face with reality; what happens to them after graduation?","genres":["Comedy","Drama","Romance","Slice of Life"],"status":"Concluído","publication":"01/10/2007 — 01/08/2009","format":"Mangá","length":"2 volume(s), 16 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 83%"},"Twilight Out of Focus":{"synopsis":"Film enthusiast Mao Tsuchiya and his lone wolf roommate Hisashi Otomo make three promises:\n\n(1) That Mao will never tell anyone that Hisashi is gay and has a boyfriend,\n\n(2) That Hisashi will never approach Mao \"in that way,\" and\n\n(3) That they’ll respect each other's \"private time.\"\n\nThe second-years' ground rules should ensure a peaceful life together in their dorm, but reality is never as simple as it seems in the movies, and some things are not so easily promised...","genres":["Romance"],"status":"Concluído","publication":"05/06/2018 — 05/05/2019","format":"Mangá","length":"1 volume(s), 8 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 76%"},"Heaven Official’s Blessing (Tian Guan Ci Fu)":{"synopsis":"800 years ago, Xie Lian was a pure-blooded and noble Crown Prince, a well-regarded child of Heaven with unlimited potential. But who knew that, after he ascended and became a god with tens of thousands of worshippers, his fate would take such a sharp downhill turn? He was demoted again and again, and fell to rock bottom. 800 years later, Xie Lian ascended again, but this time, without worshippers or and without incense. One day, after returning from collecting scraps, he took a mysterious young man home. And this young man was the Ghost King that made others pale in fear whenever discussed—Hua Cheng.","genres":["Adventure","Drama","Fantasy","Romance"],"status":"Em hiato","publication":"19/10/2019","format":"Mangá","length":"Mangá","moreInfo":"Origem: Web novel · País: CN · Nota média: 87%"},"I Cannot Reach You":{"synopsis":"No matter how much time we spend together, I’ll never become special to you.\n\nChildhood best friends. Two halves of a whole. The cool, smart one who’s good at almost everything, and his average, dorky friend who struggles to do anything right­—Yamato and Kakeru. Always by the other’s side, but not together in the way they truly want to be. No matter how hard they try, their hearts cannot reach each other…\n\n\n\nNote: Nominated for the Tsugimanga 2020 Award in the Web Manga Category.","genres":["Comedy","Romance","Slice of Life"],"status":"Em publicação","publication":"23/11/2018 — presente","format":"Mangá","length":"Mangá","moreInfo":"Origem: Original · País: JP · Nota média: 77%"},"Stars of Chaos (Sha Po Lang)":{"synopsis":"Em uma era de guerra e invenções steampunk, o jovem Chang Geng e o general Gu Yun se reencontram em meio a conspirações que ameaçam o império. Juntos enfrentam batalhas, política e segredos do passado.","genres":["Ação","Aventura","Drama","Histórico","Romance"],"status":"Concluído","publication":"2015 — 2016","format":"Novel","length":"Novel completa (web novel)","moreInfo":"Origem: Web novel · País: CN · Autora: Priest"},"The Two Lions":{"synopsis":"Opposites attract in this friends-to-lovers Boy's love tale!\n\nTo escape his reputation as a misunderstood loner, Leo attends a university far from home. His attempts at making friends aren't going so well until he meets someone who recognizes him—friendly and laidback Junpei, who went to the same high school as he did. Can Leo break out of his shell and navigate his new friendship as it grows into something more?","genres":["Romance","Slice of Life"],"status":"Concluído","publication":"22/09/2017 — 22/02/2019","format":"Mangá","length":"1 volume(s), 8 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 75%"},"Our Dining Table":{"synopsis":"Eating around other people is a struggle for salaryman Yutaka, despite his talent for cooking. All that changes when he meets Minoru and Tane—two brothers, many years apart in age—who ask him to teach them how to make his delicious food! Yutaka soon finds himself having a change of heart as he looks forward to the meals they share together.","genres":["Romance","Slice of Life"],"status":"Concluído","publication":"21/11/2015 — 21/01/2017","format":"Mangá","length":"1 volume(s), 8 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 81%"},"Seven Days":{"synopsis":"It is rumored that Touji Seryou, one of the most popular boys at school, will go out with anyone who asks him out on a Monday morning... But on this particular Monday morning, the first person he meets at the school gate is no other than Yuzuru Shino, Seryou's sempai at the archery club...\n\nOn a whim, and well-aware of Seryou's reputation, Shino asks Seryou to go out with him... Thinking that it will be treated as a joke, (they're both guys after all) imagine Shino's surprise when Seryou takes him up on the offer! There is a catch, though... While Seryou will go out with the first person who asks him out on a Monday morning, the other side of the coin is that by the end of the week, he will break up with that person...\n\nIn essence, Seryou is a lover with a one-week expiration date... but will Shino prove to be the exception to that rule?","genres":["Romance","Slice of Life"],"status":"Concluído","publication":"01/09/2007 — 01/06/2009","format":"Mangá","length":"2 volume(s), 14 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 75%"},"Blue Sky Complex":{"synopsis":"Narasaki always wished he had a quiet space to study in, so it should be a blessing in disguise that he gets roped into helping at the library reception desk, right? It doesn't seem like such a great place when the other guy there happens to be a well-known troublemaker...but could this very unlikely duo find something even more unlikely in each other?","genres":["Drama","Romance","Slice of Life"],"status":"Em publicação","publication":"25/09/2013 — presente","format":"Mangá","length":"Mangá","moreInfo":"Origem: Original · País: JP · Nota média: 79%"},"The Night Beyond the Tricornered Window":{"synopsis":"Shy bookstore clerk Kosuke Mikado has the ability to see ghosts and spirits, an ability he wishes he didn't have, since what he sees usually terrifies him. Rihito Hiyakawa, an exorcist whose supernatural powers are as strong as his social graces are weak, doesn't seem to fear anything, mortal or otherwise. When this odd couple gets together to solve the bizarre cases that come their way, their work methods may not be entirely safe for work!\n \n \n\n\nNote: Includes 10 extra chapters.","genres":["Comedy","Drama","Mystery","Slice of Life","Supernatural"],"status":"Concluído","publication":"07/03/2013 — 07/12/2020","format":"Mangá","length":"10 volume(s), 67 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 77%"},"No. 6":{"synopsis":"For Shion, an elite student in the technologically sophisticated city No. 6, life is carefully choreographed. School, study, and the occasional visit with his friend and classmate Safu. One fateful day, however, he takes a misstep, sheltering an injured boy his age from a typhoon. Known only as Rat, this boy is a VC—a fugitive living outside the computerized tapestry of city control—and helping him will throw Shion’s life into chaos and start him down a path to discovering the appalling secrets behind the superficial perfection of No. 6.","genres":["Action","Drama","Mystery","Sci-Fi"],"status":"Concluído","publication":"28/01/2011 — 28/11/2013","format":"Mangá","length":"9 volume(s), 35 capítulo(s)","moreInfo":"Origem: Novel · País: JP · Nota média: 79%"},"The Summer Hikaru Died":{"synopsis":"The bond between Yoshiki and Hikaru is a welcome escape from their isolated village. But one day when the two boys meet up, Yoshiki can immediately tell something is off. Though the person standing before him looks and acts exactly like Hikaru, Yoshiki knows that his friend is…gone. Someone—no, something has taken Hikaru’s place. And with so many eerie incidents happening in town lately, Yoshiki is becoming increasingly conflicted. Although things will never be as they once were, he would prefer this Hikaru to no Hikaru at all.","genres":["Horror","Mystery","Psychological","Supernatural","Thriller"],"status":"Em publicação","publication":"04/12/2023 — 25/01/2027","format":"Novel","length":"3 volume(s)","moreInfo":"Origem: Mangá · País: JP · Nota média: 76%"},"The Promised Neverland":{"synopsis":"Emma, Norman and Ray are the brightest kids at the Grace Field House orphanage. And under the care of the woman they refer to as “Mom,” all the kids have enjoyed a comfortable life. Good food, clean clothes and the perfect environment to learn—what more could an orphan ask for? One day, though, Emma and Norman uncover the dark truth of the outside world they are forbidden from seeing.\n\n\n\nNote: Nominated to the 22nd, 23rd, and 25th Annual Tezuka Osamu Cultural Prize.","genres":["Drama","Fantasy","Horror","Mystery","Psychological","Thriller"],"status":"Concluído","publication":"01/08/2016 — 15/06/2020","format":"Mangá","length":"20 volume(s), 181 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 79%"},"Slam Dunk":{"synopsis":"Hanamichi Sakuragi's got no game with girls--none at all! It doesn't help that he's known for throwing down at a moment's notice and always coming out on top. A hopeless bruiser, he's been rejected by 50 girls in a row! All that changes when he meets the girl of his dreams, Haruko, and she's actually not afraid of him! When she introduces him to the game of basketball, his life is changed forever...","genres":["Comedy","Drama","Sports"],"status":"Concluído","publication":"18/09/1990 — 04/06/1996","format":"Mangá","length":"31 volume(s), 276 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 90%"},"Horimiya":{"synopsis":"At school, Kyouko Hori is known for being smart, attractive, and popular. On the other hand, her classmate, the boring, gloomy Izumi Miyamura tends to get painted as a \"loser fanboy.\" But when a liberally pierced and tattooed (not to mention downright gorgeous) Miyamura appears unexpectedly on the doorstep of secretly plain-Jane homebody Hori, these two similarly dissimilar teenagers discover that there are multiple sides to every story...and person!\n\n\n\nNotes:\n\n- Includes 20 extra chapters.\n\n- The 17th volume was released on July 18, 2023, two years after the series' original ending. This new volume included 10 additional chapters.","genres":["Comedy","Romance","Slice of Life"],"status":"Concluído","publication":"18/10/2011 — 18/07/2023","format":"Mangá","length":"17 volume(s), 152 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 82%"},"Ao Haru Ride":{"synopsis":"Futaba Yoshioka thought all boys were loud and obnoxious until she met Kou Tanaka in junior high. But as soon as she realized she really liked him, he had already moved away because of family issues. Now, in high school, Kou has reappeared, but is he still the same boy she fell in love with?\n\n\n\nNote: Includes two extra chapters and two one-shots.","genres":["Comedy","Drama","Romance","Slice of Life"],"status":"Concluído","publication":"13/01/2011 — 13/02/2015","format":"Mangá","length":"13 volume(s), 53 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 79%"},"A Sign of Affection":{"synopsis":"Yuki is a typical college student, whose world revolves around her friends, social media, and the latest sales. But when a chance encounter on a train leads to her meeting friend-of-a-friend and fellow student Itsuomi-san, her world starts to widen. But even though Itsuomi-kun can speak three languages, sign language isn’t one of them. Can the two learn to communicate the budding feelings between them?\n\n\n\nNotes:\n\n- Ranked 17th place for the Tsugimanga Award in the Print Manga Category in 2020.\n\n- Nominated for the 45th and 46th Kodansha Manga Award in the Shoujo Category in 2021 and 2022.\n\n- Nominated for the 68th Shogakukan Manga Award in the Shoujo Category","genres":["Romance","Slice of Life"],"status":"Em publicação","publication":"24/07/2019 — presente","format":"Mangá","length":"Mangá","moreInfo":"Origem: Original · País: JP · Nota média: 83%"},"The Stranger by the Shore":{"synopsis":"After coming out to his parents, aspiring novelist Shun Hashimoto has no one to turn to, until the day he meets high schooler Mio Chibana on the beach. The two instantly click—just before Mio has to leave for the mainland. Now three years later, Mio returns with a confession. But after all this time, will Shun feel the same?","genres":["Drama","Romance","Slice of Life"],"status":"Concluído","publication":"11/09/2020","format":"Filme","length":"1 episódio(s)","moreInfo":"Origem: Mangá · País: JP · Nota média: 77% · Estúdio: Studio Hibari"},"My Dress-Up Darling":{"synopsis":"Traumatized by a childhood incident with a friend who took exception to his love of traditional dolls, doll-artisan hopeful Gojou Wakana passes his days as a loner, finding solace in the home ec room at his high school. To Wakana, people like beautiful Kitagawa Marin, a trendy girl who's always surrounded by a throng of friends, is practically an alien from another world. But when cheerful Marin--never one to be shy--spots Wakana sewing away one day after school, she barges in with the aim of roping her quiet classmate into her secret hobby: cosplay! Will Wakana's wounded heart be able to handle the invasion from this sexy alien?! \n\n\n\nNote: Includes four extra chapters.","genres":["Comedy","Ecchi","Romance","Slice of Life"],"status":"Concluído","publication":"19/01/2018 — 04/07/2025","format":"Mangá","length":"15 volume(s), 119 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 79%"},"Wotakoi: Love Is Hard for Otaku":{"synopsis":"Narumi Momose has had it rough: every boyfriend she’s had dumped her once they found out she was an otaku, so she’s gone to great lengths to hide it. When a chance meeting at her new job with childhood friend, fellow otaku, and now coworker Hirotaka Nifuji almost gets her secret outed at work, she comes up with a plan to make sure he never speaks up. But he comes up with a counter-proposal: why doesn’t she just date him instead? In love, there are no save points.\n\n\n\nNotes:\n\n- Includes 29 extra chapters.\n\n- The English edition combines 2 Japanese volumes into one each (so e.g. the first two Japanese volumes are combined into 1 English volume).","genres":["Comedy","Romance","Slice of Life"],"status":"Concluído","publication":"17/04/2014 — 16/07/2021","format":"Mangá","length":"11 volume(s), 115 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 82%"},"Restart After Coming Back Home":{"synopsis":"Hot-headed Kozuka Mitsuomi left his home in the country to try to lead a sophisticated life in Tokyo. Unfortunately, at age 25, he returns home in disgrace, having been fired from his job. As he tries to rediscover himself in the rural area he once called home, he meets Kumai Yamato, a man about his age who was adopted into his community while Mitsuomi was away. The sweet and even-tempered Yamato is hiding his own pain, and as the two men connect, they start a journey together.","genres":["Romance","Slice of Life"],"status":"Concluído","publication":"22/12/2016 — 29/08/2018","format":"Mangá","length":"1 volume(s), 7 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 78%"},"Nana":{"synopsis":"Nana Komatsu is a young woman who's endured an unending string of boyfriend problems. Moving to Tokyo, she's hoping to take control of her life and put all those messy misadventures behind her. She's looking for love and she's hoping to find it in the big city.\n\nNana Osaki, on the other hand, is cool, confident and focused. She swaggers into town and proceeds to kick down the doors to Tokyo's underground punk scene. She's got a dream and won't give up until she becomes Japan's No. 1 rock'n'roll superstar.\n\nThis is the story of two 20-year-old women who share the same name. Even though they come from completely different backgrounds, they somehow meet and become best friends. The world of Nana is a world exploding with sex, music, fashion, gossip and all-night parties.\n\n\n\nNote: Winner of the 48th Shogakukan Manga Award in the Shoujo Category in 2002.","genres":["Drama","Music","Romance","Slice of Life"],"status":"Em hiato","publication":"15/05/2000","format":"Mangá","length":"Mangá","moreInfo":"Origem: Original · País: JP · Nota média: 88%"},"Yona of the Dawn":{"synopsis":"Since Yona is the only princess of a grand kingdom, she has been raised with great care by her doting father and protected by her childhood friend/guard Hak and others. However, her fate changes on her 16th birthday, when her beloved cousin Soo-won murders her father to claim the throne. She flees the castle to Hak's hometown and begins her new life.","genres":["Action","Adventure","Comedy","Drama","Fantasy","Romance"],"status":"Concluído","publication":"07/10/2014 — 24/03/2015","format":"Série de TV","length":"24 episódio(s)","moreInfo":"Origem: Mangá · País: JP · Nota média: 79% · Estúdio: Studio Pierrot"},"Skip and Loafer":{"synopsis":"Excellent student Iwakura Mitsumi has always dreamt about leaving her small town, going to a prestigious university, and making positive change in the world. But she’s so focused on reaching her goals that she’s not prepared for the very different (and overwhelming) city life that awaits her in a Tokyo high school. Luckily, she makes fast friends with Shima Sousuke, a handsome classmate who’s as laid-back as she is over-prepared. Can this naive country girl make it big in Tokyo with Sousuke by her side? \n\n\n\nNotes:\n\n- Nominated for the 2020 Manga Taisho Award.\n\n- Winner of the Best General Manga category at the 47th Kodansha Manga Award in 2023.","genres":["Comedy","Romance","Slice of Life"],"status":"Em publicação","publication":"25/08/2018 — presente","format":"Mangá","length":"Mangá","moreInfo":"Origem: Original · País: JP · Nota média: 86%"},"Go for It, Nakamura-kun!!":{"synopsis":"Nakamura is a shy boy who falls in love at first sight with one of his classmates–his dreamy high school classmate, Hirose. But there's a problem: they haven't met yet. And Nakamura is a total klutz who might bungle things before they even begin!","genres":["Comedy","Slice of Life"],"status":"Concluído","publication":"27/12/2014 — 27/08/2016","format":"Mangá","length":"1 volume(s), 11 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 76%"},"Oshi no Ko":{"synopsis":"Gorou is a gynecologist and idol fan who’s in shock after his favorite star, Ai, announces an impromptu hiatus. Little does Gorou realize that he’s about to forge a bond with her that defies all common sense! Lies are an idol’s weapon! \n\n\n\nNotes:\n\n- Nominated for the 14th and 15th Manga Taisho, the 26th Tezuka Osamu Cultural Prize, the 67th Shogakukan Manga Award in the general category and the 46th Kodansha Manga Award.\n\n- Winner of the 7th Next Manga Award in the print category.\n\n- Includes \"[Oshi no Ko]: interlude\" and one extra chapter.","genres":["Drama","Mystery","Psychological","Supernatural"],"status":"Concluído","publication":"23/04/2020 — 14/11/2024","format":"Mangá","length":"16 volume(s), 171 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 77%"},"One-Punch Man":{"synopsis":"In this new action-comedy, everything about a young man named Saitama screams \"AVERAGE,&rdquo; from his lifeless expression, to his bald head, to his unimpressive physique. However, this average-looking fellow doesn't have your average problem... He's actually a superhero that's looking for tough opponents! The problem is, every time he finds a promising candidate he beats the snot out of them in one punch. Can Saitama finally find an evil villain strong enough to challenge him? Follow Saitama through his hilarious romps as he searches for new bad guys to challenge!","genres":["Action","Comedy","Sci-Fi","Supernatural"],"status":"Em publicação","publication":"14/06/2012 — presente","format":"Mangá","length":"Mangá","moreInfo":"Origem: Original · País: JP · Nota média: 84%"},"Dr. Stone":{"synopsis":"One fateful day, all of humanity was petrified by a blinding flash of light. After several millennia, high schooler Taiju awakens and finds himself lost in a world of statues. However, he’s not alone! His science-loving friend Senku’s been up and running for a few months and he's got a grand plan in mind—to kickstart civilization with the power of science!\n\n\n\nNote: Shueisha published its 27th volume on April 4, 2024. This volume contains the one-shot Dr. STONE: TERRAFORMING and the mini-series Dr. STONE 4D SCIENCE.","genres":["Action","Adventure","Comedy","Sci-Fi"],"status":"Concluído","publication":"06/03/2017 — 04/04/2024","format":"Mangá","length":"27 volume(s), 236 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 81%"},"Mushoku Tensei":{"synopsis":"Kicked out by his family and wandering the streets, an unemployed 34-year-old shut-in thinks he’s hit rock-bottom—just as he’s hit and killed by a speeding truck! Awakening to find himself reborn as an infant in a world of swords and sorcery, but with the memories of his first life intact, Rudeus Greyrat is determined not to repeat his past mistakes. He’s going to make the most of this reincarnation as he sets off on the adventure of a second lifetime!","genres":["Adventure","Drama","Ecchi","Fantasy"],"status":"Concluído","publication":"23/01/2014 — 25/11/2022","format":"Novel","length":"26 volume(s), 334 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 85%"},"Kingdom":{"synopsis":"Xin is a war orphan in a poor village in the kingdom of Qin. He has big dreams of becoming a great general, and when his best friend’s life is cut short by political machinations, Xin sets off to find a deposed ruler and help restore his place on the throne, while working his way up through the ranks of the Qin kingdom’s army to do what no one has ever done before—unify China.","genres":["Action","Drama"],"status":"Em publicação","publication":"26/01/2006 — presente","format":"Mangá","length":"Mangá","moreInfo":"Origem: Original · País: JP · Nota média: 89%"},"Vagabond":{"synopsis":"At seventeen years of age, Miyamoto Musashi--still known by his childhood name, Shinmen Takezo--was a wild young brute just setting out along the way of the sword.\n\nIn the aftermath of the epic Battle of Sekigahara, Takezo finds himself a fugitive survivor on the losing side of the war. Takezo's vicious nature has made him an outcast even in his own village, and he is hunted down like an animal. At this crucial crossroads in Takezo's life, an eccentric monk and a childhood friend are the only ones who can help him find his way.","genres":["Action","Adventure","Drama"],"status":"Em hiato","publication":"03/09/1998","format":"Mangá","length":"Mangá","moreInfo":"Origem: Novel · País: JP · Nota média: 91%"},"Re:Zero":{"synopsis":"Subaru Natsuki was just trying to get to the convenience store but wound up summoned to another world. He encounters the usual things--life-threatening situations, silver haired beauties, cat fairies--you know, normal stuff. All that would be bad enough, but he's also gained the most inconvenient magical ability of all--time travel, but he's got to die to use it. How do you repay someone who saved your life when all you can do is die?","genres":["Action","Adventure","Drama","Fantasy","Mystery","Psychological","Romance","Thriller"],"status":"Em publicação","publication":"24/01/2014 — presente","format":"Novel","length":"Novel","moreInfo":"Origem: Original · País: JP · Nota média: 88%"},"Overlord":{"synopsis":"What do you do when your favorite game shuts down? Momonga decided to stay logged in right up until the very end. But when the servers go dark, he finds himself transported into the game world--and he's been transformed into his skeletal avatar from the game, awesome magical powers included! But what if he's the villain of his own story?","genres":["Action","Adventure","Comedy","Fantasy","Supernatural"],"status":"Concluído","publication":"26/11/2014 — 26/05/2023","format":"Mangá","length":"19 volume(s), 83 capítulo(s)","moreInfo":"Origem: Light novel · País: JP · Nota média: 77%"},"Classroom of the Elite":{"synopsis":"Students of the prestigious Tokyo Metropolitan Advanced Nurturing High School are given remarkable freedom—if they can win, barter, or save enough points to work their way up the ranks! Ayanokoji Kiyotaka has landed at the bottom in the scorned Class D, where he meets Horikita Suzune, who’s determined to rise up the ladder to Class A. Can they beat the system in a school where cutthroat competition is the name of the game?\n\n\n\nIncludes Volumes: 4.5, 7.5, 11.5\n\nIncluded Chapters: 14 Prologues, 13 Epilogues, 1 Extra","genres":["Drama","Psychological","Slice of Life","Thriller"],"status":"Concluído","publication":"25/05/2015 — 25/09/2019","format":"Novel","length":"14 volume(s), 110 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 84%"},"No Game No Life":{"synopsis":"NOW, LET’S BEGIN OUR GAME!\n\nSocial-phobic Sora and shut-in Shiro form a genius gamer sibling duo. The two find the world to be a lousy game…until someone claiming to be God transports them to a world where everything is decided by games!\n\nWill these two failures at life become the saviors of a strange, new world?","genres":["Adventure","Comedy","Ecchi","Fantasy","Supernatural"],"status":"Cancelado","publication":"27/01/2013 — 27/02/2018","format":"Mangá","length":"2 volume(s), 11 capítulo(s)","moreInfo":"Origem: Light novel · País: JP · Nota média: 73%"},"Ascendance of a Bookworm":{"synopsis":"Part 2 of Honzuki no Gekokujou.\n\nWith her baptism ceremony complete, Myne begins work in the temple as an apprentice shrine maiden. Awaiting within is what she always wanted: a room full of books! But her new life isn't quite the dream she was hoping for; she's surrounded by nobles who scorn her commoner origins, and even her own servants are causing her trouble. On top of that, she has to constantly battle the weakness of her own body. But with her love for books burning in her heart, she gives her all to her new apprentice duties. Thus begins part two of this bibliofantasy!\n\n\n\nNote: This entry covers 95 chapters of the webnovel (chapter 078 - 172).","genres":["Fantasy","Slice of Life"],"status":"Concluído","publication":"25/09/2015 — 10/06/2016","format":"Novel","length":"4 volume(s), 105 capítulo(s)","moreInfo":"Origem: Original · País: JP · Nota média: 87%"},"Spice and Wolf":{"synopsis":"With his carthorse as his only companion, the young merchant Kraft Lawrence slowly wends his way through dusty back roads in search of profitable trade. But this monotony screeches to a halt when, one night, he encounters a harvest goddess in the guise of a beautiful young girl&hellip;with wolf ears and a tail! Longing for the northern lands of her birth, Holo the Wisewolf joins Lawrence as he follows the ebb and flow of trade through the countryside. And when the two come across a compelling but suspicious opportunity for profit, will Lawrence with his mercantile chops and Holo with her ancient instincts be able to separate the truth from the lies &mdash; and make some coin while they&rsquo;re at it?!","genres":["Adventure","Drama","Fantasy","Romance","Supernatural"],"status":"Concluído","publication":"27/09/2007 — 27/12/2017","format":"Mangá","length":"16 volume(s), 108 capítulo(s)","moreInfo":"Origem: Light novel · País: JP · Nota média: 83%"},"The Rising of the Shield Hero":{"synopsis":"Naofumi Iwatani, an uncharismatic Otaku who spends his days on games and manga, suddenly finds himself summoned to a parallel universe! He discovers he is one of four heroes equipped with legendary weapons and tasked with saving the world from its prophesied destruction. As the Shield Hero, the weakest of the heroes, all is not as it seems. Naofumi is soon alone, penniless, and betrayed. With no one to turn to, and nowhere to run, he is left with only his shield. Now, Naofumi must rise to become the legendary Shield Hero and save the world!","genres":["Action","Adventure","Fantasy"],"status":"Em publicação","publication":"05/02/2014 — presente","format":"Mangá","length":"Mangá","moreInfo":"Origem: Light novel · País: JP · Nota média: 71%"}};
async function loadFeaturedCatalog(){
  featuredLoaded=true;
  const curated=[["Frieren e a Jornada para o Além","Kanehito Yamada","Mangá","Fantasia"],["Dandadan","Yukinobu Tatsu","Mangá","Ação e comédia"],["Sakamoto Days","Yuto Suzuki","Mangá","Ação e comédia"],["Blue Lock","Muneyuki Kaneshiro","Mangá","Esportes"],["Spy x Family","Tatsuya Endo","Mangá","Comédia"],["Kaiju No. 8","Naoya Matsumoto","Mangá","Ação"],["Chainsaw Man","Tatsuki Fujimoto","Mangá","Ação"],["Jujutsu Kaisen","Gege Akutami","Mangá","Ação"],["Tokyo Ghoul","Sui Ishida","Mangá","Terror e fantasia"],["Monster","Naoki Urasawa","Mangá","Suspense"],["One Piece","Eiichiro Oda","Mangá","Aventura"],["Naruto","Masashi Kishimoto","Mangá","Aventura"],["Berserk","Kentaro Miura","Mangá","Fantasia sombria"],["Akira","Katsuhiro Otomo","Mangá","Ficção científica"],["Fumando Atrás do Supermercado com Você","Jinushi","Mangá","Slice of life e romance"],["Ten Count","Rihito Takarai","Mangá","BL — Boys' Love","BL — Boys' Love"],["Hitorijime My Hero","Memeco Arii","Mangá","BL — Boys' Love","BL — Boys' Love"],["Sekaiichi Hatsukoi","Shungiku Nakamura","Mangá","BL — Boys' Love","BL — Boys' Love"],["Junjou Romantica","Shungiku Nakamura","Mangá","BL — Boys' Love","BL — Boys' Love"],["Love Stage!!","Eiki Eiki e Taishi Zaou","Mangá","BL — Boys' Love","BL — Boys' Love"],["Yuri!!! on Ice","Sayo Yamamoto / MAPPA","Anime","Esportes, drama","Animes para descobrir"],["Haru wo Daiteita","Youka Nitta","Mangá","BL — Boys' Love","BL — Boys' Love"],["Hana no Miyako de","Rihito Takarai","Mangá","BL — Boys' Love","BL — Boys' Love"],["Escape Journey","Ogeretsu Tanaka","Mangá","BL — Boys' Love","BL — Boys' Love"],["Pink Heart Jam","Shikke","Mangá","BL — Boys' Love","BL — Boys' Love"],["Therapy Game","Meguru Hinohara","Mangá","BL — Boys' Love","BL — Boys' Love"],["The Yakuza’s Bias","Teki Yatsuda","Mangá","BL — Boys' Love","BL — Boys' Love"],["Fangs","Billy Balibally","Mangá","BL — Boys' Love","BL — Boys' Love"],["Coyote","Ranmaru Zariya","Mangá","BL — Boys' Love","BL — Boys' Love"],["Twittering Birds Never Fly","Kou Yoneda","Mangá","BL — Boys' Love","BL — Boys' Love"],["The Cornered Mouse Dreams of Cheese","Setona Mizushiro","Mangá","BL — Boys' Love","BL — Boys' Love"],["Dakaichi","Hashigo Sakurabi","Mangá","BL — Boys' Love","BL — Boys' Love"],["Ameiro Paradox","Isaku Natsume","Mangá","BL — Boys' Love","BL — Boys' Love"],["Hidamari ga Kikoeru","Yuki Fumino","Mangá","BL — Boys' Love","BL — Boys' Love"],["Megumi to Tsugumi","Mitsuru Si","Mangá","GL / Romance","Mangás para descobrir"],["Kieta Hatsukoi (My Love Mix-Up!)","Wataru Hinekure e Aruko","Mangá","Romance e comédia","Mangás para descobrir"],["The End of the World, With You","Maki Marukido","Mangá","BL — Boys' Love","BL — Boys' Love"],["The Other World's Books Depend on the Bean Counter","Kazuki Irodori","Mangá","BL — Boys' Love","BL — Boys' Love"],["Kiss Me, Liar","ZIG","Mangá","BL — Boys' Love","BL — Boys' Love"],["Our Not-So-Lonely Planet Travel Guide","Mone Sorai","Mangá","BL — Boys' Love","BL — Boys' Love"],["Dorohedoro","Q Hayashida","Mangá","Mangá para descobrir"],["Golden Kamuy","Satoru Noda","Mangá","Mangá para descobrir"],["Real","Takehiko Inoue","Mangá","Mangá para descobrir"],["The Climber","Shinichi Sakamoto","Mangá","Mangá para descobrir"],["Land of the Lustrous","Haruko Ichikawa","Mangá","Mangá para descobrir"],["Witch Hat Atelier","Kamome Shirahama","Mangá","Mangá para descobrir"],["Delicious in Dungeon","Ryoko Kui","Mangá","Mangá para descobrir"],["The Ancient Magus' Bride","Kore Yamazaki","Mangá","Mangá para descobrir"],["Blue Period","Tsubasa Yamaguchi","Mangá","Mangá para descobrir"],["Fire Punch","Tatsuki Fujimoto","Mangá","Mangá para descobrir"],["Ajin: Demi-Human","Gamon Sakurai","Mangá","Mangá para descobrir"],["The Girl from the Other Side","Nagabe","Mangá","Mangá para descobrir"],["Yotsuba&!","Kiyohiko Azuma","Mangá","Mangá para descobrir"],["Barakamon","Satsuki Yoshino","Mangá","Mangá para descobrir"],["The Case Study of Vanitas","Jun Mochizuki","Mangá","Mangá para descobrir"],["Black Clover","Yuki Tabata","Mangá","Mangá para descobrir"],["World Trigger","Daisuke Ashihara","Mangá","Mangá para descobrir"],["Eyeshield 21","Riichiro Inagaki","Mangá","Mangá para descobrir"],["Initial D","Shuichi Shigeno","Mangá","Mangá para descobrir"],["Magi: The Labyrinth of Magic","Shinobu Ohtaka","Mangá","Mangá para descobrir"],["Frieren: Beyond Journey's End","Madhouse","Anime","Anime para descobrir"],["Fullmetal Alchemist: Brotherhood","Bones","Anime","Anime para descobrir"],["Hunter x Hunter (2011)","Madhouse","Anime","Anime para descobrir"],["Mob Psycho 100","Bones","Anime","Anime para descobrir"],["Steins;Gate","White Fox","Anime","Anime para descobrir"],["Vinland Saga","Wit Studio / MAPPA","Anime","Anime para descobrir"],["Cowboy Bebop","Sunrise","Anime","Anime para descobrir"],["Monster","Madhouse","Anime","Anime para descobrir"],["Haikyuu!!","Production I.G","Anime","Anime para descobrir"],["Attack on Titan","Wit Studio / MAPPA","Anime","Anime para descobrir"],["Violet Evergarden","Kyoto Animation","Anime","Anime para descobrir"],["A Place Further than the Universe","Madhouse","Anime","Anime para descobrir"],["The Apothecary Diaries","TOHO animation","Anime","Anime para descobrir"],["Bocchi the Rock!","CloverWorks","Anime","Anime para descobrir"],["Odd Taxi","OLM","Anime","Anime para descobrir"],["Made in Abyss","Kinema Citrus","Anime","Anime para descobrir"],["Psycho-Pass","Production I.G","Anime","Anime para descobrir"],["Samurai Champloo","Manglobe","Anime","Anime para descobrir"],["Mushishi","Artland","Anime","Anime para descobrir"],["Kaguya-sama: Love Is War","A-1 Pictures","Anime","Anime para descobrir"],["Mo Dao Zu Shi (Grandmaster of Demonic Cultivation)","Mo Xiang Tong Xiu","Novel chinesa","Xianxia, fantasia e mistério","Novels chinesas"],["Heaven Official’s Blessing (Tian Guan Ci Fu)","Mo Xiang Tong Xiu","Novel chinesa","Fantasia histórica e aventura","Novels chinesas"],["The Scum Villain’s Self-Saving System","Mo Xiang Tong Xiu","Novel chinesa","Fantasia, comédia e transmigração","Novels chinesas"],["Thousand Autumns","Meng Xi Shi","Novel chinesa","Artes marciais e drama histórico","Novels chinesas"],["Guardian: Zhen Hun","Priest","Novel chinesa","Fantasia urbana e mistério","Novels chinesas"],["Little Mushroom","Yi Shi Si Zhou","Novel chinesa","Ficção científica e pós-apocalipse","Novels chinesas"],["Stars of Chaos (Sha Po Lang)","Priest","Novel chinesa","Fantasia histórica e steampunk","Novels chinesas"],["Golden Terrace","Cang Wu Bin Bai","Novel chinesa","Drama histórico e política","Novels chinesas"],["The Earth Is Online","Mo Chen Huan","Novel chinesa","Fantasia e sobrevivência","Novels chinesas"],["The Disabled Tyrant’s Beloved Pet Fish","Xue Shan Fei Hu","Novel chinesa","Fantasia histórica e comédia","Novels chinesas"]].map((entry,i)=>({id:"curated-"+i,title:entry[0],author:entry[1],type:entry[2],year:"",cover:"",url:entry[2]==="Anime"?"https://myanimelist.net/search/all?q="+encodeURIComponent(entry[0]):"https://www.google.com/search?q="+encodeURIComponent(entry[0]),description:entry[3],shelf:entry[4]||(entry[2]==="Anime"?"Animes para descobrir":entry[2]==="Mangá"?"Mangás para descobrir":entry[2]==="Novel chinesa"?"Novels chinesas":"HQs e graphic novels")}));
  const officialChineseCovers={
    "Heaven Official’s Blessing (Tian Guan Ci Fu)":{cover:"https://sevenseasentertainment.com/wp-content/uploads/2021/08/hobDN1_coverFRONT.jpg",url:"https://sevenseasentertainment.com/series/heaven-officials-blessing-tian-guan-ci-fu-novel/"},
    "The Scum Villain’s Self-Saving System":{cover:"https://sevenseasentertainment.com/wp-content/uploads/2021/08/scumVillainDN1_coverFRONT.jpg",url:"https://sevenseasentertainment.com/series/the-scum-villains-self-saving-system-ren-zha-fanpai-zijiu-xitong-novel/"},
    "Thousand Autumns":{cover:"https://sevenseasentertainment.com/wp-content/uploads/2022/09/ThousandAutumnsDN1_coverFRONT.jpg",url:"https://sevenseasentertainment.com/series/thousand-autumns-qian-qiu-novel/"},
    "Guardian: Zhen Hun":{cover:"https://sevenseasentertainment.com/wp-content/uploads/2022/09/guardianDN1_coverFRONT.jpg",url:"https://sevenseasentertainment.com/series/guardian-zhen-hun-novel/"},
    "Little Mushroom":{cover:"https://sevenseasentertainment.com/wp-content/uploads/2025/05/little_mushroom_DN1_coverFRONT.jpg",url:"https://sevenseasentertainment.com/series/little-mushroom-deluxe-hardcover-novel/"},
    "Stars of Chaos (Sha Po Lang)":{cover:"https://sevenseasentertainment.com/wp-content/uploads/2022/09/starsOfChaosDN1_coverFRONT.jpg",url:"https://sevenseasentertainment.com/series/stars-of-chaos-sha-po-lang-novel/"},
    "Golden Terrace":{cover:"https://sevenseasentertainment.com/wp-content/uploads/2025/05/golden_terrace_DN1_coverFRONT.jpg",url:"https://sevenseasentertainment.com/series/golden-terrace-novel/"},
    "The Earth Is Online":{cover:"https://intl-image.yzcdn.cn/images/2026/07/31/ff76576b60f08b1316582f944cb86cd7.jpg",url:"https://rosmeihey.top/products/in-stock-danmei-books--en"},
    "The Disabled Tyrant’s Beloved Pet Fish":{cover:"https://sevenseasentertainment.com/wp-content/uploads/2023/07/disabledTyrantDN1_coverFRONT.jpg",url:"https://sevenseasentertainment.com/series/the-disabled-tyrants-beloved-pet-fish-canji-baojun-de-zhangxin-yu-chong-novel/"},
    "Mo Dao Zu Shi (Grandmaster of Demonic Cultivation)":{cover:"https://sevenseasentertainment.com/wp-content/uploads/2021/08/grandmasterN1_coverFRONT.jpg",url:"https://sevenseasentertainment.com/series/grandmaster-of-demonic-cultivation-mo-dao-zu-shi-novel/"}
};
  curated.forEach(item=>{const official=officialChineseCovers[item.title];if(official){item.cover=official.cover;item.url=official.url}});

  // Capas conferidas em bases públicas (AniList, MyAnimeList, Open Library e editoras).
  // Quando não havia edição exata disponível, usa-se uma capa alternativa.
  const verifiedCovers={
    "A Place Further than the Universe":"https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx99426-ti5BL69Ip3kZ.png",
    "A Sign of Affection":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx111189-tvPJRVj5nGic.png",
    "Ajin: Demi-Human":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/medium/b79865-rwKmISrhJJyP.jpg",
    "Akira":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx30664-JJq9tosQvlpW.jpg",
    "Ameiro Paradox":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx49266-0fZMiHqLSAMZ.jpg",
    "Ao Haru Ride":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/nx54294-Nabu5Ag0L2ay.jpg",
    "Ascendance of a Bookworm":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx110800-buaDMQpwzfds.jpg",
    "Attack on Titan":"https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx16498-buvcRTBx4NSm.jpg",
    "Barakamon":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/nx47051-2Qdu2XyoAv1z.jpg",
    "Berserk":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx30002-Cul4OeN7bYtn.jpg",
    "Black Clover":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx114652-b4VxxYpvU8id.png",
    "Blue Lock":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx106130-yPNeuSu75ey1.jpg",
    "Blue Period":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/medium/2310.jpg",
    "Blue Sky Complex":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx85609-Ml2TSPdFTa46.jpg",
    "Bocchi the Rock!":"https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx130003-HTDmeL4RGeJ4.png",
    "Chainsaw Man":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx105778-euxXZEIfDY2u.png",
    "Cherry Magic!":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx108946-k6lCipn5y6Kp.jpg",
    "Classroom of the Elite":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx94970-q77X5sfRIKvU.jpg",
    "Cowboy Bebop":"https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx1-GCsPm7waJ4kS.png",
    "Coyote":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx98154-H0xpT0ZoXvRl.jpg",
    "Dakaichi":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx90765-KtJuReccMJTz.jpg",
    "Dandadan":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx132029-prGF4gePdSKv.jpg",
    "Death Note":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx30021-FE6kmrfpuKyb.jpg",
    "Delicious in Dungeon":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx86082-MXizJxzbijdd.jpg",
    "Dorohedoro":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx31133-Jx6map3Oidz1.png",
    "Doukyusei (Classmates)":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx48200-oQjohHAOGAr6.jpg",
    "Dr. Stone":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/medium/b98416-L44f4idEGMAX.jpg",
    "Escape Journey":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/medium/57093-lBHCC7Aloaaj.jpg",
    "Eyeshield 21":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx30043-b2SqUjwSzfIH.png",
    "Fangs":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx112335-cIuwJPOMzesg.jpg",
    "Fire Punch":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx87170-nyuwcN7rU4pc.jpg",
    "Frieren e a Jornada para o Além":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx220518-qL0sb0LwUjJz.jpg",
    "Frieren: Beyond Journey's End":"https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx189513-1R9Sryve0K53.png",
    "Fullmetal Alchemist":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx30025-mpPVpCKFTowt.png",
    "Fullmetal Alchemist: Brotherhood":"https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx5114-nSWCgQlmOMtj.jpg",
    "Fumando Atrás do Supermercado com Você":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx147149-9DQ4upJAV2kQ.jpg",
    "Given":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx87347-GOCU76cl37dK.png",
    "Go for It, Nakamura-kun!!":"https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx180228-MuZ7adbGiYVj.jpg",
    "Golden Kamuy":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx86559-Y4xDmoz4ud43.jpg",
    "Haikyuu!!":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx181735-xIoXaQmtjkuC.png",
    "Hana no Miyako de":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx74677-ybpshs3jIA2G.png",
    "Haru wo Daiteita":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/medium/b30775-UTWJRtWbts59.png",
    "Hidamari ga Kikoeru":"https://cdn.myanimelist.net/images/manga/1/186753.jpg",
    "Hitorijime My Hero":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx74111-0J0zBVCiJQOe.png",
    "Horimiya":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx72451-vVXtRwyttjGG.png",
    "Hunter x Hunter (2011)":"https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx11061-y5gsT1hoHuHw.png",
    "I Cannot Reach You":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx105688-I0IysgbFM1ha.png",
    "Initial D":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/nx30375-YFIIOwp5kSqW.jpg",
    "Jujutsu Kaisen":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx101517-H3TdM3g5ZUe9.jpg",
    "Junjou Romantica":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/medium/765-TAPxKFkDrekO.jpg",
    "Kaguya-sama: Love Is War":"https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx101921-ufrjLzhSz7L1.jpg",
    "Kaiju No. 8":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx177806-FJZ4FLhWjRzX.jpg",
    "Kieta Hatsukoi (My Love Mix-Up!)":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx109921-ZWaFGbK85hFQ.jpg",
    "Kingdom":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/nx46765-KPXir4sRqJBW.png",
    "Kiss Me, Liar":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx125657-qA8FbPJh0eFX.png",
    "Land of the Lustrous":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx74489-5HtDCFfut8Be.jpg",
    "Love Stage!!":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/nx55081-K1TjsLMdkyca.png",
    "Made in Abyss":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx86551-0EzmsMZiPSu9.jpg",
    "Magi: The Labyrinth of Magic":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx44790-4Rzup5aNVcVC.png",
    "Megumi to Tsugumi":"https://cdn.myanimelist.net/images/manga/1/221512.jpg",
    "Mob Psycho 100":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/nx85189-06aXUBq5jwce.jpg",
    "Monster":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx30001-Knby7l1jevE7.jpg",
    "Mushishi":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx96036-ZdS5djDezOrv.jpg",
    "Mushoku Tensei":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx165131-R4pedWdbZiAW.jpg",
    "My Dress-Up Darling":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx101583-VI1PT2QGGT8W.jpg",
    "Nana":"https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx877-6BUYEWp8By8j.png",
    "Naruto":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/nx30011-9yUF1dXWgDOx.jpg",
    "No Game No Life":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx78397-e5JAq8YfNc3I.jpg",
    "No. 6":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx54308-TFkomc9h3mcL.png",
    "Odd Taxi":"https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx128547-nNekWTKqmvEi.jpg",
    "One Piece":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx30013-BeslEMqiPhlk.jpg",
    "One-Punch Man":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx74347-sZpmNJ5xLwRK.jpg",
    "Oshi no Ko":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx117195-r3kf8eF0xkDJ.png",
    "Our Dining Table":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/nx103270-vTQTNVtcl1G6.jpg",
    "Our Not-So-Lonely Planet Travel Guide":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx115348-naonfcU0Q4hR.jpg",
    "Overlord":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx85934-QbxLx34J8D4o.png",
    "Pink Heart Jam":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx124639-iD14zSg952oG.jpg",
    "Psycho-Pass":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx74933-CCBZrsqS8fPb.jpg",
    "Re:Zero":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx85737-WkWOr5EgwPyo.jpg",
    "Real":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx93524-b0B6drzaIpPR.png",
    "Restart After Coming Back Home":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx119664-fEgoERvna95A.png",
    "Sakamoto Days":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx125828-p78Z8SflkfmO.jpg",
    "Samurai Champloo":"https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx205-7tHVFu6dPBm9.png",
    "Sasaki e Miyano":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx98370-kbWNfSGsNYzH.jpg",
    "Sekaiichi Hatsukoi":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx132758-VEGA1RXLr4Og.jpg",
    "Seven Days":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx39296-Onb3c5k2Q5OG.png",
    "Skip and Loafer":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx109285-HmBZpzsO2zxd.jpg",
    "Slam Dunk":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx30051-5KJyPlO7z5F4.png",
    "Spice and Wolf":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx33299-nUzvmDAp3fvA.jpg",
    "Spy x Family":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx108556-NHjkz0BNJhLx.jpg",
    "Steins;Gate":"https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx9253-tIUXF2gfU8Sg.jpg",
    "Ten Count":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx85555-b7hCT4nEh93W.png",
    "The Ancient Magus' Bride":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/nx85435-GEy771ZSyuO0.jpg",
    "The Apothecary Diaries":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/nx99022-Hh2WdyNgR8HM.jpg",
    "The Case Study of Vanitas":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx86568-IibEQI2zjYFl.jpg",
    "The Climber":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx37375-wkgev4kXhamw.png",
    "The Cornered Mouse Dreams of Cheese":"https://cdn.myanimelist.net/images/manga/1/262245.jpg",
    "The Girl from the Other Side":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx86770-vjBM79Z1GVbs.jpg",
    "The Night Beyond the Tricornered Window":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx90766-LcW3YMf1ZVTI.png",
    "The Other World's Books Depend on the Bean Counter":"https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx183661-3muPFi4LtHmK.jpg",
    "The Promised Neverland":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx87423-gPNtu8QbGped.jpg",
    "The Rising of the Shield Hero":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx85442-pIcvm2OjfTjR.jpg",
    "The Stranger by the Shore":"https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx112788-yzq8eEwO6wan.jpg",
    "The Summer Hikaru Died":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx190970-k3dpZS7OSQD7.jpg",
    "The Two Lions":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx109791-WfAKCKFrXrMT.png",
    "The Yakuza’s Bias":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx141986-J7rJbI5lRg51.jpg",
    "Therapy Game":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx101328-bQyQ3jTVnpyW.png",
    "Tokyo Ghoul":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx63327-glC9cDxYBja9.png",
    "Twilight Out of Focus":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx111711-4jtgf4KtFxCT.jpg",
    "Twittering Birds Never Fly":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx58449-scwEXOfqi9jT.jpg",
    "Vagabond":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx30656-9mW113O7rDnA.png",
    "Vinland Saga":"https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx101348-2fhDFPCuMNiz.jpg",
    "Violet Evergarden":"https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx21827-ubzq619ZA2E9.png",
    "Witch Hat Atelier":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx98263-kIeaTXrAbGkj.jpg",
    "World Trigger":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx78151-o2g4GiqaiPyO.jpg",
    "Wotakoi: Love Is Hard for Otaku":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx86717-S7z7uizfTfEu.png",
    "Yona of the Dawn":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx87035-vV2eYMfCiUEG.png",
    "Yotsuba&!":"https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx30104-sUVzNlTWZ5cu.jpg",
    "Yuri!!! on Ice":"https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx21709-aqPBDxJPruYR.png",
    "The End of the World, With You":"https://images.unsplash.com/photo-1512820790803-83ca734da794?w=400&h=600&fit=crop&auto=format&q=70",
  };
  curated.forEach(item=>{if(!item.cover&&verifiedCovers[item.title])item.cover=verifiedCovers[item.title]});


  const previousTitles=[
    ["Given","Natsuki Kizu","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["Sasaki e Miyano","Shou Harusono","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["Doukyusei (Classmates)","Asumiko Nakamura","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["Cherry Magic!","Yuu Toyota","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["Twilight Out of Focus","Jyanome","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["I Cannot Reach You","Mika","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["Go for It, Nakamura-kun!!","Syundei","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["Our Dining Table","Mita Ori","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["The Two Lions","Nagisa Furuya","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["Seven Days","Venio Tachibana e Rihito Takarai","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["The Stranger by the Shore","Kanna Kii","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["Restart After Coming Back Home","Cocomi","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["Blue Sky Complex","Kei Ichikawa","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["The Night Beyond the Tricornered Window","Tomoko Yamashita","Mangá","BL — Boys' Love","BL — Boys' Love"],
    ["No. 6","Atsuko Asano e Hinoki Kino","Mangá","Ficção científica e drama","Mangás para descobrir"],
    ["The Summer Hikaru Died","Mokumokuren","Mangá","Terror, sobrenatural e drama","Mangás para descobrir"],
    ["The Promised Neverland","Kaiu Shirai","Mangá","Suspense"],
    ["Haikyuu!!","Haruichi Furudate","Mangá","Esportes"],
    ["Slam Dunk","Takehiko Inoue","Mangá","Esportes"],
    ["Kaguya-sama: Love Is War","Aka Akasaka","Mangá","Romance e comédia"],
    ["Horimiya","HERO e Daisuke Hagiwara","Mangá","Romance"],
    ["Ao Haru Ride","Io Sakisaka","Mangá","Romance"],
    ["A Sign of Affection","suu Morishita","Mangá","Romance"],
    ["My Dress-Up Darling","Shinichi Fukuda","Mangá","Romance"],
    ["Wotakoi: Love Is Hard for Otaku","Fujita","Mangá","Romance e comédia"],
    ["Yona of the Dawn","Mizuho Kusanagi","Mangá","Fantasia e romance"],
    ["Nana","Ai Yazawa","Mangá","Drama e romance"],
    ["Skip and Loafer","Misaki Takamatsu","Mangá","Slice of life"],
    ["The Apothecary Diaries","Natsu Hyuuga","Mangá","Mistério"],
    ["Oshi no Ko","Aka Akasaka e Mengo Yokoyari","Mangá","Drama"],
    ["Mob Psycho 100","ONE","Mangá","Ação e comédia"],
    ["One-Punch Man","ONE e Yusuke Murata","Mangá","Ação e comédia"],
    ["Dr. Stone","Riichiro Inagaki e Boichi","Mangá","Aventura e ciência"],
    ["Made in Abyss","Akihito Tsukushi","Mangá","Aventura"],
    ["Vagabond","Takehiko Inoue","Mangá","Drama histórico"],
    ["Kingdom","Yasuhisa Hara","Mangá","Histórico e ação"],
    ["Re:Zero","Tappei Nagatsuki","Novel","Fantasia"],
    ["Mushoku Tensei","Rifujin na Magonote","Novel","Fantasia"],
    ["Overlord","Kugane Maruyama","Novel","Fantasia sombria"],
    ["Classroom of the Elite","Shogo Kinugasa","Novel","Drama e suspense"],
    ["Spice and Wolf","Isuna Hasekura","Novel","Fantasia e aventura"],
    ["No Game No Life","Yuu Kamiya","Novel","Fantasia"],
    ["The Rising of the Shield Hero","Aneko Yusagi","Novel","Fantasia"],
    ["Ascendance of a Bookworm","Miya Kazuki","Novel","Fantasia"]
  ].map((entry,i)=>({id:"previous-"+i,title:entry[0],author:entry[1],type:entry[2],year:"",cover:"",url:"https://www.google.com/search?q="+encodeURIComponent(entry[0]),description:entry[3],shelf:entry[4]||(entry[2]==="Novel"?"Light novels e romances":"Mangás para descobrir")}));
  const present=new Set(curated.map(item=>item.title.toLowerCase()));
  previousTitles.forEach(item=>{if(!present.has(item.title.toLowerCase()))curated.push(item)});
  // Reaplica o mapa depois de inserir os títulos BL que ficam na lista complementar.
  curated.forEach(item=>{if(!item.cover&&verifiedCovers[item.title])item.cover=verifiedCovers[item.title]});
  const applyMeta=(arr)=>arr.forEach(it=>{const m=WORK_META[it.title]; if(!m) return; if(m.synopsis) it.synopsis=m.synopsis; if(m.genres&&m.genres.length) it.genres=m.genres; if(m.status) it.status=m.status; if(m.publication) it.publication=m.publication; if(m.format) it.format=m.format; if(m.length) it.length=m.length; if(m.moreInfo) it.moreInfo=m.moreInfo; if(!it.description||it.description===it.shelf) it.description=m.synopsis?m.synopsis.slice(0,160)+(m.synopsis.length>160?"…":""):it.description; });
  applyMeta(curated);
  applyMeta(featuredFallback);
  const list=[...featuredFallback.filter(x=>x.type==="HQ"),...curated];
  allCatalogItems=list;
  const mangaCount=curated.filter(x=>x.type==="Mangá"&&x.shelf!=="BL — Boys' Love").length;
  const animeCount=curated.filter(x=>x.type==="Anime").length;
  const blCount=curated.filter(x=>x.shelf==="BL — Boys' Love").length;
  const chineseCount=curated.filter(x=>x.type==="Novel chinesa").length;
  const localCache=(()=>{try{return JSON.parse(localStorage.getItem("ordemverso-cover-cache")||"{}")}catch{return {}}})();
  const norm=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
  list.forEach(item=>{if(!item.cover&&localCache[norm(item.title)])item.cover=localCache[norm(item.title)]});
  renderCatalogResults(list);
  $("catalog-status").textContent="Pronto para explorar: "+mangaCount+" mangás, "+animeCount+" animes, "+blCount+" BLs e "+chineseCount+" novels chinesas. Preparando capas no servidor…";
  const warmItems=list.filter(item=>item.type==="Mangá"||item.type==="Anime").map(item=>({title:item.title,type:item.type}));
  const finishCoverLoad=async()=>{
    await loadCatalogCoverCache(list);
    if(activeView==="discover")updateCatalogCoverImages(catalogItems);
    const enriched=await ensureRealCovers(list,()=>{if(activeView==="discover")updateCatalogCoverImages(catalogItems)});
    if(activeView!=="discover")return;
    updateCatalogCoverImages(catalogItems);
    const showingAll=catalogItems.length===list.length&&catalogItems.every((item,index)=>item.id===list[index]?.id);
    if(showingAll)$("catalog-status").textContent="Catálogo pronto: "+mangaCount+" mangás, "+animeCount+" animes, "+blCount+" BLs e "+chineseCount+" novels chinesas. "+enriched.filter(x=>x.cover).length+" capas encontradas.";
  };
  catalogCacheRequest({action:"warm",items:warmItems}).then(finishCoverLoad).catch(error=>{
    console.warn("Pré-carregamento de capas:",error);
    finishCoverLoad();
  });
}
async function loadCatalogCoverCache(list){
  const normalize=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
  let cache={};try{cache=JSON.parse(localStorage.getItem("ordemverso-cover-cache")||"{}")}catch{}
  list.forEach(item=>{if(!item.cover&&cache[normalize(item.title)])item.cover=cache[normalize(item.title)]});
  try{
    const keys=list.map(item=>normalize(item.title)).filter(Boolean);
    const batches=await Promise.all(Array.from({length:Math.ceil(keys.length/60)},(_,i)=>catalogCacheRequest({action:"get",keys:keys.slice(i*60,(i+1)*60)})));
    batches.forEach(data=>(data.covers||[]).forEach(row=>{cache[row.title_key]=row.cover_url}));
  }catch(error){console.warn("Cache Supabase:",error)}
  list.forEach(item=>{if(!item.cover&&cache[normalize(item.title)])item.cover=cache[normalize(item.title)]});
  try{localStorage.setItem("ordemverso-cover-cache",JSON.stringify(cache))}catch{}
  return list;
}
async function ensureRealCovers(list,onUpdate){
  const normalize=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
  let coverCache={};try{coverCache=JSON.parse(localStorage.getItem("ordemverso-cover-cache")||"{}")}catch{}
  try{
    const keys=list.map(item=>normalize(item.title)).filter(Boolean);
    if(keys.length){const data=await catalogCacheRequest({action:"get",keys});(data.covers||[]).forEach(row=>{coverCache[row.title_key]=row.cover_url})}
  }catch(error){console.warn("Cache remoto de capas indisponível:",error)}
  const missingManga=list.filter(item=>!item.cover&&item.type==="Mangá");
  if(missingManga.length){
    const [popular,bl]=await Promise.allSettled([
      catalogFetch("https://api.jikan.moe/v4/top/manga?limit=100"),
      catalogFetch("https://api.jikan.moe/v4/manga?genres=28&limit=50&order_by=popularity&sort=asc")
    ]);
    const candidates=[];
    if(popular.status==="fulfilled")candidates.push(...(popular.value.data||[]));
    if(bl.status==="fulfilled")candidates.push(...(bl.value.data||[]));
    for(const item of missingManga){
      const key=normalize(item.title);
      const match=candidates.find(entry=>[entry.title,entry.title_english,entry.title_japanese].some(name=>normalize(name)===key));
      const image=match?.images?.jpg?.large_image_url||match?.images?.jpg?.image_url;
      if(image){item.cover=image;coverCache[key]=image}
    }
    try{localStorage.setItem("ordemverso-cover-cache",JSON.stringify(coverCache))}catch{}
  }
  list.forEach(item=>{if(!item.cover&&coverCache[normalize(item.title)])item.cover=coverCache[normalize(item.title)]});
  onUpdate?.();
  const workers=[...list].sort((a,b)=>Number(b.shelf==="BL — Boys' Love")-Number(a.shelf==="BL — Boys' Love"));let cursor=0;
  async function enrich(item){
    if(item.cover)return item;
    const target=normalize(item.title),author=item.author?.split(",")[0]||"";
    const similar=title=>{const t=normalize(title);return t===target||(t.length>4&&(t.includes(target)||target.includes(t)))};
    const tasks=[];
    if(["Mangá","Anime","Novel chinesa","Novel"].includes(item.type)){
      tasks.push((async()=>{
        const mediaType=item.type==="Anime"?"ANIME":"MANGA";
        const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),4500);
        try{
          const response=await fetch("https://graphql.anilist.co",{method:"POST",headers:{"Content-Type":"application/json","Accept":"application/json"},body:JSON.stringify({query:"query ($search: String, $type: MediaType) { Media(search: $search, type: $type) { title { romaji english native } coverImage { extraLarge large } } }",variables:{search:item.title,type:mediaType}}),signal:controller.signal});
          if(!response.ok)throw new Error("AniList unavailable");
          const entry=(await response.json()).data?.Media;
          if(entry&&[entry.title?.english,entry.title?.romaji,entry.title?.native].some(similar))return entry.coverImage?.extraLarge||entry.coverImage?.large||"";
          return "";
        }finally{clearTimeout(timer)}
      })());
    }
    if(["Mangá","Anime","BL"].includes(item.type)){
      tasks.push((async()=>{
        const endpoint=item.type==="Anime"?"anime":"manga";
        const data=await catalogFetch("https://api.jikan.moe/v4/"+endpoint+"?q="+encodeURIComponent(item.title)+"&limit=8");
        const entry=(data.data||[]).find(x=>[x.title,x.title_english,x.title_japanese].some(similar));
        return entry?.images?.jpg?.large_image_url||entry?.images?.jpg?.image_url||"";
      })());
    }
    if(["Novel","Novel chinesa","Mangá","BL"].includes(item.type)){
      tasks.push((async()=>{
        let data=await catalogFetch("https://www.googleapis.com/books/v1/volumes?q="+encodeURIComponent("intitle:"+item.title+(author?" inauthor:"+author:""))+"&maxResults=8&printType=books");
        let entry=(data.items||[]).map(x=>x.volumeInfo||{}).find(info=>similar(info.title)&&(info.imageLinks?.thumbnail||info.imageLinks?.smallThumbnail));
        if(!entry&&item.type==="Novel chinesa"){
          data=await catalogFetch("https://www.googleapis.com/books/v1/volumes?q="+encodeURIComponent('"'+item.title+'"')+"&maxResults=12&printType=books");
          entry=(data.items||[]).map(x=>x.volumeInfo||{}).find(info=>similar(info.title)&&(info.imageLinks?.thumbnail||info.imageLinks?.smallThumbnail));
        }
        return (entry?.imageLinks?.thumbnail||entry?.imageLinks?.smallThumbnail||"").replace(/^http:/,"https:");
      })());
    }
    let image="";
    try{image=await Promise.any(tasks.map(task=>task.then(url=>url||Promise.reject(new Error("No cover match")))));}catch{image="";}
    if(image)item.cover=image;
    return item;
  }
  async function worker(){while(cursor<workers.length){const item=workers[cursor++];try{await enrich(item)}catch(error){console.warn("Falha ao buscar capa; continuando para a próxima obra:",item.title,error)}if(item.cover){const key=normalize(item.title);coverCache[key]=item.cover;try{localStorage.setItem("ordemverso-cover-cache",JSON.stringify(coverCache))}catch{};catalogCacheRequest({action:"put",items:[{title:item.title,cover_url:item.cover,source:"catalog"}]}).catch(error=>console.warn("Cache remoto de capas:",error))}onUpdate?.()}}
  await Promise.all(Array.from({length:2},()=>worker()));
  return list;
}
async function catalogCacheRequest(payload){
  const response=await fetch(SUPABASE_URL+"/functions/v1/catalog-cover-cache",{method:"POST",headers:{"Content-Type":"application/json","apikey":SUPABASE_KEY,"Authorization":"Bearer "+SUPABASE_KEY},body:JSON.stringify(payload)});
  if(!response.ok)throw new Error("Cache de capas indisponível ("+response.status+").");
  return await response.json();
}
function cacheCatalogCovers(list){
  const normalize=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
  let cache={};try{cache=JSON.parse(localStorage.getItem("ordemverso-cover-cache")||"{}")}catch{}
  const rows=[];list.forEach(item=>{if(!item.cover)return;const key=normalize(item.title);cache[key]=item.cover;rows.push({title_key:key,title:item.title,cover_url:item.cover,source:item.id?.startsWith("jikan-")?"jikan":item.id?.startsWith("google-")?"google-books":"catalog"})});
  try{localStorage.setItem("ordemverso-cover-cache",JSON.stringify(cache))}catch{}
  if(rows.length)catalogCacheRequest({action:"put",items:rows.map(row=>({title:row.title,cover_url:row.cover_url,source:row.source}))}).catch(error=>console.warn("Cache Supabase:",error));
}
function renderCatalogResults(list){
  catalogItems=list;
  let lastShelf="";
  const cards=list.map((x,i)=>{
    const heading=x.shelf&&x.shelf!==lastShelf?'<h3 class="catalog-shelf-title">'+escapeHTML(x.shelf)+'</h3>':"";
    lastShelf=x.shelf||lastShelf;
    return heading+`<article class="catalog-card" data-catalog-card-index="${i}">
    <div class="catalog-cover">${x.cover?'<img src="'+escapeHTML(x.cover)+'" alt="Capa de '+escapeHTML(x.title)+'" loading="lazy" referrerpolicy="no-referrer">':'<div class="cover-placeholder"><b>'+escapeHTML(x.title.slice(0,2).toUpperCase())+'</b><small>capa indisponível</small></div>'}</div>
    <div class="catalog-card-body"><span class="catalog-type">${escapeHTML(x.type)} · ${escapeHTML(x.year||"Ano não informado")}</span>
    <h3>${escapeHTML(x.title)}</h3><p>${escapeHTML(x.author||"Autor não informado")}</p>
    ${x.volumes?.length?'<details class="volume-details"><summary>'+x.volumes.length+' volumes/edições encontrados</summary><ol>'+x.volumes.map(v=>'<li>'+escapeHTML(v.title)+'</li>').join("")+'</ol></details>':""}
    <div class="catalog-card-actions"><button class="detail-button" data-catalog-detail="${i}">Ver página ↗</button><button class="add-button" data-catalog-add="${i}">＋ ${x.volumes?.length?"Adicionar coleção":"Adicionar à biblioteca"}</button></div>
    ${safeHttpUrl(x.url)?'<a href="'+escapeHTML(safeHttpUrl(x.url))+'" target="_blank" rel="noopener noreferrer">Ver registro ↗</a>':""}</div></article>`;
  }).join("");
  $("catalog-results").innerHTML=cards||'<div class="catalog-empty">Não encontramos uma capa real para estes títulos nesta fonte. Tente outra busca.</div>';
}

let catalogDetailOpen=false;
function openCatalogWork(item){
 if(!item)return;
 if(activeView!=="discover"){
   activeView="discover";
   document.querySelectorAll(".nav-item").forEach(x=>x.classList.toggle("active",x.dataset.view===activeView));
   $("library-section").hidden=true; $("catalog-section").hidden=false; $("orders-section").hidden=true;
   document.querySelector(".welcome").hidden=true; document.querySelector(".stats-grid").hidden=true;
   $("breadcrumb-current").textContent="Explorar catálogo";
 }
 catalogDetailOpen=true;
 history.pushState({view:"discover",work:item.id},"","#obra/"+encodeURIComponent(item.id));
 const cover=item.cover?'<img src="'+escapeHTML(item.cover)+'" alt="Capa de '+escapeHTML(item.title)+'" referrerpolicy="no-referrer">':'<div class="work-cover-placeholder">'+escapeHTML(item.title)+'</div>';
 const meta=[item.type,item.format||"",item.year||item.publication||"Ano não informado",item.author||"Autor não informado"].filter(Boolean);
 const external=safeHttpUrl(item.url)?'<a class="work-source-link" href="'+escapeHTML(safeHttpUrl(item.url))+'" target="_blank" rel="noopener noreferrer">Ver fonte oficial ↗</a>':"";
 const volumeBlock=item.volumes?.length?'<section class="work-info-block"><h3>Volumes e edições</h3><ol class="work-volume-list">'+item.volumes.map(v=>'<li>'+escapeHTML(v.title)+'</li>').join("")+'</ol></section>':"";
 const synopsis=item.synopsis||"Buscando informações da obra…";
 const genres=(item.genres&&item.genres.length?item.genres.join(" · "): (item.description||"A carregar…"));
 const status=item.status||"A carregar…";
 const publication=item.publication||item.year||"A carregar…";
 const formatLen=item.length||item.format||"A carregar…";
 const more=item.moreInfo?'<div class="work-extra-list">'+item.moreInfo.split(" · ").filter(Boolean).map(v=>{const p=v.split(": ");return "<div><span>"+escapeHTML(p[0]||"Info")+"</span><b>"+escapeHTML(p.slice(1).join(": ")||p[0])+"</b></div>"}).join("")+"</div>":"<p>Consultando a base de dados para trazer mais informações…</p>";
 $("catalog-results").innerHTML='<article class="work-page" data-work-page="'+escapeHTML(item.id)+'"><button class="work-back" data-work-back>← Voltar ao catálogo</button><header class="work-hero"><div class="work-cover">'+cover+'</div><div class="work-heading"><span class="work-kicker">'+escapeHTML(item.shelf||item.type)+'</span><h2>'+escapeHTML(item.title)+'</h2><p class="work-byline">'+escapeHTML(item.author||"Criador não informado")+'</p><div class="work-meta">'+meta.map(v=>'<span>'+escapeHTML(v)+'</span>').join("")+'</div><div class="work-actions"><button class="add-button" data-work-add="'+escapeHTML(item.id)+'">＋ Adicionar à biblioteca</button>'+external+'</div></div></header><section class="work-info-block"><h3>Sinopse</h3><p data-work-synopsis>'+escapeHTML(synopsis)+'</p></section><section class="work-facts"><div class="work-fact"><span>Gêneros</span><b data-work-genres>'+escapeHTML(genres)+'</b></div><div class="work-fact"><span>Situação</span><b data-work-status>'+escapeHTML(status)+'</b></div><div class="work-fact"><span>Publicação</span><b data-work-date>'+escapeHTML(publication)+'</b></div><div class="work-fact"><span>Formato</span><b data-work-length>'+escapeHTML(formatLen)+'</b></div></section><section class="work-info-block" data-work-extra><h3>Mais informações</h3>'+more+'</section>'+volumeBlock+'<p class="work-note">Informações reunidas de catálogos públicos. Disponibilidade, edições e traduções podem variar por região. O OrdemVerso não hospeda capítulos ou episódios.</p></article>';
 $("catalog-results").scrollIntoView({behavior:"smooth",block:"start"});
 loadWorkExtraInfo(item);
}
async function loadWorkExtraInfo(item){
 const page=$("catalog-results").querySelector("[data-work-page]");
 if(!page)return;
 const norm=v=>String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
 const sameTitle=(entry)=>[entry.title,entry.title_english,entry.title_japanese].some(t=>norm(t)===norm(item.title)||norm(t).includes(norm(item.title))||norm(item.title).includes(norm(t)));
 const put=(selector,value)=>{const node=page.querySelector(selector);if(node)node.textContent=value||"Não informado"};
 try{
  if(["Mangá","BL","Anime"].includes(item.type)){
   const anime=item.type==="Anime",endpoint=anime?"anime":"manga";
   const response=await catalogFetch("https://api.jikan.moe/v4/"+endpoint+"?q="+encodeURIComponent(item.title)+"&limit=10");
   const entry=(response.data||[]).find(sameTitle)||(response.data||[])[0];
   if(!entry)throw new Error("Sem correspondência");
   const genres=[...(entry.genres||[]),...(entry.themes||[])].map(g=>g.name);
   if(!item.synopsis) put("[data-work-synopsis]",entry.synopsis?.replace(/<[^>]*>/g," ").replace(/\s+/g," ").trim()||item.description);
   if(!(item.genres&&item.genres.length)) put("[data-work-genres]",genres.join(" · "));
   if(!item.status) put("[data-work-status]",entry.status);
   if(!item.publication) put("[data-work-date]",anime?(entry.aired?.string||"Não informado"):(entry.published?.string||"Não informado"));
   if(!item.length) put("[data-work-length]",anime?(entry.episodes?entry.episodes+" episódios":"Episódios não informados"):(entry.volumes?entry.volumes+" volumes":entry.chapters?entry.chapters+" capítulos":"Extensão não informada"));
   const extra=page.querySelector("[data-work-extra]");
   if(extra){
    const details=[anime?["Estúdio",(entry.studios||[]).map(v=>v.name).join(", ")]:["Demografia",(entry.demographics||[]).map(v=>v.name).join(", ")],["Classificação",entry.rating],["Popularidade",entry.popularity?"#"+entry.popularity:""],["Nota média",entry.score?entry.score+"/10":""]].filter(v=>v[1]);
    extra.innerHTML="<h3>Detalhes adicionais</h3><div class='work-extra-list'>"+details.map(v=>"<div><span>"+escapeHTML(v[0])+"</span><b>"+escapeHTML(v[1])+"</b></div>").join("")+"</div>";
   }
  }else{
   const response=await catalogFetch("https://www.googleapis.com/books/v1/volumes?q="+encodeURIComponent('intitle:"'+item.title+'"')+"&maxResults=8&printType=books");
   const entry=(response.items||[]).map(v=>v.volumeInfo||{}).find(v=>norm(v.title)===norm(item.title)||norm(v.title).includes(norm(item.title)))||(response.items||[])[0]?.volumeInfo;
   if(!entry)throw new Error("Sem correspondência");
   put("[data-work-synopsis]",entry.description||item.description);
   put("[data-work-genres]",(entry.categories||[]).join(" · "));
   put("[data-work-status]",entry.publisher||"Dados editoriais não informados");
   put("[data-work-date]",entry.publishedDate||"Não informado");
   put("[data-work-length]",entry.pageCount?entry.pageCount+" páginas":"Extensão não informada");
   const extra=page.querySelector("[data-work-extra]");
   if(extra)extra.innerHTML="<h3>Detalhes editoriais</h3><div class='work-extra-list'>"+[["Editora",entry.publisher],["Idioma",entry.language],["ISBN",entry.industryIdentifiers?.map(v=>v.identifier).join(" · ")],["Avaliações",entry.averageRating?entry.averageRating+"/5":"" ]].filter(v=>v[1]).map(v=>"<div><span>"+escapeHTML(v[0])+"</span><b>"+escapeHTML(v[1])+"</b></div>").join("")+"</div>";
  }
 }catch(error){
  put("[data-work-synopsis]",item.synopsis||item.description||"Não foi possível carregar uma sinopse agora. Tente novamente mais tarde.");
  put("[data-work-genres]",(item.genres&&item.genres.length?item.genres.join(" · "): (item.description||"Informação indisponível")));
  put("[data-work-status]",item.status||"Informação indisponível");
  put("[data-work-date]",item.publication||item.year||"Não informado");
  put("[data-work-length]",item.length||item.format||"Não informado");
  const extra=page.querySelector("[data-work-extra]");
  if(extra){
    if(item.moreInfo){
      extra.innerHTML="<h3>Mais informações</h3><div class='work-extra-list'>"+item.moreInfo.split(" · ").filter(Boolean).map(v=>{const p=v.split(": ");return "<div><span>"+escapeHTML(p[0]||"Info")+"</span><b>"+escapeHTML(p.slice(1).join(": ")||p[0])+"</b></div>"}).join("")+"</div>";
    } else {
      extra.innerHTML="<h3>Mais informações</h3><p>Não foi possível carregar detalhes extras agora. Os dados básicos da obra continuam disponíveis.</p>";
    }
  }
 }
}
function closeCatalogWork(){
 if(!catalogDetailOpen)return;
 catalogDetailOpen=false;
 if((location.hash||"").startsWith("#obra/")){
   history.back();
   return;
 }
 renderCatalogResults(catalogItems);
}


function updateCatalogCoverImages(list){
  const cards=$("catalog-results").querySelectorAll("[data-catalog-card-index]");
  cards.forEach(card=>{
    const item=list[Number(card.dataset.catalogCardIndex)];
    if(!item||!item.cover)return;
    const cover=card.querySelector(".catalog-cover");
    if(!cover)return;
    const current=cover.querySelector("img");
    if(current){if(current.getAttribute("src")!==item.cover)current.src=item.cover;return}
    const img=document.createElement("img");
    img.src=item.cover;img.alt="Capa de "+item.title;img.loading="lazy";img.referrerPolicy="no-referrer";
    cover.replaceChildren(img);
  });
}
function groupVolumes(results){
  const groups=new Map();
  results.forEach(book=>{
    const raw=book.title||"";
    const match=raw.match(/^(.*?)(?:[,;:]?\s*(?:vol(?:ume)?\.?|v\.?|#)\s*\d+|\s+\d+\s*\(.*\))$/i);
    const base=(match?match[1]:raw).replace(/[,:;–-]+$/,"").trim();
    const key=base.toLocaleLowerCase("pt-BR");
    if(!groups.has(key))groups.set(key,{...book,title:base||raw,volumes:[]});
    const group=groups.get(key);
    if(match||book.volumeNumber){
      group.volumes.push({title:raw,url:book.url});
      if(!group.cover&&book.cover)group.cover=book.cover;
      if(!group.author&&book.author)group.author=book.author;
      if(!group.year||Number(book.year)<Number(group.year))group.year=book.year;
    }else if(!group.cover&&book.cover)group.cover=book.cover;
  });
  return [...groups.values()].map(group=>{
    if(group.volumes.length===1)group.volumes=[];
    if(group.volumes.length>1)group.volumes.sort((a,b)=>a.title.localeCompare(b.title,"pt-BR",{numeric:true}));
    return group;
  });
}
function loadInterestChoices(){
  try{return JSON.parse(localStorage.getItem("ordemverso-interests")||"[]")}catch{return []}
}
function renderInterestChoices(){
  const saved=loadInterestChoices();
  document.querySelectorAll('input[name="interest"]').forEach(input=>input.checked=saved.includes(input.value));
  if(saved.length)$("interest-status").textContent="Seus gostos estão salvos. Você pode alterá-los a qualquer momento.";
}
$("save-interests").addEventListener("click",()=>{
  const selected=[...document.querySelectorAll('input[name="interest"]:checked')].map(input=>input.value);
  localStorage.setItem("ordemverso-interests",JSON.stringify(selected));
  $("interest-status").textContent=selected.length?"Preferências salvas!":"Preferências limpas. Você pode explorar livremente.";
});
document.querySelectorAll("[data-example]").forEach(button=>button.addEventListener("click",()=>{
  $("catalog-query").value=button.dataset.example;
  $("catalog-type").value=button.dataset.kind;
  $("catalog-by-author").checked=button.dataset.author==="true";
  searchCatalog();
}));
renderInterestChoices();
const catalogResponseCache=new Map();
async function catalogFetch(url){
  if(catalogResponseCache.has(url))return catalogResponseCache.get(url);
  const pending=(async()=>{
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),7000);
    try{const response=await fetch(url,{headers:{"Accept":"application/json"},signal:controller.signal});if(!response.ok)throw new Error("A fonte de catálogo respondeu com erro ("+response.status+").");return await response.json()}
    finally{clearTimeout(timer)}
  })();
  catalogResponseCache.set(url,pending);
  try{return await pending}catch(error){catalogResponseCache.delete(url);throw error}
}
let catalogSearchSequence=0;
async function searchCatalog(){
  const query=$("catalog-query").value.trim();
  const sequence=++catalogSearchSequence,type=$("catalog-type").value,byAuthor=$("catalog-by-author").checked;
  if(!query){
    const found=allCatalogItems.filter(item=>type==="BL"?item.shelf==="BL — Boys' Love":type==="Novel chinesa"?item.type==="Novel chinesa":type==="Novel"?item.type==="Novel":item.type===type);
    const localCache=(()=>{try{return JSON.parse(localStorage.getItem("ordemverso-cover-cache")||"{}")}catch{return {}}})();
    const norm=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
    found.forEach(item=>{if(!item.cover&&localCache[norm(item.title)])item.cover=localCache[norm(item.title)]});
    renderCatalogResults(found);
    await loadCatalogCoverCache(found);
    updateCatalogCoverImages(found);
    const label=type==="BL"?"BLs":type==="Novel chinesa"?"novels chinesas":type==="Anime"?"animes":type==="HQ"?"HQs":type==="Mangá"?"mangás":"light novels e romances";
    $("catalog-status").textContent=found.length+" "+label+" disponíveis. Escolha uma obra para ver mais.";
    return;
  }
  $("catalog-search").disabled=true;$("catalog-status").textContent="Buscando: "+query+"…";
  $("catalog-results").innerHTML='<div class="catalog-loading">Procurando títulos e capas…</div>';
  try{
    let results=[];
    if(type==="Novel"||type==="Novel chinesa"){
      const googleUrl="https://www.googleapis.com/books/v1/volumes?q="+encodeURIComponent((byAuthor?"inauthor:":"intitle:")+query)+"&maxResults=20&printType=books";
      const data=await catalogFetch(googleUrl);
      if(sequence!==catalogSearchSequence)return;
      results=(data.items||[]).map(entry=>{
        const info=entry.volumeInfo||{};
        return {id:"google-"+entry.id,title:info.title||"",author:(info.authors||[]).join(", "),type:type==="Novel chinesa"?"Novel chinesa":"Novel",year:info.publishedDate?.slice(0,4)||"",cover:info.imageLinks?.thumbnail||info.imageLinks?.smallThumbnail||"",url:info.infoLink||"https://books.google.com/books?q="+encodeURIComponent(query),description:info.description||""};
      }).filter(item=>item.title);
    }else if(type==="Anime"){
      const data=await catalogFetch("https://api.jikan.moe/v4/anime?q="+encodeURIComponent(query)+"&limit=20&order_by=popularity&sort=asc");
      if(sequence!==catalogSearchSequence)return;
      results=(data.data||[]).map(m=>({id:"jikan-anime-"+m.mal_id,title:m.title,author:(m.studios||[]).map(a=>a.name).join(", "),type:"Anime",year:m.year||"",cover:m.images?.jpg?.large_image_url||m.images?.jpg?.image_url||"",url:m.url,description:m.synopsis||"",shelf:"Animes"})).filter(x=>x.title);
    }else if(type==="BL"){
      const norm=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
      const normalizedQuery=norm(query);
      const words=normalizedQuery.split(" ").filter(w=>w.length>1);
      const matchesQuery=(...titles)=>{
        const hay=titles.map(norm).filter(Boolean);
        return hay.some(t=>t===normalizedQuery || t.includes(normalizedQuery) || normalizedQuery.includes(t) || (words.length && words.every(w=>t.includes(w))));
      };
      const localBL=(allCatalogItems.length?allCatalogItems:catalogItems).filter(item=>item.shelf==="BL — Boys' Love"&&matchesQuery(item.title,item.author,item.description));
      let remoteBL=[];
      try{
        const data=await catalogFetch("https://api.jikan.moe/v4/manga?genres=28&q="+encodeURIComponent(query)+"&limit=25&order_by=popularity&sort=asc");
        if(sequence!==catalogSearchSequence)return;
        remoteBL=(data.data||[]).map(m=>({id:"jikan-bl-"+m.mal_id,title:m.title,titleEnglish:m.title_english||"",titleJapanese:m.title_japanese||"",author:(m.authors||[]).map(a=>a.name).join(", "),type:"Mangá",year:m.published?.from?.slice(0,4)||"",cover:m.images?.jpg?.large_image_url||m.images?.jpg?.image_url||"",url:m.url,description:m.synopsis||"",shelf:"BL — Boys' Love"}))
          .filter(x=>x.title&&matchesQuery(x.title,x.titleEnglish,x.titleJapanese,x.author));
      }catch(error){console.warn("BL remoto:",error)}
      const merged=[...localBL.map(item=>({...item,shelf:"BL — Boys' Love"})),...remoteBL];
      const seen=new Set();
      results=merged.filter(item=>{const k=norm(item.title); if(!k||seen.has(k)) return false; seen.add(k); return true;});
    }else if(type==="Mangá"){
      if(byAuthor){
        const people=await catalogFetch("https://api.jikan.moe/v4/people?q="+encodeURIComponent(query)+"&limit=3");
        if(sequence!==catalogSearchSequence)return;
        const matches=(people.data||[]).slice(0,3);
        const batches=await Promise.all(matches.map(person=>catalogFetch("https://api.jikan.moe/v4/people/"+person.mal_id+"/manga").catch(()=>({data:[]}))));
        batches.forEach((batch,index)=>(batch.data||[]).forEach(entry=>{const m=entry.manga||entry;if(m.mal_id)results.push({id:"jikan-"+m.mal_id,title:m.title||"Sem título",author:matches[index].name,type:"Mangá",year:m.published?.from?.slice(0,4)||"",cover:m.images?.jpg?.large_image_url||m.images?.jpg?.image_url||"",url:m.url,description:m.synopsis||""})}));
      }else{
        const normalizeTitle=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
        const jikanSearch=catalogFetch("https://api.jikan.moe/v4/manga?q="+encodeURIComponent(query)+"&limit=15&order_by=popularity&sort=asc").then(data=>(data.data||[]).map(m=>({id:"jikan-"+m.mal_id,title:m.title,author:(m.authors||[]).map(a=>a.name).join(", "),type:"Mangá",year:m.published?.from?.slice(0,4)||"",cover:m.images?.jpg?.large_image_url||m.images?.jpg?.image_url||"",url:m.url,description:m.synopsis||""})).filter(x=>x.title));
        const openLibrarySearch=catalogFetch("https://openlibrary.org/search.json?title="+encodeURIComponent(query)+"&subject=manga&limit=15&fields=key,title,author_name,first_publish_year,cover_i").then(data=>(data.docs||[]).filter(b=>b.title).map(b=>({id:"openlibrary-manga-"+b.key,title:b.title,author:(b.author_name||[]).join(", "),type:"Mangá",year:b.first_publish_year||"",cover:b.cover_i?"https://covers.openlibrary.org/b/id/"+b.cover_i+"-L.jpg":"",url:"https://openlibrary.org"+b.key,description:"Registro bibliográfico do Open Library."})));
        const settled=await Promise.allSettled([jikanSearch,openLibrarySearch]);
        if(sequence!==catalogSearchSequence)return;
        const candidates=settled.flatMap(r=>r.status==="fulfilled"&&Array.isArray(r.value)?r.value:[]);
        const normalizedQuery=normalizeTitle(query);
        results=candidates.filter(x=>{
          const title=normalizeTitle(x.title);
          return title.includes(normalizedQuery)||normalizedQuery.includes(title)||normalizedQuery.split(" ").filter(Boolean).some(word=>word.length>2&&title.includes(word));
        });
        if(!results.length)results=candidates;
      }
    }else{
      const field=byAuthor?"author":"title";
      const subject="comics";
      const url="https://openlibrary.org/search.json?"+field+"="+encodeURIComponent(query)+"&subject="+subject+"&limit=20&fields=key,title,author_name,first_publish_year,cover_i,subject";
      const data=await catalogFetch(url);if(sequence!==catalogSearchSequence)return;
      results=(data.docs||[]).filter(b=>b.title).map(b=>({id:"openlibrary-"+b.key,title:b.title,author:(b.author_name||[]).join(", "),type:"HQ",year:b.first_publish_year||"",cover:b.cover_i?"https://covers.openlibrary.org/b/id/"+b.cover_i+"-L.jpg":"",url:"https://openlibrary.org"+b.key,description:"Registro bibliográfico do Open Library."}));
    }
    const normKey=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
    const seen=new Set();results=results.filter(x=>{const k=normKey(x.title)||x.id; if(!k||seen.has(k))return false;seen.add(k);return true}).slice(0,30);
    if(type==="Mangá"&&!byAuthor)results=groupVolumes(results);
    if(sequence!==catalogSearchSequence)return;
    const withCovers=results.filter(x=>!!x.cover);
    await loadCatalogCoverCache(results);
    if(sequence!==catalogSearchSequence)return;
    renderCatalogResults(results.map(x=>({...x,shelf:x.shelf|| (type==="BL"?"BL — Boys' Love":type==="Anime"?"Animes":type==="Novel chinesa"?"Novels chinesas":"")})));
    if(withCovers.length)cacheCatalogCovers(withCovers);
    $("catalog-status").textContent=results.length+" título(s) encontrado(s). Verificando capas ausentes…";
    const missing=results.filter(x=>!x.cover);
    const enriched=await ensureRealCovers(missing);
    if(sequence!==catalogSearchSequence)return;
    const enrichedWithCovers=enriched.filter(x=>!!x.cover);
    const enrichedIds=new Set(enrichedWithCovers.map(x=>x.id));
    const finalResults=[...withCovers,...enrichedWithCovers,...results.filter(x=>!x.cover&&!enrichedIds.has(x.id))];
    renderCatalogResults(finalResults.map(x=>({...x,shelf:x.shelf||(type==="BL"?"BL — Boys' Love":type==="Anime"?"Animes":type==="Novel chinesa"?"Novels chinesas":"")})));
    $("catalog-status").textContent=finalResults.length+" título(s) encontrado(s); "+(finalResults.filter(x=>x.cover).length)+" com capa disponível.";
    if(!finalResults.length)$("catalog-status").textContent="Nenhum título encontrado. Tente outro termo ou confira a grafia.";
  }catch(error){
    if(sequence!==catalogSearchSequence)return;
    $("catalog-status").textContent=error.name==="AbortError"?"A busca demorou demais. Tente novamente.":"Não foi possível consultar o catálogo agora. "+error.message;
    $("catalog-results").innerHTML='<div class="catalog-empty">Tente novamente em instantes.</div>';
  }finally{if(sequence===catalogSearchSequence)$("catalog-search").disabled=false}
}
$("catalog-search").addEventListener("click",searchCatalog);
$("catalog-type").addEventListener("change",()=>{$("catalog-query").value="";$("catalog-status").textContent="Categoria selecionada. Toque em Explorar para ver as obras."});
$("catalog-query").addEventListener("keydown",e=>{if(e.key==="Enter")searchCatalog()});
$("catalog-results").addEventListener("click",e=>{
  const back=e.target.closest("[data-work-back]");if(back){closeCatalogWork();return}
  const detail=e.target.closest("[data-catalog-detail]");if(detail){openCatalogWork(catalogItems[Number(detail.dataset.catalogDetail)]);return}
  const workAdd=e.target.closest("[data-work-add]");
  if(workAdd){
    const found=catalogItems.find(x=>String(x.id)===workAdd.dataset.workAdd);if(!found)return;
    if(items.some(item=>item.title.toLowerCase()===found.title.toLowerCase()&&item.type===found.type)){$("catalog-status").textContent="Esse título já está na sua biblioteca.";return}
    items.unshift({id:"catalog-"+Date.now()+"-"+Math.random().toString(36).slice(2,7),title:found.title,type:found.type,universe:"",author:found.author,status:"Quero começar",progress:0,total:found.volumes?.length||0,description:found.description||"",link:found.url||"",cover_url:found.cover||"",favorite:false,created:Date.now()});
    save();$("catalog-status").textContent="Adicionado à sua biblioteca.";workAdd.textContent="✓ Adicionado à biblioteca";workAdd.disabled=true;return;
  }
  const button=e.target.closest("[data-catalog-add]");if(!button)return;
  const found=catalogItems[Number(button.dataset.catalogAdd)];if(!found)return;
  if(items.some(item=>item.title.toLowerCase()===found.title.toLowerCase()&&item.type===found.type)){
    $("catalog-status").textContent="Esse título já está na sua biblioteca.";return;
  }
  items.unshift({id:"catalog-"+Date.now()+"-"+Math.random().toString(36).slice(2,7),title:found.title,type:found.type,universe:"",author:found.author,status:"Quero começar",progress:0,total:found.volumes?.length||0,description:(found.description||"")+(found.volumes?.length?" Coleção agrupada com "+found.volumes.length+" volumes: "+found.volumes.map(v=>v.title).join("; "):""),link:found.url||"",cover_url:found.cover||"",favorite:false,created:Date.now()});
  save();$("catalog-status").textContent="Adicionado à sua biblioteca.";
});

async function performSignedInUserSync(user){
  currentUser=user;cloudReady=false;
  $("auth-label").textContent=user?user.email:"Entrar / Criar conta";
  $("auth-logout").hidden=!user;
  if(!user){render();return}
  const [{data:remoteItems,error:itemError},{data:remoteChecks,error:checkError}]=await Promise.all([
    supabase.from("library_items").select("*").eq("user_id",user.id),
    supabase.from("guide_progress").select("*").eq("user_id",user.id)
  ]);
  if(itemError||checkError){$("auth-message").textContent="Não foi possível carregar seus dados. Tente novamente.";console.error(itemError||checkError);return}
  await supabase.from("library_items").delete().eq("user_id",user.id).like("client_id","seed-%");
  const cleanRemoteItems=(remoteItems||[]).filter(row=>!String(row.client_id||"").startsWith("seed-"));
  const remoteMapped=cleanRemoteItems.map(row=>({id:row.client_id||row.id,title:row.title,type:row.type,universe:row.universe,author:row.author,status:row.status,progress:Number(row.progress)||0,total:Number(row.total)||0,description:row.description||"",link:row.link||"",favorite:!!row.favorite,cover_url:row.cover_url||"",created:Number(row.created)||Date.now()}));
  const local=loadItems();
  // Mescla segura: mantém itens locais que não existem no remoto e preserva progresso maior.
  const byId=new Map();
  remoteMapped.forEach(item=>byId.set(String(item.id),item));
  local.forEach(localItem=>{
    const key=String(localItem.id);
    const remote=byId.get(key);
    if(!remote){byId.set(key,localItem);return}
    // Conflito simples: preserva o maior progresso/status mais avançado e campos preenchidos.
    const statusRank={"Quero começar":0,"Em andamento":1,"Pausado":1,"Concluído":2};
    const merged={...remote};
    merged.progress=Math.max(Number(remote.progress)||0,Number(localItem.progress)||0);
    merged.total=Math.max(Number(remote.total)||0,Number(localItem.total)||0);
    merged.favorite=!!remote.favorite||!!localItem.favorite;
    merged.cover_url=remote.cover_url||localItem.cover_url||"";
    merged.description=(remote.description||"").length>=(localItem.description||"").length?remote.description:localItem.description;
    merged.link=remote.link||localItem.link||"";
    merged.universe=remote.universe||localItem.universe||"";
    merged.author=remote.author||localItem.author||"";
    if((statusRank[localItem.status]||0)>(statusRank[remote.status]||0))merged.status=localItem.status;
    if(merged.total>0&&merged.progress>=merged.total)merged.status="Concluído";
    merged.created=Math.min(Number(remote.created)||Date.now(),Number(localItem.created)||Date.now());
    byId.set(key,merged);
  });
  items=Array.from(byId.values()).filter(item=>item&&item.id!=null&&!String(item.id).startsWith("seed-"));
  // Envia ao remoto o que veio do local/mescla (upsert).
  if(items.length){
    const rows=items.map(item=>({user_id:user.id,client_id:String(item.id),title:item.title,type:item.type,universe:item.universe||"",author:item.author||"",status:item.status,progress:Math.max(0,Number(item.progress)||0),total:Math.max(0,Number(item.total)||0),description:item.description||"",link:item.link||"",favorite:!!item.favorite,cover_url:item.cover_url||"",created:Number(item.created)||Date.now()}));
    const {error}=await supabase.from("library_items").upsert(rows,{onConflict:"user_id,client_id"});
    if(error)console.error("Sync merge library:",error);
  }
  const mergedChecks=loadOrderChecks();
  (remoteChecks||[]).forEach(row=>{mergedChecks[row.guide_id+"-"+row.entry_index]=!!row.completed||!!mergedChecks[row.guide_id+"-"+row.entry_index]});
  orderChecks=mergedChecks;
  // Sobe checks locais que ainda não estavam no remoto.
  const checkRows=Object.entries(orderChecks).map(([key,completed])=>{const sep=key.lastIndexOf("-");const guideId=key.slice(0,sep);const entryIndex=Number(key.slice(sep+1));return guideId&&Number.isInteger(entryIndex)&&entryIndex>=0?{user_id:user.id,guide_id:guideId,entry_index:entryIndex,completed:!!completed}:null}).filter(Boolean);
  if(checkRows.length){const {error}=await supabase.from("guide_progress").upsert(checkRows,{onConflict:"user_id,guide_id,entry_index"});if(error)console.error("Sync merge checks:",error)}
  safeStorageSet(STORAGE_KEY,JSON.stringify(items));
  safeStorageSet("ordemverso-order-checks",JSON.stringify(orderChecks));
  cloudReady=true;render();
}
let syncingUserId=null;
let syncingUserPromise=null;
async function syncSignedInUser(user){
  if(!user)return;
  if(syncingUserId===user.id&&syncingUserPromise)return syncingUserPromise;
  syncingUserId=user.id;
  syncingUserPromise=performSignedInUserSync(user);
  try{return await syncingUserPromise}
  finally{if(syncingUserId===user.id){syncingUserId=null;syncingUserPromise=null}}
}
async function authAction(mode){
  const email=$("auth-email").value.trim(),password=$("auth-password").value;
  $("auth-message").textContent="Conectando ao serviço de conta...";
  try{await ensureSupabase()}catch(error){$("auth-message").textContent="A sincronização está indisponível agora. Sua biblioteca local continua funcionando.";console.error(error);return}
  $("auth-message").textContent=mode==="signup"?"Criando sua conta...":"Entrando...";
  let result;
  try{result=mode==="signup"?await supabase.auth.signUp({email,password}):await supabase.auth.signInWithPassword({email,password})}
  catch(error){$("auth-message").textContent="Não foi possível conectar agora. Verifique sua internet e tente novamente.";console.error("Auth request:",error);return}
  if(result.error){$("auth-message").textContent=result.error.message;return}
  if(mode==="signup"&&!result.data.session){$("auth-message").textContent="Conta criada! Verifique seu e-mail para confirmar o cadastro e depois entre.";return}
  $("auth-message").textContent="Conectado!";
  await syncSignedInUser(result.data.user);
  setTimeout(()=>$("auth-dialog").close(),350);
}
$("auth-open").addEventListener("click",()=>{$("auth-message").textContent=currentUser?"Conta conectada: "+currentUser.email:""});
$("auth-close").addEventListener("click",()=>$("auth-dialog").close());
$("auth-signup").addEventListener("click",()=>authAction("signup"));
$("auth-form").addEventListener("submit",e=>{e.preventDefault();authAction("login")});
$("auth-logout").addEventListener("click",async()=>{
  try{if(supabase)await supabase.auth.signOut()}catch(error){console.warn("Logout:",error)}
  currentUser=null;cloudReady=false;
  // Preserva a biblioteca local ao sair (não apaga dados do visitante/dispositivo).
  items=loadItems();
  orderChecks=loadOrderChecks();
  $("auth-label").textContent="Entrar / Criar conta";
  $("auth-logout").hidden=true;
  $("auth-message").textContent="Você saiu da conta. Sua biblioteca local continua neste dispositivo.";
  $("auth-dialog").close();
  render();
});
// O SDK do Supabase é carregado em segundo plano para nunca bloquear a navegação.
ensureSupabase().then(()=>{
  supabase.auth.getSession().then(({data})=>{if(data.session)syncSignedInUser(data.session.user)}).catch(error=>console.error("Auth session:",error));
  supabase.auth.onAuthStateChange((_event,session)=>{if(session?.user&&!currentUser)syncSignedInUser(session.user);if(!session){currentUser=null;cloudReady=false}});
}).catch(error=>console.warn("Sincronização em segundo plano indisponível:",error));

const rawHash=(location.hash||"");
const initialView=rawHash.replace("#/","");
if(rawHash.startsWith("#obra/")){
  activeView="discover";document.querySelectorAll(".nav-item").forEach(x=>x.classList.toggle("active",x.dataset.view===activeView));
}else if(["library","discover","orders","favorites"].includes(initialView)){
  activeView=initialView;document.querySelectorAll(".nav-item").forEach(x=>x.classList.toggle("active",x.dataset.view===activeView));
}
render();
