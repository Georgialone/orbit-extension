chrome.runtime.onInstalled.addListener(()=>{
  chrome.contextMenus.removeAll(()=>chrome.contextMenus.create({
    id:"invite",title:"Orbit — Создать ссылку",contexts:["page","selection"],
    documentUrlPatterns:["http://*/*","https://*/*"]
  }))
})
async function openInvite(text=""){
  const id=crypto.randomUUID()
  const value=text.trim()
  if(/^\S{1,100}$/.test(value))await chrome.storage.session.set({[id]:value})
  await chrome.windows.create({type:"popup",url:chrome.runtime.getURL("popup.html#"+id),width:440,height:430,focused:true})
}
chrome.contextMenus.onClicked.addListener(info=>{
  if(info.menuItemId==="invite")openInvite(info.selectionText)
})
chrome.action.onClicked.addListener(()=>openInvite())
importScripts("updates.js")
