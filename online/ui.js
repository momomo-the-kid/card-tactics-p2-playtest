'use strict';
// The normal presenter consumes the authenticated owner view only. GameCore on
// the host remains the sole source of legal actions, effects and confirmed state.
(()=>{
 const $=id=>document.getElementById(id),D=B2Runtime.definitions,C=B2Runtime.Core,N=NormalGameUI;
 N.createVisualSettings({includeCPU:false});const updateHandScroll=N.bindHandScroll(),updateInfoScroll=N.bindInfoScroll();
 const opposite=s=>s==='p'?'c':'p';
 let state=null,selected=null,source=null,target=null,mode='combat',lastRevision=null,lastStatus=null,hadMatch=false,renderedRevision=null,renderGeneration=0;
 N.bindReader({definitions:D,grave:side=>state.view.players[side].graveyard,
  label:side=>side===state.view.viewer?'あなた':'相手',
  blocked:()=>!state?.view||state.status!=='connected'||state.waitingRecovery||state.aborted||state.view.gameOver||state.view.choice});
 function clear(){if($('infoContent'))$('infoContent').scrollTop=0;selected=null;source=null;target=null;mode='combat';}
 const usable=()=>!!state?.view&&state.status==='connected'&&!state.inFlight&&!state.view.gameOver&&!state.aborted&&!N.turnPresentationBusy();
 // Presentation only: the existing usable()/submit guards remain authoritative.
 let responseTimer=null,responseSlow=false;
 const awaitingResponse=()=>!!state?.view&&state.status==='connected'&&state.inFlight&&!state.view.gameOver&&!state.aborted&&!state.view.surrenderPending;
 function renderRequestStatus(){
  const awaiting=awaitingResponse(),label=$('requestStatus');
  $('match').classList.toggle('awaiting-response',awaiting);$('match').setAttribute('aria-busy',String(awaiting));
  if(!awaiting){clearTimeout(responseTimer);responseTimer=null;responseSlow=false;}
  else if(responseTimer===null&&!responseSlow)responseTimer=setTimeout(()=>{responseTimer=null;if(awaitingResponse()){responseSlow=true;renderRequestStatus();}},1500);
  label.textContent=awaiting?(responseSlow?'応答待ち・操作停止中':'送信中…'):'';
  label.classList.toggle('slow-response',awaiting&&responseSlow);
 }

 function button(text,fn,disabled=false){const b=document.createElement('button');b.type='button';b.textContent=text;b.disabled=disabled;b.onclick=fn;return b;}
 function detailScope(){return JSON.stringify([state?.view?.revision,selected,source,mode,state?.status,state?.inFlight]);}
 function choose(o){if(o&&usable()){
  const v=state.view;
  OnlineMana.confirm(v,o,item=>{
   if(!usable()||state.view.revision!==v.revision||!state.view.options.some(x=>x.choiceId===o.choiceId))return;
   const result=B3Poc.choose(item.choiceId);if(result&&!result.ok){N.setNotice('操作を確定できませんでした：'+result.code,detailScope());renderInfo();}});}}
 function belongs(o,v){const a=o.action;if(v.choice)return ['chooseTokenCell','chooseEffectCell','chooseGuardian'].includes(a.type);if(!selected)return false;
  if(selected.kind==='card')return a.type!=='charge_mana'&&a.instanceId===selected.id;
  if(selected.kind==='piece')return v.board[selected.cell]?.side===v.viewer&&(a.from===selected.cell||a.sourceInstanceId===v.board[selected.cell]?.sourceInstanceId)&&((mode==='heal'||N.paidAbilitySelection(mode))?a.abilityId===mode:mode==='ability'?a.type==='activate_ability'&&a.abilityId==='sorcerer_bolt':['move','attack_creature','attack_king'].includes(a.type));
  return selected.kind==='king'&&selected.side===v.viewer&&a.abilityId===(mode==='wind'?'royal_wind':mode==='ability'?'awaken_attack':null);
 }
 const atCell=(a,k,v)=>a.abilityId==='weave_enchantment'?a.to===k:D[a.cardId]?.creaturePair&&source?v.board[k]?.sourceInstanceId===a.sourceInstanceId:a.to===k||a.target?.kind==='cell'&&a.target.k===k||a.target?.kind==='creature'&&v.board[k]?.sourceInstanceId===a.target.instanceId&&a.cardId!=='転移魔法';
 const atKing=(a,s)=>a.type==='attack_king'&&s!==state.view.viewer||['king','player'].includes(a.target?.kind)&&a.target.side===s;
 function options(){
  const v=state.view;
  if(D[selected?.cardId]?.targetKind==='hand-summon'&&!source)return [];
  if(N.enchantmentAbility(mode)&&!target)return [];
  return v.options.filter(o=>belongs(o,v)&&(!source||o.action.target?.instanceId===source)&&(!target||target(o.action)));
 }
 function pickCard(c){if(!state?.view||state.view.choice)return;const same=selected?.kind==='card'&&selected.id===c.instanceId;clear();if(!same)selected={kind:'card',id:c.instanceId,cardId:c.cardId};render(state);}
 function cell(k){if(!state?.view)return;const v=state.view;
  if(usable()){
   if(selected?.kind==='card'&&(selected.cardId==='転移魔法'||D[selected.cardId]?.creaturePair)&&!source){const id=v.board[k]?.sourceInstanceId;if(id&&options().some(o=>o.action.target?.instanceId===id)){source=id;target=null;render(state);return;}}
   const matches=options().filter(o=>atCell(o.action,k,v));
   if(matches.length===1){choose(matches[0]);return;}
   if(matches.length>1){target=a=>atCell(a,k,v);render(state);return;}
   if(v.choice||N.enchantmentAbility(mode))return;
  }
  const repeat=selected?.kind==='piece'&&selected.cell===k&&selected.preview;
  clear();selected=v.board[k]?{kind:'piece',cell:k,preview:v.board[k].side!==v.viewer&&!repeat}:{kind:'cell',cell:k};render(state);
 }
 function king(side){if(!state?.view)return;
  if(usable()){let matches=options().filter(o=>atKing(o.action,side));if(selected?.kind==='card'&&selected.cardId==='マナ'&&side===state.view.viewer)matches=options();
   if(matches.length===1){choose(matches[0]);return;}if(matches.length>1){target=a=>atKing(a,side);render(state);return;}if(state.view.choice)return;}
  clear();selected={kind:'king',side};render(state);
 }
 function addChoice(parent,o,text){const b=button(text,()=>choose(o),!usable());b.className='useCardButton';b.dataset.choice=o.choiceId;b.dataset.action=o.action.type;if(o.action.cardId)b.dataset.card=o.action.cardId;parent.append(b);}
 function effectName(a){
  if(!a.effectId)return '対象に使用';
  const v=state.view,e=C.dispelEffects(v,a.target,v.viewer).find(effect=>effect.effectId===a.effectId);
  return e?N.dispelEffectLabel(e):'一時効果を解除';
 }
 function describePiece(p,k=state.view.board.indexOf(p)){const v=state.view;return N.creatureDisplay({piece:p,definition:D[p.type],power:v.power[k],pattern:(piece,kind)=>C.combatPattern(piece,D,kind,v),rights:C.combatRights(p,D,v),limit:C.attackLimit(p,D,v)});}
 function renderInfo(){const v=state?.view;if(!v)return;const oldInfoScroll=$('infoContent').scrollTop;const info=$('infoContent'),actions=$('actions');info.replaceChildren();actions.replaceChildren();
  const line=text=>{const e=document.createElement('div');e.className='infoLine';e.textContent=text;info.append(e);};
  const title=text=>{const e=document.createElement('div');e.className='infoName';e.textContent=text;info.append(e);};
  const description=id=>{if(D[id]?.description){const e=document.createElement('div');e.className='infoEffect';e.textContent=D[id].description;info.append(e);}};
  const range=p=>{const e=document.createElement('div');e.innerHTML=N.rangePair(p,(piece,kind)=>C.combatPattern(piece,D,kind,v));info.append(e);};
  if(v.choice){/* The common sticky detail prompt owns mandatory-choice instructions. */}
  else if(selected?.kind==='card'){const d=D[selected.cardId];title(selected.cardId);line((d.type==='creature'?'クリーチャー':d.type==='spell'?'スペル':'エンチャント')+' / コスト '+d.cost);if(d.type==='creature'){line('ATK '+d.atk+' / HP '+d.hp);range({type:selected.cardId,side:v.viewer,berserk:0});}description(selected.cardId);}
  else if(selected?.kind==='piece'&&v.board[selected.cell]){const p=v.board[selected.cell],d=D[p.type],power=C.powerForPiece(v,p,D),limit=C.attackLimit(p,D,v);info.innerHTML=N.creatureInfoHTML({piece:p,advanceRewards:v.gameOver?null:v.advanceRewards,viewer:v.viewer,definition:d,power:{...power,total:v.power[selected.cell]},display:describePiece(p,selected.cell),range:N.rangePair(p,(piece,kind)=>describePiece(piece).patterns[kind]),description:d.description,berserkDescription:D.バーサーク.description,cellEffects:v.enchantments.filter(e=>e.target?.k===selected.cell).map(e=>({...e,description:D[e.cardId]?.description}))});
   for(const e of v.enchantments.filter(e=>e.target?.kind==='creature'&&e.target.instanceId===p.sourceInstanceId)){line(e.cardId+' 残り'+e.remainingTurns+'ターン');if(e.cardId!=='バーサーク')description(e.cardId);}
   const silenced=C.activatedBlocked(v,D);
   if(p.side===v.viewer&&silenced&&d.abilities?.includes('sorcerer_bolt'))line(N.silenceReason);
   if(p.side===v.viewer&&C.effectiveAbilities(p,D,v).includes('sorcerer_bolt')){line('魔法：攻撃権＋マナ2で、盤上の任意のクリーチャー／王に2ダメージ');if(v.activeSide!==v.viewer)line('相手の手番です。');else if(describePiece(p).attack.state==='spent')line('攻撃済みのため魔法は使用できません。');else if(describePiece(p).attack.state==='blocked')line(describePiece(p).attack.label+'。魔法の可否は能力ボタンに反映されます。');else if(v.players[v.viewer].mana<2)line(`必要マナ 2 / 現在 ${v.players[v.viewer].mana}：マナ不足のため使用不可`);}
   const abilities=v.options.filter(o=>o.action.type==='activate_ability'&&o.action.sourceInstanceId===p.sourceInstanceId);const healing=abilities.some(o=>o.action.abilityId==='heal');
   if(p.side===v.viewer&&D[p.type]?.abilities?.includes('heal')){
    if(healing){
     const b=button(mode==='heal'?'対象選択を取消':'回復を使う（0マナ）',()=>{mode=mode==='heal'?'combat':'heal';target=null;render(state);},!usable());
     b.className='useCardButton';actions.append(b);
     if(mode==='heal')line('自軍王または回復できる自軍クリーチャーを選んでください。');
    }else line(silenced?N.silenceReason:v.activeSide!==v.viewer?'自分の手番に使用できます。':p.m||p.a?'移動権と攻撃権が両方必要です。':'現在、回復を使用できません。');
   }
   if(p.side===v.viewer)for(const id of C.activatedAbilities(p,D).filter(a=>a==='fortune_draw'||N.paidAbilitySelection(a))){
    if(!d.abilities?.includes(id))continue;
    const available=abilities.find(o=>o.action.abilityId===id),selection=N.paidAbilitySelection(id);
    if(!available){line(N.paidAbilityReason(id,p,v.activeSide===v.viewer,v.players[v.viewer].mana,silenced));continue;}
    const selecting=mode===id;
    const b=button(selection?(selecting?selection.cancel:selection.use):'占いを使う（2マナ）',()=>{
     if(!selection){choose(available);return;}
     mode=selecting?'combat':id;target=null;render(state);
    },!usable());
    b.className='useCardButton';actions.append(b);
    if(selecting&&selection){
     if(!N.enchantmentAbility(id))line(selection.guide);
     else if(target){
      const picked=N.abilityEffectOptions(abilities.filter(o=>o.action.abilityId===id).map(o=>o.action),v.enchantments,v.board,v.viewer).find(o=>target(o.action));
      if(picked)line(picked.label+'：色の付いた移動先を選んでください。');
     }else{
      line(selection.guide);
      const options=abilities.filter(o=>o.action.abilityId===id);
      for(const effect of N.abilityEffectOptions(options.map(o=>o.action),v.enchantments,v.board,v.viewer)){
       const b=button(effect.label,()=>{
        if(id==='remove_enchantment')choose(options.find(o=>o.action.effectId===effect.id));
        else {target=a=>a.effectId===effect.id;render(state);}
       },!usable());
       b.className='useCardButton';actions.append(b);
      }
     }
    }
   }
   if(abilities.some(o=>o.action.abilityId==='sorcerer_bolt')){const b=button(mode==='ability'?'魔法の選択を解除':'魔法を使用',()=>{mode=mode==='ability'?'combat':'ability';target=null;render(state);},!usable());b.id='useAbility';b.className='useCardButton';actions.append(b);}
  }
  else if(selected?.kind==='king'){const own=selected.side===v.viewer,p=v.players[selected.side];title(own?'あなたの王':'相手の王');if(C.spellsBlocked(v,selected.side))line('🔒 封魔：スペル使用不可（次のターン終了まで）');line('HP '+p.kingHp);line('マナ '+p.mana+' / '+p.maxMana);info.insertAdjacentHTML('beforeend',N.moraleHTML(v.gameOver?null:v.advanceRewards,selected.side));for(const e of v.enchantments.filter(e=>e.target?.side===selected.side)){line(e.cardId+' 残り'+e.remainingTurns+'ターン');description(e.cardId);}line('通常の王への攻撃対象は盤外の中央3列。');const wind=v.enchantments.some(e=>e.cardId==='風精霊の加護'&&e.target?.side===selected.side);
   if(own&&wind){
    if(v.kingAction[v.viewer]?.royal_wind)line('風精霊の加護はこのターン使用済みです。');
    else if(v.options.some(o=>o.action.abilityId==='royal_wind')){
     const b=button(mode==='wind'?'対象選択を取消':'風の力を使う（0マナ）',()=>{mode=mode==='wind'?'combat':'wind';target=null;render(state);},!usable());
     b.className='useCardButton';actions.append(b);
     if(mode==='wind')line('自軍1段目の色の付いた対象を選んでください。');
    }else line(v.activeSide!==v.viewer?'自分の手番に使用できます。':'現在選べる対象がありません。');
   }
   const awakened=v.enchantments.some(e=>e.cardId==='王の覚醒'&&e.target?.side===selected.side&&e.remainingTurns>0);if(awakened){line(`王の攻撃：${v.kingAction[selected.side]?.awaken_attack||0}/1回（攻撃力5）`);if(v.kingAction[selected.side]?.awaken_attack)line('このターンは攻撃済み');}if(own&&v.options.some(o=>o.action.abilityId==='awaken_attack')){const b=button(mode==='ability'?'王の攻撃を解除':'攻撃',()=>{mode=mode==='ability'?'combat':'ability';render(state);},!usable());b.id='useAbility';b.className='useCardButton';actions.append(b);}}
  else if(selected?.kind==='effects'){info.innerHTML=N.globalEffectsHTML(v.enchantments.filter(e=>e.target?.kind==='global'));}
  else if(selected?.kind==='effect-detail'){const e=v.enchantments.find(e=>String(e.instanceId)===String(selected.id)&&e.target?.kind==='global');info.innerHTML=N.globalDetailHTML(e,D[e?.cardId],D[e?.cardId]?.description);}
  else if(selected?.kind==='cell'){title(N.boardPosition(selected.cell,v.viewer));if(!v.enchantments.some(e=>e.target?.k===selected.cell))line('確認できるエンチャントはありません。');for(const e of v.enchantments.filter(e=>e.target?.k===selected.cell)){line(e.cardId+' 残り'+e.remainingTurns+'ターン');description(e.cardId);}}

  if(OnlineMana.active&&selected?.kind==='card'&&!v.choice){
   line(OnlineMana.cost(selected.cardId));
   const charge=v.options.find(o=>o.action.type==='charge_mana'&&o.action.instanceId===selected.id);
   if(charge)addChoice(actions,charge,'マナにする');
  }
  for(const o of options()){const a=o.action;
   if(target&&selected?.cardId==='解呪')addChoice(actions,o,effectName(a));
   else if(a.target?.kind==='global'||!a.target&&a.type==='play_spell'){
    if(selected?.cardId==='解呪'){if(!actions.querySelector('[data-global]')){const b=button('盤面全体を対象にする',()=>{target=a=>a.target?.kind==='global';render(state);},!usable());b.className='useCardButton';b.dataset.global='true';actions.append(b);}}
    else addChoice(actions,o,'使用する');
   }
  }
  if(target&&selected?.cardId==='解呪'){
   const back=button('取消',()=>{target=null;render(state);},!usable());back.className='useCardButton';actions.append(back);
  }
  const imageType=selected?.kind==='piece'?v.board[selected.cell]?.type:selected?.kind==='card'&&D[selected.cardId].type==='creature'?selected.cardId:null;
  const free=D[selected?.cardId]?.targetKind==='hand-summon';
  const query=free?v.options.filter(o=>belongs(o,v)):selected?.kind==='card'?options():[];
  if(free&&query.length){
   v.ownHand.forEach((c,i)=>{
    if(!query.some(o=>o.action.target.instanceId===c.instanceId))return;
    const b=button((source===c.instanceId?'選択中　':'')+'手札'+(i+1)+'　'+c.cardId,()=>{source=c.instanceId;render(state);},!usable());
    b.className='useCardButton';actions.append(b);
   });
   const cancel=button('取消',()=>{clear();render(state);},!usable());cancel.className='useCardButton';actions.append(cancel);
  }
  const d=selected?.kind==='card'?D[selected.cardId]:null;
  const reason=d?N.cardUseReason({available:query.length>0,active:v.activeSide===v.viewer,paused:!usable(),sealed:d.type==='spell'&&C.spellsBlocked(v,v.viewer),cost:d.cost,mana:v.players[v.viewer].mana}):'';
  info.scrollTop=oldInfoScroll;
  N.renderDetailStatus({reason,choice:N.mandatoryPrompt(v.choice?.kind==='tokenCell'?'token':v.choice?.kind,v.choice?.tokenId),guide:free?(source?'召喚先を選択してください。':'情報欄から召喚する手札を選択してください。'):d?.creaturePair?N.creaturePairGuide(d.creaturePair,!!source):source?'転移先の空きマスを選んでください。':'',scope:detailScope()});updateInfoScroll();
  if(imageType){const asset=N.requestCreatureAsset(imageType);if(asset?.status==='loaded'){const img=document.createElement('img');img.className='infoCreatureBackdrop';img.alt='';img.src=asset.image.src;info.prepend(img);}}
 }
 function drawPieces(){const v=state?.view;if(!v)return;N.renderPieces({board:v.board,viewer:v.viewer,describe:describePiece,redrawInfo:renderInfo,afterRender:restoreHits,enchantVisual:p=>{const cards=v.enchantments.filter(e=>e.target?.kind==='creature'&&e.target.instanceId===p.sourceInstanceId);return cards.length?{cards,colors:[...new Set(cards.map(e=>D[e.cardId]?.visual?.auraColor||'#b985ff'))]}:null;}});const column=document.querySelector('.boardColumn');if(!document.body.classList.contains('layout-landscape')&&column?.offsetHeight)$('infoPanel').style.setProperty('--panel-height',column.getBoundingClientRect().height+'px');}
 const awaitingGuardian=view=>['guardian','guardianWait'].includes(view?.choice?.kind);
 function syncTurnPresentation(current,prior,view,priorView){
  if(current.status!=='connected'||current.waitingRecovery||view.gameOver||current.aborted){
   N.cancelTurnPresentation();N.clearOpponentCards();return;
  }
  if(document.visibilityState!=='visible')return;
  const finished=()=>render(state);
  if(!hadMatch&&view.revision===0){
   N.showOpening({seed:current.matchId,first:view.assignment.first,checkHand:HandPicker.opening(view.choice),viewer:view.viewer,activeSide:view.activeSide},finished);
  }else if(hadMatch&&prior?.status==='connected'&&priorView&&
      (priorView.activeSide!==view.activeSide||priorView.turn!==view.turn||HandPicker.opening(priorView.choice)&&!HandPicker.opening(view.choice))){
   N.showTurn(view.activeSide,view.viewer,finished);
  }
 }

 function render(current){const priorState=state,priorView=state?.view;
  if(priorView&&current.view?.revision!==priorView.revision&&!awaitingGuardian(priorView))presentationBefore=priorView;
  state=current;globalThis.CardTacticsBGM?.setActive(!!current.view&&!current.view.gameOver&&!current.aborted);renderRequestStatus();const waiting=!!current.waitingRecovery;$('recoveryExit').hidden=!waiting;if(!waiting&&$('recoveryExitDialog').open)$('recoveryExitDialog').close();const v=current.view;OnlineMana.sync(current);$('match').hidden=!v;document.body.classList.toggle('online-playing',!!v);if(!v){$('turnIndicator').hidden=true;$('settingsOverlay').classList.remove('show');$('settingsOverlay').setAttribute('aria-hidden','true');clear();N.clear();$('overlay').classList.remove('show');lastRevision=null;lastStatus=null;hadMatch=false;if($('surrenderDialog').open)$('surrenderDialog').close();for(const id of ['board','pieceOverlay','hand','actions','infoContent','result'])$(id).replaceChildren();$('matchStatus').textContent='';$('log').replaceChildren();presentedRevision=-1;hitEffects.clear();clearTimeout(hitCleanup);hitCleanup=null;presentationBefore=null;renderedRevision=null;return;}
  if(!hadMatch){
   $('connectionPanel').open=false;
   $('diagnosticsPanel').open=false;
   window.scrollTo(0,0);
  }
  syncTurnPresentation(current,priorState,v,priorView);
  if(!hadMatch){
   N.startPlayPresentation();hadMatch=true;
   if(v.revision===0&&!HandPicker.opening(v.choice))N.presentBattleAction([{type:'turn:started',side:v.activeSide}],
    {viewer:v.viewer,activeSide:v.activeSide,turn:v.turn,definitions:D,revision:0,animate:false});
  }
  if(current.status!=='connected'){N.clearAttackDamage();CardResourceUI.clearAnimations();}
  if(current.status!=='connected'||current.waitingRecovery||current.aborted)SummonPresentation.clear();
  if(current.waitingRecovery||current.aborted)N.clearBattleOutcome();
  const handReady=current.status==='connected'&&!current.waitingRecovery&&!v.gameOver&&!current.aborted&&!N.turnPresentationBusy();
  HandPicker.sync(handReady?v.choice:null,v.ownHand,D,OnlineMana.active?C.attributeMana:null,
   v.assignment.first===v.viewer,v.revision,(type,indices)=>{
    const option=v.options.find(o=>o.action.type===type);
    if(!option||!usable()||state.view.revision!==v.revision)return false;
    const key=indices.length?B2Protocol.handChoice(option.choiceId,indices):option.choiceId;
    return !!key&&B3Poc.choose(key).ok;
   },current.inFlight);
  const choice=v.choice?.kind==='promotion'?{...v.choice,side:v.choice.side??v.viewer}:v.choice;
  N.syncBattleChoice(current.status==='connected'&&!current.waitingRecovery&&!v.gameOver&&!current.aborted?choice:null,v.viewer,(kind,accept)=>{
   const type=kind==='promotion'?'choosePromotion':'chooseAdvanceDraw';
   const option=state?.view?.options.find(o=>o.action.type===type&&o.action.accept===accept);
   if(option&&state.status==='connected'&&!state.inFlight&&!state.view.gameOver){
    const result=B3Poc.choose(option.choiceId);if(result&&!result.ok)render(state);
   }
  },{enabled:!current.inFlight,deckCount:v.players[v.viewer].deckCount});
  if(priorState?.status!=='connected'||current.status!=='connected')presentedRevision=Math.max(presentedRevision,v.revision);
  if(v.revision!==lastRevision||current.status!==lastStatus||current.inFlight||waiting)clear();lastRevision=v.revision;lastStatus=current.status;
  const enemy=opposite(v.viewer),own=v.players[v.viewer],other=v.players[enemy],enabled=usable();
  $('assignment').textContent='オンライン対戦';$('turn').textContent='ターン '+v.turn+' / '+(v.activeSide===v.viewer?'あなたの手番':'相手の手番')+'（'+(v.viewer==='p'?'あなたが先攻':'あなたが後攻')+'）';CardResourceUI.render({enemyHand:v.players[enemy].handCount,ownDeck:own.deckCount,enemyDeck:other.deckCount});$('globalEnchantCount').textContent=v.enchantments.filter(e=>e.target?.kind==='global').length;
  for(const [id,value]of Object.entries({ownHp:own.kingHp,enemyHp:other.kingHp,ownMana:own.mana+'/'+own.maxMana,enemyMana:other.mana+'/'+other.maxMana,ownGrave:own.graveyard.length,enemyGrave:other.graveyard.length}))$(id).textContent=value;
  $('ownKing').textContent='あなたの王 HP '+own.kingHp;$('enemyKing').textContent='相手の王 HP '+other.kingHp;
  for(const e of document.querySelectorAll('[data-king]')){const side=e.dataset.king==='own'?v.viewer:enemy;if(e.tagName==='BUTTON')e.disabled=!enabled;e.onclick=()=>king(side);e.classList.toggle('spellTarget',enabled&&options().some(o=>atKing(o.action,side)));e.classList.toggle('attackable',enabled&&options().some(o=>o.action.type==='attack_king'&&side===enemy));}
  for(const e of document.querySelectorAll('[data-grave]'))e.onclick=()=>N.openGraveyard(e.dataset.grave==='own'?v.viewer:enemy);
  N.refreshReader();
  $('showEffects').onclick=()=>{clear();selected={kind:'effects'};render(state);};
  const opts=options(),board=$('board'),combat=enabled&&selected?.kind==='piece'&&mode==='combat'&&v.board[selected.cell]?.side===v.viewer?C.queryCombat(v,selected.cell,v.activeSide,D):null;board.replaceChildren();for(let i=0;i<25;i++){const k=v.viewer==='p'?i:24-i,p=v.board[k],e=button('',()=>cell(k),!enabled);e.className='cell';e.dataset.cell=k;e.setAttribute('aria-label',N.boardPosition(k,v.viewer)+(p?' '+p.type+' HP '+p.hp+' ATK '+v.power[k]:''));e.setAttribute('aria-disabled',String(!enabled));
   if(selected?.kind==='piece'&&selected.cell===k&&p?.side===v.viewer)e.classList.add('selected');const at=enabled?opts.filter(o=>atCell(o.action,k,v)):[],move=at.some(o=>o.action.type==='move'),attack=at.some(o=>['attack_creature','activate_ability'].includes(o.action.type));if(at.length)e.classList.add('legal');const previewMove=!!combat?.moves.includes(k),previewAttack=!!combat?.attackRange.includes(k);if(previewMove||previewAttack)e.classList.add(previewMove&&previewAttack?'bothTarget':previewMove?'moveTarget':'attackTarget');else if(at.length)e.classList.add(move&&attack?'bothTarget':move?'moveTarget':attack?'attackTarget':at.some(o=>['summon','chooseTokenCell','chooseGuardian'].includes(o.action.type))?'summonTarget':'spellTarget');
   if(combat?.targets.includes(k)){const forecast=C.forecastAttack(v,selected.cell,k,D);if(forecast)e.title='通常攻撃 ATK '+forecast.attack+' / 肩代わり前 '+forecast.damage;}
   if(v.enchantments.some(x=>x.cardId==='マイン'&&x.owner===v.viewer&&x.target?.k===k))e.classList.add('mineCell','ownMine');if(v.enchantments.some(x=>x.target?.k===k))e.classList.add('cellEnchanted');board.append(e);
  }
  const hand=$('hand'),handScroll=hand.scrollLeft;hand.replaceChildren();for(const card of v.ownHand){const d=D[card.cardId],e=button('',()=>pickCard(card),!enabled||!!v.choice);e.className='card'+(d.type==='spell'?' spell':d.type==='enchant'?' enchant':'')+(selected?.id===card.instanceId?' selected':'');e.dataset.card=card.cardId;e.dataset.instance=card.instanceId;e.innerHTML=N.cardHTML(card.cardId,d,{spell:d.type==='spell',enchant:d.type==='enchant',text:d.description});if(OnlineMana.active)e.querySelector('.cost').textContent=OnlineMana.cost(card.cardId);hand.append(e);}
  hand.scrollLeft=handScroll;updateHandScroll();N.renderTurn({activeSide:v.activeSide,viewer:v.viewer,paused:current.status!=='connected'||v.surrenderPending,ended:v.gameOver||current.aborted});

  $('matchStatus').textContent=['match-recovering','resyncing'].includes(current.status)?$('recovery').textContent:current.aborted?'復帰期限到達・勝敗なし中止':v.surrenderPending?'投了要求を受け付けました。安全な処理境界で結果を確定します。':'';
  const end=v.options.find(o=>o.action.type==='end_turn'),surrender=v.options.find(o=>o.action.type==='surrender');$('endTurn').disabled=!enabled||!end;$('endTurn').onclick=()=>choose(end);$('onlineSurrender').disabled=!enabled||!surrender||v.surrenderPending;$('onlineSurrender').onclick=()=>{$('surrenderDialog').showModal();$('continueMatch').focus();};$('continueMatch').onclick=()=>$('surrenderDialog').close();$('confirmSurrender').onclick=()=>{$('surrenderDialog').close();choose(surrender);};
  $('overlay').classList.toggle('show',v.gameOver||!!current.aborted);$('resultTitle').hidden=!v.gameOver&&!current.aborted;$('result').textContent=v.gameOver?(v.outcome.draw?'引き分け':v.winner===v.viewer?'勝利':'敗北')+' / '+v.outcome.reason:v.surrenderPending?'投了要求を受け付けました。安全な処理境界で結果を確定します。':'';if(current.aborted&&!v.gameOver)$('result').textContent='勝敗なしで中止（復帰期限到達）。この端末で未受信の相手の確定結果は確認できません。';if((v.gameOver||current.aborted)&&$('surrenderDialog').open)$('surrenderDialog').close();
  renderInfo();drawPieces();
  const preview=enabled&&!waiting&&!v.choice&&!v.surrenderPending&&selected?.preview&&mode==='combat';
  N.showEnemyRange(preview?N.enemyRange(C,B2Runtime.refreshRights,D,{
   board:v.board,viewer:v.viewer,activeSide:v.activeSide,from:selected.cell,
   enchantments:v.enchantments,abilityControls:v.abilityControls,mana:other.mana,maxMana:other.maxMana
  }):null);
  if(priorState?.status==='connected'&&priorState.inFlight&&current.status==='connected'&&!current.inFlight&&current.lastCode&&current.lastCode!=='APPLIED'&&priorView?.revision===v.revision)N.setNotice('操作を確定できませんでした：'+current.lastCode,detailScope());renderedRevision=v.revision;renderGeneration++;$('board').dataset.renderedRevision=String(v.revision);
 }
 $('infoContent').addEventListener('click',e=>{const b=e.target.closest('[data-effect-detail]');if(b){selected={kind:'effect-detail',id:b.dataset.effectDetail};$('infoContent').scrollTop=0;render(state);}if(e.target.closest('[data-effects-back]')){selected={kind:'effects'};$('infoContent').scrollTop=0;render(state);}});
 const hitEffects=new Map();let hitSequence=0,hitCleanup=null,presentationBefore=null,presentedRevision=-1;
 function restoreHits(){for(const [key,fx]of hitEffects){const remaining=fx.until-performance.now();if(remaining<=0){hitEffects.delete(key);continue;}const element=fx.cell!==undefined?document.querySelector(`#pieceOverlay [data-cell="${fx.cell}"]`)||document.querySelector(`#board [data-cell="${fx.cell}"]`):$(fx.side===state?.view?.viewer?'playerPedestal':'enemyPedestal');N.hitBurst(element,{id:fx.id,remaining});}}
 function present(events,revision){
  const v=state?.view;
  if(!v||state.status!=='connected'||revision!==v.revision||revision<=presentedRevision)return;
  presentedRevision=revision;
  const before=presentationBefore,impacts=[...N.attackImpacts(events,v.viewer)];
  if(!awaitingGuardian(v)){
   SummonPresentation.present(events,v.board,v.viewer,D,impacts);
   N.presentHpNumbers(events,v.viewer,impacts);
   if(v.gameOver)N.presentBattleOutcome(events,v.viewer,v.players);
   CardResourceUI.presentDraws(events,v.viewer);
   N.presentAdvanceRewards(events,v.viewer,v.gameOver,()=>render(state));
   N.presentBattleAction(events,{viewer:v.viewer,activeSide:v.activeSide,before,after:v,definitions:D,revision,animate:!v.gameOver&&!state.aborted});
  }
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const direct=new Set(impacts.map(hit=>hit.event)),directCells=new Set(impacts.map(hit=>hit.target));
  for(const e of events){
   if(e.type==='king:damaged'&&e.amount>0&&!direct.has(e))
    hitEffects.set('king-'+e.side,{id:'online-'+(++hitSequence),until:performance.now()+710,side:e.side});
  }
  if(before)for(const [from,p]of before.board.entries()){
   if(!p)continue;
   const to=v.board.findIndex(q=>q?.sourceInstanceId===p.sourceInstanceId),next=to>=0?v.board[to]:null;
   if(next&&next.hp>=p.hp||directCells.has(from))continue;
   const cell=to>=0?to:from;
   hitEffects.set('cell-'+cell,{id:'online-'+(++hitSequence),until:performance.now()+710,cell});
  }
  restoreHits();clearTimeout(hitCleanup);hitCleanup=setTimeout(()=>{hitCleanup=null;restoreHits();},730);
 }
 $('stopRecovery').onclick=()=>{if(!state?.waitingRecovery)return;$('recoveryExitDialog').showModal();$('continueRecovery').focus();};
 $('continueRecovery').onclick=()=>$('recoveryExitDialog').close();
 $('confirmRecoveryExit').onclick=()=>{if(!B3Poc.inspect().matchRecovering||B3Poc.inspect().view?.gameOver){$('recoveryExitDialog').close();return;}globalThis.CardTacticsBGM?.setActive(false);B3Poc.leave();sessionStorage.removeItem('cardTacticsStartInGame');location.href='../';};
 $('lobbyTitle').onclick=()=>{if(state?.view)return;globalThis.CardTacticsBGM?.setActive(false);B3Poc.leave();sessionStorage.removeItem('cardTacticsStartInGame');location.href='../';};
 $('resultTitle').onclick=()=>{globalThis.CardTacticsBGM?.setActive(false);B3Poc.leave();sessionStorage.removeItem('cardTacticsStartInGame');location.href='../';};
 window.addEventListener('resize',drawPieces);window.addEventListener('orientationchange',()=>requestAnimationFrame(drawPieces));if(typeof ResizeObserver!=='undefined')new ResizeObserver(drawPieces).observe($('board'));
 globalThis.B3UI={render,present,notice(text){if(state?.view)N.battleLogNotice(text);},renderState:()=>({revision:renderedRevision,generation:renderGeneration})};
})();
