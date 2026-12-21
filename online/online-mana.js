'use strict';
globalThis.OnlineMana=(()=>{
 const active=new URLSearchParams(location.search).get('mode')==='attribute-mana';
 if(!active)return {active,sync(){},confirm:(_,o,commit)=>commit(o)};
 const $=id=>document.getElementById(id),{Core,definitions:D,versions}=B2Runtime,M=Core.attributeMana;
 const names={red:'赤',blue:'青',neutral:'無'},select=$('trialDeck');
 const rules=B2Protocol.deckRules(D),{presets,isV82Default}=AttributeManaDecks;
 versions.protocol='ct-attribute-'+$('buildLabel').textContent.trim();
 document.body.classList.add('onlineTrial');
 $('onlineHeader').querySelector('strong').textContent='属性マナ・オンライン試験';
 $('deckHelp').hidden=true;$('trialLobby').hidden=false;
 const storage=()=>JSON.parse(localStorage.getItem('cardTacticsAttributeMana:trialDecksV1')||'{}');
 for(const [key,d] of Object.entries(presets))select.add(new Option(d.name,key));
 try{const id=storage()?.player;select.value=Object.hasOwn(presets,id)?id:'mixed';}catch{}
 let staged=null,scope='';
 function refresh(){
  const id=select.value;
  let ids=null;
  try{
   const data=storage(),edit=data.edited?.[id];
   const counts=edit===undefined||data.version!==2&&isV82Default(id,edit)?presets[id].counts:edit;
   if(Object.entries(counts).every(([k,n])=>M.colorOf(k)&&Number.isInteger(n)&&n>=0&&n<=4))
    ids=rules.toCardIds(counts);
  }catch{}
  $('onlineActiveDeck').textContent=ids?presets[id].name+'・40枚（試作の保存内容）':'読み込めないか40枚になっていません。試作の編成を確認してください。';
  return ids;
 }
 select.onchange=refresh;
 const dialog=document.createElement('dialog');dialog.className='trialDialog';document.body.append(dialog);
 function open(title,lines,items=[]){
  const h=document.createElement('h3');h.textContent=title;dialog.replaceChildren(h);
  for(const l of lines){const p=document.createElement('p');p.textContent=l;dialog.append(p);}
  for(const [text,fn] of [...items,[items.length?'取消':'閉じる',()=>{}]]){
   const b=document.createElement('button');b.type='button';b.textContent=text;
   b.onclick=()=>{if(!dialog.open)return;dialog.close();fn();};dialog.append(b);
  }
  dialog.showModal();
 }
 function cost(id){
  const r=M.requirement(id,D[id]);
  return names[r.color]+'・計'+r.cost+'（'+(r.required?names[r.color]+r.required+'必須':'任意')+'）';
 }
 const split=p=>M.colors.map(k=>names[k]+p[k]).join(' ');
 function confirm(v,o,commit){
  const variants=B2Protocol.variants(Core,v,v.viewer,D,o);
  if(o.action.type==='charge_mana'){
   open('マナにする',[o.action.cardId+' → '+names[M.colorOf(o.action.cardId)]+'＋1'],[['確定',()=>commit(o)]]);
  }else if(variants.length===1)commit(variants[0]);
  else if(variants.length){
   const pool=v.players[v.viewer].attributeMana.available;
   open('支払いを選択',['使用前　'+split(pool)],variants.map((opt,i)=>[
    (i===0?'標準　':'')+split(opt.action.payment)+' → 残り '+split(Object.fromEntries(M.colors.map(k=>[k,pool[k]-opt.action.payment[k]]))),
    ()=>commit(opt)]));
  }
 }
 function sync(s){
  const v=s.view,next=[v?.revision,s.status,s.inFlight,s.waitingRecovery].join('/');
  if(scope!==next&&dialog.open)dialog.close();
  scope=next;
  if(!v)return;
  for(const own of [true,false]){
   const p=v.players[own?v.viewer:v.viewer==='p'?'c':'p'],m=p.attributeMana;
   const parent=$(own?'ownMana':'enemyMana').parentElement;
   let b=parent.querySelector('.trialPool');
   if(!b){b=document.createElement('button');b.className='trialPool';parent.append(b);}
   const label=M.colors.map(k=>names[k]+m.available[k]+'/'+m.total[k]).join(' ')+(m.used?' 済':p.maxMana>=10?' 満':' 可');
   b.setAttribute('aria-label',(own?'自分':'相手')+'のマナ '+label);
   b.replaceChildren();
   for(const k of M.colors){
    const badge=document.createElement('span');badge.className=k;
    badge.textContent=names[k]+m.available[k];b.append(badge);
   }
   b.append(label.slice(-1));
   b.disabled=!!v.choice||!!v.gameOver||s.status!=='connected';
   b.onclick=()=>{
    if(!NormalGameUI.turnPresentationBusy())open((own?'自分':'相手')+'のマナ領域',['未使用／総量　'+label,...m.cards.map(c=>names[M.colorOf(c.cardId)]+'　'+c.cardId),'効果による無属性 '+(p.maxMana-m.cards.length)]);
   };
  }
 }
 return {active,refresh,stage(){staged=refresh();return !!staged;},deck:()=>staged||refresh(),sync,confirm,cost};
})();
