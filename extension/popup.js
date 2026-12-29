const base="http://localhost:3200", forms="http://localhost:3201"
const el=id=>document.getElementById(id)
const input=el("login"), go=el("go"), error=el("err"), panel=el("detailsBox")
const actions=[...document.querySelectorAll(".seg button")]
let account,polls=[],current,mode=0,timer,serial=0,checked="",busy=false,pending,created,confirmation=false
function setting(name,value){
  const key="orbit:"+account+":"+name
  if(value!==undefined)localStorage.setItem(key,value)
  return localStorage.getItem(key)
}
async function api(body){
  const r=await fetch(base+(body?"/api/polls":"/api/me"),{
    method:body?"POST":"GET",credentials:"include",redirect:"error",
    headers:{"X-Unet":"1","Content-Type":"application/json"},
    body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(12000)
  })
  const data=await r.json()
  if(!r.ok)throw Object.assign(new Error(data.error||"Запрос отклонён"),{status:r.status})
  return data
}
function fail(e,retry){
  error.hidden=false
  error.textContent=e.status===401?"Войдите в Orbit-test в этом браузере":e.status===403?"Нет доступа к опросам или абоненту":e.status?e.message:"Orbit-test недоступен. Проверьте подключение."
  if(e.status===401){
    const open=document.createElement("button")
    open.type="button";open.textContent="Войти в Orbit"
    open.onclick=()=>chrome.tabs.create({url:base})
    error.append(open)
  }
  if(retry||e.status===401||e.status===409){
    const again=document.createElement("button")
    again.type="button";again.textContent="Обновить"
    again.onclick=()=>location.reload()
    error.append(again)
  }
}
function draw(){
  if(!current)return
  const expanded=!panel.hidden
  el("toggle").setAttribute("aria-expanded",String(expanded))
  el("titleText").textContent=expanded?"Выберите опрос":current.definition.title
  el("award").hidden=expanded
  el("award").textContent=current.definition.standard+" ББ"
  el("choices").replaceChildren()
  for(const poll of polls){
    const b=document.createElement("button")
    b.type="button";b.className="item";b.setAttribute("aria-pressed",String(poll===current))
    const text=document.createElement("span"), bonus=document.createElement("strong")
    text.textContent=poll.definition.title;bonus.textContent=poll.definition.standard+" ББ"
    b.append(text,bonus)
    if(poll===current)b.insertAdjacentHTML("beforeend",'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m4 12 5 5 11-11"/></svg>')
    b.onclick=()=>{current=poll;setting("poll",poll.id);confirmation=false;error.hidden=true;lookup()}
    el("choices").append(b)
  }
  actions.forEach((b,i)=>{b.setAttribute("aria-pressed",String(i===mode));b.onclick=()=>{mode=i;setting("mode",i);draw()}})
  const locked=busy||!!pending||!!created
  panel.inert=input.disabled=el("clearBtn").disabled=el("toggle").disabled=locked
  el("update").disabled=locked||installing;go.disabled=installing||busy||!checked||checked!==input.value.trim()
  el("actionText").textContent=busy?(created?"Копируем…":"Создаём…"):created?"Повторить копирование":pending?"Повторить запрос":confirmation?"Подтвердить повтор":"Создать и скопировать"
}
function lookup(){
  const seq=++serial,v=input.value.trim()
  clearTimeout(timer);checked="";confirmation=false;error.hidden=true;draw()
  const hint=el("historyText")
  if(!v||!/^[^\s]{1,100}$/.test(v)){hint.textContent=v?"Проверьте логин без пробелов":"Введите логин для проверки";return}
  hint.textContent="Проверяем историю опросов…"
  timer=setTimeout(async()=>{
    try{
      const {completed,limit}=await api({action:"last",login:v,poll:current.id})
      if(seq!==serial)return
      hint.textContent=completed?"Последний опрос · "+new Date(completed.completed).toLocaleDateString("ru-RU",{timeZone:"Europe/Minsk",day:"numeric",month:"short",year:"numeric"}):"Пройденных опросов нет"
      if(limit){
        error.hidden=false;error.textContent=limit.message
        const again=document.createElement("button")
        again.type="button";again.textContent="Проверить снова";again.onclick=lookup
        error.append(again)
        timer=setTimeout(lookup,Math.min(limit.retryMs+500,2147483647))
        return
      }
      checked=v;draw()
    }catch(e){if(seq===serial){hint.textContent="История недоступна";fail(e,true)}}
  },220)
}
document.querySelector("form").onsubmit=async event=>{
  event.preventDefault()
  if(go.disabled||busy||!current)return
  busy=true;error.hidden=true;draw()
  try{
    if((await api()).login!==account)throw Object.assign(new Error("Аккаунт изменился"),{status:409})
    if(!created){
      const def=current.definition
      pending??={action:"invite",requestKey:crypto.randomUUID(),poll:current.id,revision:current.revision,login:checked,amount:Number(def.standard),expires:new Date(Date.now()+86400000).toISOString(),repeatConfirmed:confirmation}
      const res=await api(pending)
      if(res.repeatWarning){
        pending=null;confirmation=true;error.hidden=false;error.textContent="Абонент уже проходил этот опрос. Создать ещё одну ссылку?";return
      }
      if(!res.token)throw Error("No token")
      const url=forms+"/survey#"+res.token
      created=mode?def.template.replace(/\{(время|ББ|ссылка)\}/g,k=>k==="{время}"?def.minutes+" мин":k==="{ББ}"?def.standard:url):url
      pending=null
    }
    try{await navigator.clipboard.writeText(created)}
    catch{error.hidden=false;error.textContent="Ссылка создана. Не удалось скопировать в буфер обмена. Повторите копирование.";return}
    const message=mode?"Сообщение со ссылкой скопировано":"Ссылка скопирована"
    document.querySelector("form").hidden=true
    el("result").textContent=message;el("toast").hidden=false
    chrome.notifications.create({type:"basic",title:"Orbit",message,iconUrl:"icon.png"}).catch(()=>{})
    setTimeout(()=>window.close(),650)
  }catch(e){
    if(e.status>=400&&e.status<500)pending=null
    fail(e,false)
  }finally{busy=false;draw()}
}
el("closeBtn").onclick=()=>window.close()
el("theme").onclick=()=>localStorage.theme=document.body.classList.toggle("night")?"dark":"light"
document.body.classList.toggle("night",(localStorage.theme|| (matchMedia("(prefers-color-scheme:dark)").matches?"dark":"light"))==="dark")
el("toggle").onclick=()=>{panel.hidden=!panel.hidden;draw()}
el("clearBtn").onclick=()=>{input.value="";input.focus();input.dispatchEvent(new Event("input"))}
input.oninput=()=>{el("source").hidden=true;if(current)lookup()}
new ResizeObserver(()=>{const height=Math.ceil(document.querySelector("main").offsetHeight+outerHeight-innerHeight);if(Math.abs(height-outerHeight)>2)window.resizeTo(outerWidth,Math.min(screen.availHeight,height))}).observe(document.querySelector("main"))
async function start(){
  el("actionText").textContent="Загрузка…";el("historyText").textContent="Подключаемся к Orbit…"
  const id=location.hash.slice(1),saved=(await chrome.storage.session.get(id))[id]
  if(saved){input.value=saved;el("source").hidden=false;await chrome.storage.session.remove(id)}
  input.focus()
  account=(await api()).login
  polls=(await api({action:"list",skipLinks:true})).surveys.filter(p=>p.enabled)
  current=polls.find(p=>String(p.id)===setting("poll"))||polls[0]
  if(!current)throw Object.assign(Error("Нет активных опросов"),{status:409})
  mode=Number(setting("mode"))===1?1:0
  lookup()
}
start().catch(e=>{el("historyText").textContent="Создание недоступно";el("actionText").textContent="Создать и скопировать";fail(e,true)})

