const host="by.orbit.test.updater"
const version=chrome.runtime.getManifest().version
const interval=5
function newer(value){
  if(typeof value!=="string" || !/^\d{1,5}(?:\.\d{1,5}){2,3}$/.test(value))return false
  const next=value.split(".").map(Number),current=version.split(".").map(Number)
  const diff=next.findIndex((v,i)=>v!==(current[i]??0))
  return diff>=0 && next[diff]>(current[diff]??0)
}
let checking
function refresh(){
  if(checking)return checking
  checking=checkVersion().finally(()=>{checking=null})
  return checking
}
async function checkVersion(){
  try{
    const result=await chrome.runtime.sendNativeMessage(host,{action:"check"})
    if(!result.ok)throw Error()
    const upgrade=newer(result.version)?result.version:null
    const old=await chrome.storage.local.get("upgrade")
    await chrome.storage.local.set({upgrade,checkedAt:Date.now()})
    await chrome.action.setBadgeText({text:upgrade?"↑":""})
    if(upgrade && old.upgrade!==upgrade){
      chrome.notifications.create("orbit-upgrade",{type:"basic",title:"Orbit Test · доступно обновление",message:"Откройте расширение, чтобы установить "+upgrade,iconUrl:"icon.png"}).catch(()=>{})
    }
    return {ok:true,upgrade}
  }catch{return {ok:false}}
}
async function schedule(){
  const alarm=await chrome.alarms.get("updates")
  if(alarm?.periodInMinutes!==interval)await chrome.alarms.create("updates",{periodInMinutes:interval})
  const {checkedAt}=await chrome.storage.local.get("checkedAt")
  if(!checkedAt||Date.now()-checkedAt>=interval*60000)await refresh()
}
chrome.runtime.onMessageExternal.addListener((message,sender,reply)=>{
  if(sender.origin!=="http://localhost:3200" || sender.frameId!==0 || message?.action!=="testRelease" ||
    !newer(message.version))return
  chrome.storage.session.get("signal").then(async({signal})=>{
    if(signal===message.version){reply({ok:true});return}
    await chrome.storage.session.set({signal:message.version})
    const result=await refresh()
    reply(result)
    if(!result.ok||!result.upgrade)await chrome.alarms.create("retryRelease",{delayInMinutes:1})
  })
  return true
})
chrome.alarms.onAlarm.addListener(a=>{if(a.name==="updates"||a.name==="retryRelease")refresh()})
chrome.runtime.onStartup.addListener(schedule)
chrome.runtime.onInstalled.addListener(async()=>{
  const {upgrade}=await chrome.storage.local.get("upgrade")
  if(upgrade&&!newer(upgrade)){
    await chrome.storage.local.remove("upgrade")
    await chrome.action.setBadgeText({text:""})
  }
  await schedule()
})
chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
  if(sender.url?.split("#")[0]!==chrome.runtime.getURL("popup.html"))return
  if(msg.action==="schedule"){schedule();return}
  if(msg.action==="check"){refresh().then(reply);return true}
  if(msg.action!=="install")return
  chrome.runtime.sendNativeMessage(host,{action:"install",version:msg.version}).then(async r=>{
    if(!r.ok||r.version!==msg.version){reply(false);return}
    await chrome.storage.local.set({upgrade:null,updatedTo:r.version,checkedAt:Date.now()})
    reply(true)
    setTimeout(()=>chrome.runtime.reload(),500)
  }).catch(()=>reply(false))
  return true
})
chrome.storage.local.get("updatedTo").then(async data=>{
  if(data.updatedTo!==version)return
  await chrome.action.setBadgeText({text:""})
  await chrome.storage.local.remove("updatedTo")
  chrome.notifications.create({type:"basic",title:"Orbit Test",message:"Расширение обновлено до "+version,iconUrl:"icon.png"})
})
