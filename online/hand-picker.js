// Shared private selection. Ordered indices stay local until the final tap.
globalThis.HandPicker=(()=>{
 let modal,key,picks=[],send;
 const kinds=['openingHand','returnHand','handWait','discardHand','discardWait'];
 const opening=q=>kinds.slice(0,3).includes(q?.kind);
 function close(){
  modal?.close();modal?.remove();modal=null;key=null;picks=[];send=null;
 }
 function node(tag,cls,text){
  const el=document.createElement(tag);el.className=cls;el.textContent=text??'';return el;
 }
 function sync(q,hand,defs,attribute,first,revision,submit,busy=false){
  if(!kinds.includes(q?.kind)){close();return;}
  const next=revision+'-'+q.kind;
  send=submit;
  if(modal&&next===key){modal.querySelector('fieldset').disabled=busy;return;}
  close();key=next;send=submit;
  const offer=q.kind==='openingHand',bottom=q.kind==='returnHand',waiting=q.kind.endsWith('Wait');
  const title=offer?'最初の手札を確認しよう':bottom?'山札の一番下に戻すカードを選んでください':
   waiting?(opening(q)?'相手の手札確定を待っています':'相手が捨てるカードを選んでいます'):'手札の上限は7枚です';
  const hint=offer?(q.count===q.size?'これ以上は引き直せません':!q.count?'1回目のマリガンは無料です':
   '次は開始手札が1枚減ります（'+(q.size-q.count)+'枚で開始）'):
   bottom?'選択順に山札の下へ戻します':waiting?'':('捨てるカードを'+q.required+'枚選んでください');
  modal=node('dialog','handPicker');modal.setAttribute('aria-label',title);
  modal.oncancel=e=>e.preventDefault();
  const body=node('fieldset','hpBody'),list=node('div','hpCards'),foot=node('div','hpCommands');
  const info=node('div','hpInfo'),progress=node('span','hpProgress');
  if(opening(q))info.append(node('div','hpMeta',(first?'先攻':'後攻')+'　マリガン '+q.count+'回　開始手札 '+(q.size-q.required)+'枚'));
  info.append(node('strong','hpTitle',title));
  if(hint)info.append(node('div','hpHint',offer&&q.count<q.size?'全て戻して引き直し ・ '+hint:hint));
  body.append(info);
  if(!waiting||opening(q))body.append(list);
  const choosing=!waiting&&!offer;
  const confirm=node('button','hpCommit',offer?'この手札で開始':bottom?'山札に戻して開始':'捨ててターン終了');
  function update(){
   if(!choosing)return;
   progress.textContent='選択中 '+picks.length+'／'+q.required+'枚';
   confirm.disabled=picks.length!==q.required;
   Array.from(list.children).forEach((el,i)=>{
    const rank=picks.indexOf(i);
    el.setAttribute('aria-pressed',String(rank>=0));
    el.querySelector('b').textContent=rank<0?'○':String(rank+1);
   });
  }
  hand.forEach(({cardId},i)=>{
   const d=defs[cardId],item=node(choosing?'button':'article','hpCard');
   const r=attribute?.requirement(cardId,d);
   const color=r?({red:'赤',blue:'青',neutral:'無'}[r.color]+(r.required||'')+' ・ '):'';
   const stats=d.atk!=null?'　ATK '+d.atk+' / HP '+d.hp:'';
   item.append(node('strong','',cardId),node('small','',color+'コスト '+d.cost+stats),node('span','',d.description||'能力なし。'));
   if(choosing){
    item.prepend(node('b',''));
    item.onclick=()=>{
     const j=picks.indexOf(i);
     if(j>=0)picks.splice(j,1);else if(picks.length<q.required)picks.push(i);
     update();
    };
   }
   list.append(item);
  });
  function commit(type){
   if(key!==next||body.disabled||choosing&&picks.length!==q.required)return;
   body.disabled=true;
   if(!send(type,picks.slice()))body.disabled=false;
  }
  if(!waiting){
   if(offer){
    const again=node('button','hpAgain','マリガン');
    again.disabled=true;
    if(q.count<q.size)setTimeout(()=>{if(again.isConnected)again.disabled=false;},400);
    again.onclick=()=>commit('redrawHand');foot.append(again);
   }else foot.append(progress);
   confirm.onclick=()=>commit(offer?'keepHand':q.kind);
   foot.append(confirm);body.append(foot);
  }
  update();body.disabled=busy;modal.append(body);document.body.append(modal);modal.showModal();
  list.scrollTop=0;
 }
 return {sync,close,opening};
})();
