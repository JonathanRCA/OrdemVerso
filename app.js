const STORAGE_KEY = "ordemverso-library-v1";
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
const starterItems = [
  {id:"seed-1",title:"Batman: Ano Um",type:"HQ",universe:"DC",author:"Frank Miller e David Mazzucchelli",status:"Quero começar",progress:0,total:4,description:"Uma releitura das origens do Batman.",link:"https://www.dc.com/characters/batman",favorite:true,created:1},
  {id:"seed-2",title:"Lanterna Verde: Renascimento",type:"HQ",universe:"DC",author:"Geoff Johns",status:"Em andamento",progress:2,total:6,description:"O retorno de Hal Jordan ao universo dos Lanternas.",link:"https://www.dc.com/characters/green-lantern",favorite:false,created:2},
  {id:"seed-3",title:"One Piece",type:"Mangá",universe:"One Piece",author:"Eiichiro Oda",status:"Em andamento",progress:35,total:0,description:"A jornada de Luffy e sua tripulação em busca do lendário tesouro.",link:"https://www.viz.com/one-piece",favorite:true,created:3},
  {id:"seed-4",title:"Jujutsu Kaisen",type:"Mangá",universe:"Jujutsu Kaisen",author:"Gege Akutami",status:"Quero começar",progress:0,total:0,description:"Feiticeiros enfrentam maldições perigosas.",link:"https://www.viz.com/jujutsu-kaisen",favorite:false,created:4},
  {id:"seed-5",title:"Frieren e a Jornada para o Além",type:"Anime",universe:"Frieren",author:"Madhouse",status:"Concluído",progress:28,total:28,description:"Uma elfa reflete sobre o tempo e os laços deixados por uma aventura.",link:"https://frieren-anime.jp/",favorite:true,created:5},
  {id:"seed-6",title:"Mob Psycho 100",type:"Anime",universe:"Mob Psycho",author:"Bones",status:"Concluído",progress:37,total:37,description:"Um jovem paranormal aprende a lidar com suas emoções.",link:"https://mobpsycho100.com/",favorite:false,created:6},
  {id:"seed-7",title:"Superman: As Quatro Estações",type:"HQ",universe:"DC",author:"Jeph Loeb e Tim Sale",status:"Pausado",progress:1,total:4,description:"Uma história sensível sobre o início da jornada do Superman.",link:"https://www.dc.com/characters/superman",favorite:false,created:7},
  {id:"seed-8",title:"Chainsaw Man",type:"Mangá",universe:"Chainsaw Man",author:"Tatsuki Fujimoto",status:"Quero começar",progress:0,total:0,description:"Um jovem caçador de demônios ganha uma nova vida inesperada.",link:"https://www.viz.com/chainsaw-man",favorite:false,created:8}
];
let items = loadItems();
let activeView = "library";
let quickStatus = "Todos";
let activeGuideId = window.ORDER_GUIDES?.[0]?.id || null;
let orderChecks = loadOrderChecks();
function loadOrderChecks(){try{return JSON.parse(localStorage.getItem("ordemverso-order-checks")||"{}")}catch{return {}}}
function saveOrderChecks(){localStorage.setItem("ordemverso-order-checks",JSON.stringify(orderChecks))}
const $ = (id) => document.getElementById(id);
function loadItems(){try{const saved=localStorage.getItem(STORAGE_KEY);return saved?JSON.parse(saved):starterItems.slice()}catch{return starterItems.slice()}}
function save(){
  localStorage.setItem(STORAGE_KEY,JSON.stringify(items));
  render();
  if(currentUser&&cloudReady&&supabase){
    cloudSaving=cloudSaving.then(async()=>{
      const rows=items.map(item=>({user_id:currentUser.id,client_id:String(item.id),title:item.title,type:item.type,universe:item.universe||"",author:item.author||"",status:item.status,progress:item.progress||0,total:item.total||0,description:item.description||"",link:item.link||"",favorite:!!item.favorite,created:item.created||Date.now()}));
      if(rows.length){const {error}=await supabase.from("library_items").upsert(rows,{onConflict:"user_id,client_id"});if(error)console.error("Cloud save:",error)}
    }).catch(error=>console.error("Cloud save:",error));
  }
}
function escapeHTML(value=""){return String(value).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function progressPercent(item){if(item.total>0)return Math.min(100,Math.round(item.progress/item.total*100));return item.status==="Concluído"?100:0}
function renderStats(){
  $("stat-total").textContent=items.length;
  $("stat-done").textContent=items.filter(x=>x.status==="Concluído").length;
  $("stat-progress").textContent=items.filter(x=>x.status==="Em andamento").length;
  $("stat-planned").textContent=items.filter(x=>x.status==="Quero começar").length;
  $("count-hq").textContent=items.filter(x=>x.type==="HQ").length;
  $("count-manga").textContent=items.filter(x=>x.type==="Mangá").length;
  $("count-anime").textContent=items.filter(x=>x.type==="Anime").length;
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
function renderCards(){
  const list=getVisibleItems();$("title-grid").innerHTML=list.map(item=>{
    const percent=progressPercent(item),kind=item.type==="HQ"?"cover-hq":item.type==="Mangá"?"cover-manga":"cover-anime";
    const statusClass=item.status==="Concluído"?"done":item.status==="Em andamento"?"progress":"";
    const progressText=item.total>0?item.progress+" / "+item.total:(item.status==="Concluído"?"Finalizado":item.progress+" registrados");
    return `<article class="title-card"><div class="cover ${kind}"><span class="cover-tag">${escapeHTML(item.type.toUpperCase())}</span><div class="cover-word">${escapeHTML(item.title)}</div></div><div class="card-content"><div class="card-top"><h3 class="card-title">${escapeHTML(item.title)}</h3><button class="favorite-btn ${item.favorite?"active":""}" data-favorite="${item.id}" title="Favoritar">${item.favorite?"♥":"♡"}</button></div><div class="card-meta">${escapeHTML(item.universe||"Sem universo")} · ${escapeHTML(item.author||"Autor não informado")}</div><div class="status-line"><span class="status-pill ${statusClass}">${escapeHTML(item.status)}</span><span>${progressText}</span></div><div class="progress-track"><div class="progress-fill" style="width:${percent}%"></div></div><div class="card-actions"><button data-edit="${item.id}">Editar</button><button data-next="${item.id}">Atualizar progresso</button>${item.link?'<button data-link="'+escapeHTML(item.id)+'">Link oficial ↗</button>':""}</div></div></article>`;
  }).join("");
  $("empty-state").hidden=list.length!==0;
}
function render(){
  renderStats();
  const isOrders=activeView==="orders";
  $("library-section").hidden=isOrders;
  $("orders-section").hidden=!isOrders;
  document.querySelector(".welcome").hidden=isOrders;
  document.querySelector(".stats-grid").hidden=isOrders;
  if(isOrders){renderOrderGuides();renderOrderDetail();}else renderCards();
  const names={library:"Minha biblioteca",discover:"Explorar",orders:"Ordens de leitura",favorites:"Favoritos"};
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
  const item={id:id||"item-"+Date.now(),title:$("field-title").value.trim(),type:$("field-type").value,status:$("field-status").value,universe:$("field-universe").value.trim(),author:$("field-author").value.trim(),progress:Math.max(0,Number($("field-progress").value)||0),total:Math.max(0,Number($("field-total").value)||0),link:$("field-link").value.trim(),description:$("field-description").value.trim(),favorite:false,created:Date.now()};
  if(item.total>0)item.progress=Math.min(item.progress,item.total);
  const old=items.find(x=>x.id===id);if(old)item.favorite=old.favorite;
  if(id)items=items.map(x=>x.id===id?item:x);else items.unshift(item);
  save();$("title-dialog").close();
});
$("title-grid").addEventListener("click",e=>{
  const fav=e.target.closest("[data-favorite]");if(fav){const item=items.find(x=>x.id===fav.dataset.favorite);item.favorite=!item.favorite;save();return}
  const edit=e.target.closest("[data-edit]");if(edit){openDialog(items.find(x=>x.id===edit.dataset.edit));return}
  const next=e.target.closest("[data-next]");if(next){const item=items.find(x=>x.id===next.dataset.next);if(item.total>0)item.progress=Math.min(item.total,item.progress+1);else item.progress++;if(item.total>0&&item.progress>=item.total)item.status="Concluído";else item.status="Em andamento";save();return}
  const link=e.target.closest("[data-link]");if(link){const item=items.find(x=>x.id===link.dataset.link);if(item?.link)window.open(item.link,"_blank","noopener,noreferrer")}
});
$("search-input").addEventListener("input",renderCards);
["type-filter","status-filter","sort-filter"].forEach(id=>$(id).addEventListener("change",renderCards));
document.querySelectorAll(".chip").forEach(chip=>chip.addEventListener("click",()=>{quickStatus=chip.dataset.status;document.querySelectorAll(".chip").forEach(c=>c.classList.toggle("selected",c===chip));$("status-filter").value="Todos";renderCards()}));
document.querySelectorAll(".nav-item,[data-view]").forEach(btn=>btn.addEventListener("click",()=>{activeView=btn.dataset.view;quickStatus="Todos";document.querySelectorAll(".nav-item").forEach(x=>x.classList.toggle("active",x.dataset.view===activeView));document.querySelectorAll(".chip").forEach(c=>c.classList.toggle("selected",c.dataset.status==="Todos"));$("status-filter").value="Todos";render()}));
document.querySelector(".brand")?.addEventListener("click",e=>{e.preventDefault();activeView="library";quickStatus="Todos";document.querySelectorAll(".nav-item").forEach(x=>x.classList.toggle("active",x.dataset.view==="library"));$("status-filter").value="Todos";render();window.scrollTo({top:0,behavior:"smooth"})});
document.querySelectorAll("[data-filter-type]").forEach(btn=>btn.addEventListener("click",()=>{$("type-filter").value=btn.dataset.filterType;activeView="library";render()}));
$("clear-filters").addEventListener("click",()=>{$("search-input").value="";$("type-filter").value="Todos";$("status-filter").value="Todos";$("sort-filter").value="recent";quickStatus="Todos";document.querySelectorAll(".chip").forEach(c=>c.classList.toggle("selected",c.dataset.status==="Todos"));render()});
$("theme-toggle").addEventListener("click",()=>document.body.classList.toggle("light-mode"));

function renderOrderGuides(){
 const query=($("order-search").value||"").toLocaleLowerCase("pt-BR");const universe=$("order-universe").value||"Todos";
 const guides=(window.ORDER_GUIDES||[]).filter(g=>(universe==="Todos"||g.universe===universe)&&[g.title,g.universe,g.creator,g.description].join(" ").toLocaleLowerCase("pt-BR").includes(query));
 $("order-guide-list").innerHTML=guides.length?guides.map(g=>`<button class="guide-choice ${g.id===activeGuideId?"active":""}" data-guide="${g.id}"><span class="guide-type">${escapeHTML(g.universe)} · ${escapeHTML(g.type)}</span><strong>${escapeHTML(g.title)}</strong><small>${escapeHTML(g.years)} · ${g.entries.length} etapas</small></button>`).join(""):'<div class="order-empty">Nenhum guia encontrado.</div>';
}
function renderOrderDetail(){
 const guide=(window.ORDER_GUIDES||[]).find(g=>g.id===activeGuideId);if(!guide){$("order-detail").innerHTML='<div class="order-empty">Selecione um guia para ver a ordem.</div>';return}
 const done=guide.entries.filter((entry,i)=>orderChecks[guide.id+"-"+i]).length;const pct=Math.round(done/guide.entries.length*100);let lastPhase="";let body="";
 guide.entries.forEach((entry,i)=>{if(entry.phase!==lastPhase){body+=`<h4 class="order-phase">${escapeHTML(entry.phase)}</h4>`;lastPhase=entry.phase}const key=guide.id+"-"+i;const checked=!!orderChecks[key];const optional=/opcional|complementar|paralelo/i.test(entry.kind);body+=`<article class="order-entry ${checked?"completed":""}"><input class="order-check" type="checkbox" data-order-check="${key}" ${checked?"checked":""} aria-label="Marcar ${escapeHTML(entry.title)} como concluído"><div><div class="entry-title">${escapeHTML(entry.title)}</div><div class="entry-detail">${escapeHTML(entry.detail)}</div><div class="entry-meta"><span>${escapeHTML(entry.year)}</span><span>${escapeHTML(entry.author)}</span></div><a class="entry-link" href="${escapeHTML(entry.link)}" target="_blank" rel="noopener noreferrer">Detalhes e referência ↗</a></div><span class="entry-kind ${optional?"optional":""}">${escapeHTML(entry.kind)}</span></article>`});
 $("order-detail").innerHTML=`<div class="order-detail-head"><div class="eyebrow">${escapeHTML(guide.universe)} · GUIA DE ${escapeHTML(guide.type)}</div><h3>${escapeHTML(guide.title)}</h3><p>${escapeHTML(guide.description)}</p><div class="guide-meta"><span>${escapeHTML(guide.years)}</span><span>${escapeHTML(guide.creator)}</span><span>${escapeHTML(guide.level)}</span></div></div><div class="guide-progress"><div class="guide-progress-top"><span>Seu progresso neste guia</span><strong>${done}/${guide.entries.length} etapas · ${pct}%</strong></div><div class="guide-progress-track"><div class="guide-progress-fill" style="width:${pct}%"></div></div></div><div class="order-entries">${body}</div><div class="order-sources"><strong>FONTES E LEITURAS DE REFERÊNCIA</strong>${guide.sources.map(s=>`<a href="${escapeHTML(s.url)}" target="_blank" rel="noopener noreferrer">${escapeHTML(s.label)} ↗</a>`).join("")}</div>`;
}
$("order-guide-list").addEventListener("click",e=>{const btn=e.target.closest("[data-guide]");if(!btn)return;activeGuideId=btn.dataset.guide;renderOrderGuides();renderOrderDetail()});
$("order-detail").addEventListener("change",e=>{const check=e.target.closest("[data-order-check]");if(!check)return;orderChecks[check.dataset.orderCheck]=check.checked;saveOrderChecks();renderOrderDetail()});
$("order-search").addEventListener("input",renderOrderGuides);$("order-universe").addEventListener("change",renderOrderGuides);


async function syncSignedInUser(user){
  currentUser=user;cloudReady=false;
  $("auth-label").textContent=user?user.email:"Entrar / Criar conta";
  $("auth-logout").hidden=!user;
  if(!user){render();return}
  const [{data:remoteItems,error:itemError},{data:remoteChecks,error:checkError}]=await Promise.all([
    supabase.from("library_items").select("*").eq("user_id",user.id),
    supabase.from("guide_progress").select("*").eq("user_id",user.id)
  ]);
  if(itemError||checkError){$("auth-message").textContent="Não foi possível carregar seus dados. Tente novamente.";console.error(itemError||checkError);return}
  if(remoteItems.length){
    items=remoteItems.map(row=>({id:row.client_id||row.id,title:row.title,type:row.type,universe:row.universe,author:row.author,status:row.status,progress:row.progress,total:row.total,description:row.description,link:row.link,favorite:row.favorite,created:Number(row.created)}));
  }else{
    const local=localStorage.getItem(STORAGE_KEY);
    if(local){
      try{items=JSON.parse(local)}catch{items=[]}
      if(items.length){
        const rows=items.map(item=>({user_id:user.id,client_id:String(item.id),title:item.title,type:item.type,universe:item.universe||"",author:item.author||"",status:item.status,progress:item.progress||0,total:item.total||0,description:item.description||"",link:item.link||"",favorite:!!item.favorite,created:item.created||Date.now()}));
        const {error}=await supabase.from("library_items").upsert(rows,{onConflict:"user_id,client_id"});
        if(error)console.error("Import local library:",error);
      }
    }else items=[];
  }
  orderChecks={};
  remoteChecks.forEach(row=>{orderChecks[row.guide_id+"-"+row.entry_index]=row.completed});
  localStorage.setItem(STORAGE_KEY,JSON.stringify(items));
  localStorage.setItem("ordemverso-order-checks",JSON.stringify(orderChecks));
  cloudReady=true;render();
}
async function authAction(mode){
  const email=$("auth-email").value.trim(),password=$("auth-password").value;
  $("auth-message").textContent="Conectando ao serviço de conta...";
  try{await ensureSupabase()}catch(error){$("auth-message").textContent="A sincronização está indisponível agora. Sua biblioteca local continua funcionando.";console.error(error);return}
  $("auth-message").textContent=mode==="signup"?"Criando sua conta...":"Entrando...";
  const result=mode==="signup"?await supabase.auth.signUp({email,password}):await supabase.auth.signInWithPassword({email,password});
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
$("auth-logout").addEventListener("click",async()=>{if(supabase)await supabase.auth.signOut();currentUser=null;cloudReady=false;localStorage.removeItem(STORAGE_KEY);localStorage.removeItem("ordemverso-order-checks");$("auth-label").textContent="Entrar / Criar conta";$("auth-logout").hidden=true;$("auth-dialog").close();items=starterItems.slice();orderChecks={};render()});
// O SDK do Supabase é carregado em segundo plano para nunca bloquear a navegação.
ensureSupabase().then(()=>{
  supabase.auth.getSession().then(({data})=>{if(data.session)syncSignedInUser(data.session.user)}).catch(error=>console.error("Auth session:",error));
  supabase.auth.onAuthStateChange((_event,session)=>{if(session?.user&&!currentUser)syncSignedInUser(session.user);if(!session){currentUser=null;cloudReady=false}});
}).catch(error=>console.warn("Sincronização em segundo plano indisponível:",error));

render();
