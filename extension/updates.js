const host="by.orbit.test.updater"
const version=chrome.runtime.getManifest().version
async function refresh(){
  try{
    const result=await chrome.runtime.sendNativeMessage(host,{action:"check"})
    if(!result.ok)throw Error()
    await chrome.storage.local.set({upgrade:result.version===version?null:result.version,checkedAt:Date.now()})
  }catch{
    await chrome.storage.local.set({checkedAt:Date.now()-5.75*3600000})
  }
}
async function schedule(){
  if(!await chrome.alarms.get("updates"))await chrome.alarms.create("updates",{periodInMinutes:360})
  const {checkedAt}=await chrome.storage.local.get("checkedAt")
  if(!checkedAt||Date.now()-checkedAt>=21600000)await refresh()
}
chrome.alarms.onAlarm.addListener(a=>{if(a.name==="updates")refresh()})
chrome.runtime.onStartup.addListener(schedule)
chrome.runtime.onInstalled.addListener(schedule)
chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
  if(sender.url?.split("#")[0]!==chrome.runtime.getURL("popup.html"))return
  if(msg.action==="schedule"){schedule();return}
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
  await chrome.storage.local.remove("updatedTo")
  chrome.notifications.create({type:"basic",title:"Orbit Test",message:"Расширение обновлено до "+version,iconUrl:"icon.png"})
})