const update=el("update"),info=el("updateInfo")
let installing=false
const checkButton=el("heading")
checkButton.onclick=async()=>{
  if(installing)return
  checkButton.disabled=true
  info.hidden=false
  info.textContent="Проверяем обновления…"
  try{
    const result=await chrome.runtime.sendMessage({action:"check"})
    if(!result?.ok)throw Error()
    await showUpdate()
    info.textContent=result.upgrade?"Доступна версия "+result.upgrade:"Установлена последняя версия · "+chrome.runtime.getManifest().version
  }catch{
    info.textContent="Не удалось проверить обновления. Проверьте подключение и регистрацию Orbit Updater."
  }finally{checkButton.disabled=false}
}
async function showUpdate(){
  const {upgrade}=await chrome.storage.local.get("upgrade")
  if(installing)return
  const visible=!!upgrade&&upgrade!==chrome.runtime.getManifest().version
  update.hidden=!visible
  el("heading").hidden=visible
  if(!visible)return
  update.textContent="Обновить до "+upgrade
  update.onclick=async()=>{
    if(busy||pending||created||installing)return
    installing=true
    update.disabled=true
    go.disabled=true
    info.hidden=false
    info.textContent="Проверяем подпись и устанавливаем обновление…"
    try{
      if(await chrome.runtime.sendMessage({action:"install",version:upgrade})){
        info.textContent="Обновление установлено. Перезапускаем расширение…"
        setTimeout(()=>window.close(),350)
        return
      }
    }catch{}
    installing=false
    update.disabled=false
    draw()
    info.textContent="Не удалось обновить расширение. Проверьте подключение и регистрацию Orbit Updater."
  }
}
chrome.storage.onChanged.addListener(changes=>{if(changes.upgrade)showUpdate()})
showUpdate()
chrome.runtime.sendMessage({action:"schedule"}).catch(()=>{})

