'use strict';
// Shared CPU/online presentation. Ported from the pinned normal CPU screen.
// Consumes public/owner-view data and callbacks; never owns or executes game rules.
(()=>{
 const $=id=>document.getElementById(id);let current=null;
 // Rebuild detail first so the final piece pass decorates current tutorial targets.
 const redraw=()=>{if(current){current.redrawInfo?.();renderPieces(current);}};
// One fixed projection draws and clips the same 25 native cell elements.
// Screen-space artwork follows their foot markers; there is no point-to-cell converter.
let presentationView='current',layoutFrame=0;
const royalGap=.14,royalDepth=1;
const royalEdges=[
 {kind:'enemy',row:0,edgeY:0,outward:-1},
 {kind:'player',row:20,edgeY:5,outward:1}
];
const landscapeQuery=matchMedia('(orientation: landscape) and (min-width: 640px)');
function fixedProject(x,y,size,yaw){const a=yaw*Math.PI/180,t=55*Math.PI/180,u=(x*Math.cos(a)-y*Math.sin(a))*size,v=(x*Math.sin(a)+y*Math.cos(a))*size,w=1-v*Math.sin(t)/1000;return {x:u/w,y:v*Math.cos(t)/w};}
// Central-column ray meets the outer edge; the complete 64x36 royal target
// stays outside its supporting half-plane. This is presentation geometry only.
function royalAnchor(name,size,yaw){
 const y=name==='enemy'?-.5:.5,edge=fixedProject(0,y,size,yaw),a=fixedProject(-.1,y,size,yaw),b=fixedProject(.1,y,size,yaw),outside=fixedProject(0,y*1.2,size,yaw);
 let nx=-(b.y-a.y),ny=b.x-a.x;const len=Math.hypot(nx,ny);nx/=len;ny/=len;
 const dx=outside.x-edge.x,dy=outside.y-edge.y;if(nx*dx+ny*dy<0){nx=-nx;ny=-ny;}
 const [x1,y1,x2,y2]=royalBounds(name),distance=(Math.max(...[[x1,y1],[x2,y1],[x2,y2],[x1,y2]].map(([x,y])=>-nx*x-ny*y))+3)/(nx*dx+ny*dy);
 return {x:edge.x+dx*distance,y:edge.y+dy*distance};
}
function royalBounds(name){return !landscapeQuery.matches?[-32,-18,32,18]:name==='enemy'?[-118,-18,32,18]:[-32,-18,118,18];}
const layoutHomes=new WeakMap();
function moveLayoutNode(node,parent){if(!node||!parent)return;if(!layoutHomes.has(node)){const home=document.createComment('presentation home');node.before(home);layoutHomes.set(node,home);}if(node.parentNode!==parent)parent.append(node);}
function restoreLayoutNode(node){const home=node&&layoutHomes.get(node);if(home?.parentNode&&node.previousSibling!==home)home.after(node);}
function arrangeLandscapeInfo(landscape,app,column,wrap){
 let leftDock=column.querySelector('.enemyInfoDock');if(!leftDock){leftDock=document.createElement('div');leftDock.className='enemyInfoDock';column.append(leftDock);}
 let dock=column.querySelector('.battleInfoDock');if(!dock){dock=document.createElement('div');dock.className='battleInfoDock';column.append(dock);}
 const turn=$('turnIndicator'),enemyDock=app.querySelector('.enemyManaDock'),effects=app.querySelector('.status .statusButton')||dock.querySelector('.statusButton');
 for(const node of [turn,effects]){if(landscape)moveLayoutNode(node,dock);else restoreLayoutNode(node);}
 if(landscape)moveLayoutNode(enemyDock,leftDock);else restoreLayoutNode(enemyDock);
 for(const kind of ['enemy','player']){let group=wrap.querySelector('.royalGrave.'+kind);if(!group){group=document.createElement('span');group.className='royalGrave '+kind;group.setAttribute('aria-label',kind==='enemy'?'相手の墓地':'自分の墓地');wrap.append(group);}const button=column.querySelector('.kingZone.'+kind+' .graveButton')||group.querySelector('.graveButton');if(landscape)moveLayoutNode(button,group);else restoreLayoutNode(button);}
 return dock;
}
// Reparent the same live nodes; preserve listeners, selections and scroll position.
function arrangeBattleStrip(active,app){
 const strip=app.querySelector('.battleStrip');if(!strip)return;
 const hand=app.querySelector('.handScroller'),scroll=$('hand')?.scrollLeft||0;
 const nodes=[[app.querySelector('.layoutLog'),strip.querySelector('.stripLeft')],[app.querySelector('.manaDock'),strip.querySelector('.stripLeft')],[hand,strip]];
 for(const id of ['undoOne','surrenderGame','onlineUndo','onlineSurrender'])nodes.push([$(id),strip.querySelector('.stripButtons')]);
 nodes.push([$('endTurn'),strip.querySelector('.stripEnd')]);
 for(const [node,parent]of nodes)if(active)moveLayoutNode(node,parent);else restoreLayoutNode(node);
 if($('hand'))$('hand').scrollLeft=scroll;
}
let detailContext=null,detailNotice=null;
// Routine selection / turn / battle results already have dedicated presenters.
// Unknown notices remain actionable errors; they are never silently discarded.
function setNotice(text,scope,kind='error'){
 detailNotice=['routine','guide','turn'].includes(kind)?null:{text:String(text),scope,kind};
 if(detailContext?.scope===scope)renderDetailStatus(detailContext);
}
function cardUseReason({available,active=true,paused=false,sealed=false,cost,mana}){
 // Availability comes from Core candidates, not from this explanation helper.
 if(available||!active||paused)return '';
 if(sealed)return '封魔中のためスペルを使用できません。';
 if(mana<cost)return `マナ不足：必要 ${cost} / 現在 ${mana}`;
 return '現在使用できる対象がありません。';
}
function creaturePairGuide(rule,second){
 const prompt=rule==='opposed'?(second?'敵軍クリーチャーを選んで破壊を確定。':'自軍クリーチャーを選んでください。'):(second?'2体目を選んで交換を確定。':'1体目を選んでください。');
 return prompt+'カード再タップで取消（未消費）。';
}
function enchantmentAbility(id){return id==='weave_enchantment'||id==='remove_enchantment';}
function boardPosition(k,viewer){
 const cell=viewer==='c'?24-k:k;
 return (Math.floor(cell/5)+1)+'行'+(cell%5+1)+'列';
}
function abilityEffectOptions(actions,effects,board,viewer){
 const available=new Set(actions.map(a=>a.effectId));
 return [...available].flatMap(id=>{
  const effect=effects.find(e=>String(e.instanceId)===id),action=actions.find(a=>a.effectId===id);
  if(!effect)return [];
  const name=dispelEffectLabel(effect);
  const location='・'+boardPosition(action.target.k,viewer);
  const owner=effect.owner===viewer?'自軍':'敵軍';
  const duplicate=effects.filter(e=>available.has(String(e.instanceId))&&e.cardId===effect.cardId&&e.owner===effect.owner&&
   e.target?.kind===effect.target?.kind&&e.target?.k===effect.target?.k&&e.target?.instanceId===effect.target?.instanceId&&
   e.target?.ref===effect.target?.ref&&e.remainingTurns===effect.remainingTurns);
  const suffix=duplicate.length>1?' #'+(duplicate.indexOf(effect)+1):'';
  return [{id,action,label:owner+'の'+name+location+suffix}];
 });
}
function paidAbilitySelection(id){
 if(id==='ally_swap')return {cost:1,use:'位置を入れ替える（1マナ）',cancel:'対象選択を取消',guide:'色の付いた隣接味方を選んでください。',unavailable:'入れ替え可能な味方がいません。'};
 if(id==='weave_enchantment')return {cost:1,use:'結界を移動（1マナ）',cancel:'対象選択を取消',guide:'移動する公開マスエンチャントを1枚選んでください。',unavailable:'移動できる公開マスエンチャントがありません。'};
 if(id==='remove_enchantment')return {cost:1,use:'マスの結界を解除（1マナ）',cancel:'対象選択を取消',guide:'解除する公開マスエンチャントを1枚選んでください。',unavailable:'解除できる公開マスエンチャントがありません。'};
 if(id==='generate_golem')return {cost:4,use:'土ゴーレムを生成（4マナ）',cancel:'生成先の選択を取消',guide:'上下左右の色の付いた空きマスを選んでください。',unavailable:'現在、生成できません。行動制約と上下左右の空きマスを確認してください。'};
 if(id==='wind_push')return {cost:3,use:'風を使う（3マナ）',cancel:'対象選択を取消',guide:'色の付いたクリーチャーを選んでください。',unavailable:'現在、風を使用できる対象がありません。'};
 return null;
}
const silenceReason='静寂の番人の効果で起動能力を使用できません。';
function paidAbilityReason(id,p,active,mana,silenced){
 if(silenced)return silenceReason;
 if(id==='ally_swap'&&p.m&&active)return '移動権が必要です。';
 const golem=id==='generate_golem',selection=paidAbilitySelection(id),cost=selection?.cost??2;
 if(!active)return '自分の手番に使用できます。';
 if(mana<cost)return `マナ不足：必要 ${cost} / 現在 ${mana}`;
 if(id!=='ally_swap'&&(p.a||golem&&(p.m||p.attacksUsed>0)))return golem?'移動権と攻撃権が両方必要です。':'攻撃権が必要です。';
 return selection?.unavailable??'現在、占いを使用できません。';
}
function dispelEffectLabel(effect){
 if(effect?.kind==='poisoned')return `一時効果：毒（残り${effect.remainingTurns}ターン）を解除`;
 if(effect?.kind==='weakened')return '一時効果：衰弱を解除';
 if(effect?.label)return '一時効果：'+effect.label+'を解除';
 if(effect?.cardId)return `${effect.cardId}（残り${effect.remainingTurns}ターン）`;
 return '一時効果：移動・攻撃禁止を解除';
}
function mandatoryPrompt(kind,tokenId='バリケード'){return kind==='tokenWait'?'相手が生成先を選んでいます。':kind==='guardian'?'肩代わり：色の付いたガーディアンを1体選んでください。取消はできません。':kind==='guardianWait'?'相手が肩代わりするガーディアンを選んでいます。':kind==='effectMove'?'竜巻：色の付いた空きマスへ移動してください。支払い・ダメージは解決済みで、取消はできません。':kind==='token'?tokenId+'の生成先：色の付いた空きマスを選んでください。取消はできません。':'';}
function renderDetailStatus(context){
 const info=$('infoContent');if(!info)return;const changed=detailContext?.scope!==context.scope;detailContext=context;
 if(detailNotice?.scope!==context.scope)detailNotice=null;
 info.querySelectorAll('.detailPrompt').forEach(e=>e.remove());
 const {choice='',reason='',guide=''}=context,error=detailNotice?.text||'';
 const text=choice?(choice+(error?'\n操作エラー：'+error:'')):reason||guide||(error?'操作エラー：'+error:'');
 if(!text){positionOpponentCard();return;}
 const el=document.createElement('div');el.className='detailPrompt'+(choice?' required':'');el.dataset.kind=choice?'required':reason?'reason':guide?'guide':'error';el.setAttribute('role',error&&!reason&&!guide?'alert':'status');el.textContent=text;info.prepend(el);
 if(changed)info.scrollTop=0;
 positionOpponentCard();
}
function restoreNativePlane(board,wrap){
 // Release all presentation-owned projection state before any geometry reads.
 for(const cell of board.querySelectorAll('.cell')){for(const key of ['position','left','top','width','height','clip-path'])cell.style.removeProperty(key);delete cell.dataset.logicalSize;}
 for(const key of ['--logical-board','--plane-offset-x','--plane-offset-y'])wrap.style.removeProperty(key);
 wrap.querySelector('.boardGrid')?.replaceChildren();
 for(const foot of wrap.querySelectorAll('.royalFoot')){foot.style.removeProperty('left');foot.style.removeProperty('top');}
}
function projectionShapes(size,yaw){
 const board=[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]].map(([x,y])=>fixedProject(x,y,size,yaw));
 const shapes=[board];for(const kind of ['enemy','player']){const p=royalAnchor(kind,size,yaw),[a,b,c,d]=royalBounds(kind);shapes.push([[a,b],[c,b],[c,d],[a,d]].map(([x,y])=>({x:p.x+x,y:p.y+y})));}return shapes;
}
function shapeBounds(shapes){const points=shapes.flat();return {x1:Math.min(...points.map(p=>p.x)),x2:Math.max(...points.map(p=>p.x)),y1:Math.min(...points.map(p=>p.y)),y2:Math.max(...points.map(p=>p.y))};}
function intersectsRect(poly,r){
 if(poly.every(p=>p.x<=r.x1)||poly.every(p=>p.x>=r.x2)||poly.every(p=>p.y<=r.y1)||poly.every(p=>p.y>=r.y2))return false;
 const box=[{x:r.x1,y:r.y1},{x:r.x2,y:r.y1},{x:r.x2,y:r.y2},{x:r.x1,y:r.y2}];
 for(const axis of [{x:1,y:0},{x:0,y:1},...poly.map((p,i)=>{const q=poly[(i+1)%poly.length];return {x:p.y-q.y,y:q.x-p.x};})]){const a=poly.map(p=>p.x*axis.x+p.y*axis.y),b=box.map(p=>p.x*axis.x+p.y*axis.y);if(Math.max(...a)<=Math.min(...b)||Math.max(...b)<=Math.min(...a))return false;}return true;
}
function projectedPieceWidth(a,b){return Math.max(34,Math.min(82,Math.hypot(b.x-a.x,b.y-a.y)*.86));}
function overlayProtection(size,yaw){
 const board=projectionShapes(size,yaw)[0],bounds=shapeBounds([board]),compact=Math.min(bounds.x2-bounds.x1,bounds.y2-bounds.y1)/5<64;
 const rect=(x1,y1,x2,y2)=>[{x:x1,y:y1},{x:x2,y:y1},{x:x2,y:y2},{x:x1,y:y2}],out=[];
 for(let row=0;row<5;row++)for(let col=0;col<5;col++){
  const y=(row+.5)/5-.5,foot=fixedProject((col+.5)/5-.5,y,size,yaw),width=projectedPieceWidth(fixedProject(col/5-.5,y,size,yaw),fixedProject((col+1)/5-.5,y,size,yaw)),scale=yaw?1.5:1;
  const bottom=foot.y+width*.31,artHeight=width*.68*scale,artWidth=width*.88*scale;
  out.push(rect(foot.x-artWidth/2,bottom-artHeight,foot.x+artWidth/2,bottom));
  const nameWidth=compact?38:76,nameTop=foot.y+(compact?-25:-52);out.push(rect(foot.x-nameWidth/2,nameTop,foot.x+nameWidth/2,nameTop+(compact?9:13)));
  const statWidth=compact?40:64;out.push(rect(foot.x-statWidth/2,foot.y+(compact?-5:0),foot.x+statWidth/2,foot.y+(compact?21:36)));
 }return out;
}
function fitProjection(wrap,dock){
 const landscape=landscapeQuery.matches,yaw=presentationView==='left'?-45:0,w=wrap.clientWidth,h=wrap.clientHeight;
 if(!w||!h)return;
 const wr=wrap.getBoundingClientRect(),obstacles=landscape?[dock,wrap.closest('.boardColumn').querySelector('.enemyInfoDock'),...document.querySelectorAll('.gameTopBar>button,.appHeader>button')].filter(Boolean).map(e=>e.getBoundingClientRect()).filter(r=>r.width&&r.height).map(r=>({x1:r.left-wr.left-4,y1:r.top-wr.top-4,x2:r.right-wr.left+4,y2:r.bottom-wr.top+4})):[];
 const place=size=>{const shapes=projectionShapes(size,yaw),protection=[...shapes,...overlayProtection(size,yaw)],b=shapeBounds(shapes),x1=4-b.x1,x2=w-4-b.x2,y1=4-b.y1,y2=h-4-b.y2;if(x2<x1||y2<y1)return null;
  const cx=(w-b.x1-b.x2)/2,cy=(h-b.y1-b.y2)/2,positions=[];
  // A small screen-space fit search, not a camera control or input converter.
  for(const fx of [.5,0,.25,.75,1])for(const fy of [.5,0,.25,.75,1]){const x=x1+(x2-x1)*fx,y=y1+(y2-y1)*fy;if(obstacles.some(obstacle=>protection.some(poly=>intersectsRect(poly.map(p=>({x:p.x+x,y:p.y+y})),obstacle))))continue;positions.push({x,y,score:(x-cx)**2+(y-cy)**2});}
  positions.sort((a,b)=>a.score-b.score);return positions[0]||null;
 };
 // Portrait B retains v6's shared A/B scale and existing status clearance.
 if(!landscape){const envelope=size=>shapeBounds([0,-45].flatMap(a=>projectionShapes(size,a)));let lo=70,hi=800;for(let i=0;i<16;i++){const n=(lo+hi)/2,b=envelope(n);if(b.x2-b.x1<=w-8&&b.y2-b.y1<=h-8)lo=n;else hi=n;}const b=envelope(lo),active=shapeBounds(projectionShapes(lo,yaw));let y=(h-b.y1-b.y2)/2;const status=[...document.querySelectorAll('.kingZone.enemy .manaStat,.kingZone.enemy .graveButton')].map(e=>e.getBoundingClientRect()).filter(r=>r.width&&r.height),top=Math.max(0,...status.map(r=>r.bottom-wr.top+4));y+=Math.min(Math.max(0,top-y-active.y1),Math.max(0,h-4-y-active.y2));wrap.style.setProperty('--logical-board',lo+'px');wrap.style.setProperty('--plane-offset-x',(-(b.x1+b.x2)/2)+'px');wrap.style.setProperty('--plane-offset-y',(y-h/2)+'px');return;}
 let lo=30,hi=1000,best=place(lo);for(let i=0;i<17;i++){const n=(lo+hi)/2,p=place(n);if(p){lo=n;best=p;}else hi=n;}
 if(!best)return;
 // Give the deeper near platform clearance above the hand without rescaling
 // the board. Keep the fit's horizontal position and reserve far-side space.
 const outerEdge=.5+(royalGap+royalDepth)/5;
 const edge=(side)=>[-.3,.3].map(x=>fixedProject(x,side*outerEdge,lo,yaw).y);
 const near=Math.max(...edge(1)),far=Math.min(...edge(-1));
 const hand=$('hand')?.getBoundingClientRect();
 const handTop=hand?.height?hand.top-wr.top:h;
 const lift=Math.min(Math.max(0,best.y+near-handTop+3),Math.max(0,best.y+far-4));
 wrap.style.setProperty('--logical-board',lo+'px');
 wrap.style.setProperty('--plane-offset-x',(best.x-w/2)+'px');
 wrap.style.setProperty('--plane-offset-y',(best.y-lift-h/2)+'px');
}
function boardProjection(wrap){
 const size=parseFloat(wrap.style.getPropertyValue('--logical-board')),ox=wrap.clientWidth/2+parseFloat(wrap.style.getPropertyValue('--plane-offset-x')),oy=wrap.clientHeight/2+parseFloat(wrap.style.getPropertyValue('--plane-offset-y')),yaw=presentationView==='left'?-45:0;
 const at=(x,y)=>{const p=fixedProject(x-.5,y-.5,size,yaw);return {x:p.x+ox,y:p.y+oy};};
 return {at,size,ox,oy,yaw};
}
function projectCells(cells,wrap){
 if(wrap.dataset.renderMode!=='projected')return;
 const grid=wrap.querySelector('.boardGrid'),{at,size,ox,oy,yaw}=boardProjection(wrap);
 const point=(c,name,p,x,y)=>{const e=mark(c,name,0,0);e.style.left=(p.x-x)+'px';e.style.top=(p.y-y)+'px';};
 cells.forEach((c,i)=>{
  const row=Math.floor(i/5),col=i%5,coords=[[col/5,row/5],[(col+1)/5,row/5],[(col+1)/5,(row+1)/5],[col/5,(row+1)/5]],q=coords.map(([x,y])=>at(x,y));
  const x=Math.min(...q.map(p=>p.x)),y=Math.min(...q.map(p=>p.y)),w=Math.max(...q.map(p=>p.x))-x,h=Math.max(...q.map(p=>p.y))-y;
  Object.assign(c.style,{position:'absolute',left:x+'px',top:y+'px',width:w+'px',height:h+'px',clipPath:'polygon('+q.map(p=>(p.x-x)+'px '+(p.y-y)+'px').join(',')+')'});c.dataset.logicalSize=String(size/5);
  for(const [j,name]of ['nw','ne','se','sw'].entries())point(c,name,q[j],x,y);
  point(c,'foot',at((col+.5)/5,(row+.5)/5),x,y);point(c,'left',at(col/5,(row+.5)/5),x,y);point(c,'right',at((col+1)/5,(row+.5)/5),x,y);
 });
 for(const {row,edgeY,outward} of royalEdges){
  for(const [col,x,side] of [[1,1,'left'],[3,4,'right']]){
   const cell=cells[row+col],box=cell.style;
   for(const [name,depth] of [['inner',royalGap],['outer',royalGap+royalDepth]])
    point(cell,'royal-'+side+'-'+name,at(x/5,(edgeY+outward*depth)/5),parseFloat(box.left),parseFloat(box.top));
  }
 }
 for(const name of ['enemy','player']){const e=wrap.querySelector('.royalFoot.'+name),q=royalAnchor(name,size,yaw);e.style.left=(q.x+ox)+'px';e.style.top=(q.y+oy)+'px';}
 grid.setAttribute('viewBox','0 0 '+wrap.clientWidth+' '+wrap.clientHeight);grid.replaceChildren();
 const line=(axis,a,b)=>{const e=document.createElementNS('http://www.w3.org/2000/svg','path');e.dataset.gridAxis=axis;e.setAttribute('d','M'+a.x+' '+a.y+'L'+b.x+' '+b.y);grid.append(e);};
 for(let i=0;i<=5;i++){line('column',at(i/5,0),at(i/5,1));line('row',at(0,i/5),at(1,i/5));}
 refreshCellRings(cells,wrap,grid);
}

// Only public combat inputs cross this boundary. No command, turn start, or
// future board is constructed. Refresh the selected copy using Core's rule.
function enemyRange(core,refreshRights,definitions,{board,enchantments,abilityControls,viewer,activeSide,from,mana,maxMana}){
 const unit=board[from];
 if(!unit||unit.side===viewer)return null;
 const refresh=activeSide===viewer,copy={...unit},cells=board.slice();
 if(refresh)refreshRights(copy);
 cells[from]=copy;
 const state={board:cells,abilityControls,enchantments:enchantments.filter(e=>!e.hidden&&e.cardId!=='マイン'),
  players:{[unit.side]:{mana:refresh?maxMana:mana}}};
 const {moves,attackRange,king}=core.previewCombat(state,from,definitions);
 return {from,moves,attackRange,king};
}

// Keep inspection separate from legal targets, hit testing and the CPU animation.
function showEnemyRange(range){
 const board=$('board');
 if(!board)return;
 $('playerPedestal')?.classList.toggle('enemyReach',!!range?.king);
 if(!range&&!board.querySelector('[data-enemy-range]'))return;
 const cells=board.querySelectorAll('.cell');
 for(const c of cells){
  const k=Number(c.dataset.cell),move=range?.moves.includes(k),attack=range?.attackRange.includes(k);
  const kind=k===range?.from?'origin':move&&attack?'both':move?'move':attack?'attack':null;
  if(kind){
   c.dataset.enemyRange=kind;
   if(!c.querySelector('.enemyShade')){
    const shade=document.createElement('span');
    shade.className='enemyShade';shade.setAttribute('aria-hidden','true');c.append(shade);
   }
  }else if(c.hasAttribute('data-enemy-range')){
   delete c.dataset.enemyRange;c.querySelector('.enemyShade')?.remove();
  }
 }
 const wrap=board.closest('.boardWrap');
 if(wrap.dataset.renderMode==='projected')drawEnemyRings(cells,wrap,wrap.querySelector('.boardGrid'));
}
function drawEnemyRings(cells,wrap,grid){
 grid.querySelectorAll('.enemyRing').forEach(e=>e.remove());
 for(const c of cells){
  if(!c.dataset.enemyRange)continue;
  const foot=c.querySelector('[data-plane-point="foot"]');
  if(!foot)continue;
  const center=screenPoint(foot,wrap);
  const inset=c.dataset.enemyRange==='origin' ? .055 : .16;
  const ring=document.createElementNS('http://www.w3.org/2000/svg','polygon');
  ring.setAttribute('class','enemyRing '+c.dataset.enemyRange);
  ring.setAttribute('points',['nw','ne','se','sw'].map(name=>{
   const p=screenPoint(c.querySelector('[data-plane-point='+name+']'),wrap);
   return [p.x+(center.x-p.x)*inset,p.y+(center.y-p.y)*inset].join(',');
  }).join(' '));
  grid.append(ring);
 }
}
function refreshCellRings(cells,wrap,grid){grid.querySelectorAll('polygon,text').forEach(e=>e.remove());
 // These rings reflect existing presenter classes, never recalculate legal actions.
 for(const c of cells)if(c.classList.contains('cellEnchanted')&&!current?.board[Number(c.dataset.cell)]){const e=document.createElementNS('http://www.w3.org/2000/svg','text'),p=screenPoint(c.querySelector('[data-plane-point="foot"]'),wrap);e.setAttribute('x',p.x);e.setAttribute('y',p.y+4);e.setAttribute('text-anchor','middle');e.setAttribute('font-size','12');e.dataset.cellEffect=c.dataset.cell;e.textContent=c.classList.contains('ownMine')?'✹':'🔮';grid.append(e);}

 drawEnemyRings(cells,wrap,grid);
 for(const c of cells){const colors=[['selected','#55a8ff'],['spellTarget','#ffad4e'],['cpuSelected','#ffd36b'],['cellEnchanted','#9b7cff']];for(const [name,color]of colors)if(c.classList.contains(name)){const e=document.createElementNS('http://www.w3.org/2000/svg','polygon');e.setAttribute('points',['nw','ne','se','sw'].map(name=>{const p=screenPoint(c.querySelector('[data-plane-point='+name+']'),wrap);return p.x+','+p.y;}).join(' '));e.setAttribute('fill','none');e.setAttribute('stroke',color);e.setAttribute('stroke-width','3');e.dataset.highlight=name;grid.append(e);}}
}
function syncLayout(){
 const landscape=landscapeQuery.matches;
 const projected=landscape||presentationView==='left';
 document.body.classList.toggle('layout-landscape',landscape);
 document.body.classList.toggle('view-left',presentationView==='left');
 document.body.classList.toggle('projected-board',projected);
 const app=$('app'),column=document.querySelector('.boardColumn'),wrap=$('board')?.closest('.boardWrap');
 if(!app||!wrap)return;
 if(!projected&&wrap.dataset.renderMode==='projected')restoreNativePlane($('board'),wrap);
 wrap.dataset.renderMode=projected?'projected':'native';
 const infoDock=arrangeLandscapeInfo(landscape,app,column,wrap);
 arrangeBattleStrip(landscape,app);
 if(landscape){const viewport=visualViewport?.height||innerHeight,top=app.getBoundingClientRect().top+scrollY,safe=parseFloat(getComputedStyle(document.body).paddingBottom)||0;app.style.setProperty('--play-height',Math.max(260,Math.floor(viewport-top-safe-4))+'px');}else app.style.removeProperty('--play-height');
 const mana=column?.querySelector('.kingZone.player .manaStat')||app.querySelector('.manaDock .manaStat'),dock=app.querySelector('.manaDock'),zone=column?.querySelector('.kingZone.player');
 if(mana&&dock&&zone)(landscape?dock:zone).append(mana);
 const enemyZone=column?.querySelector(".kingZone.enemy"),enemyDock=app.querySelector(".enemyManaDock"),enemyMana=enemyZone?.querySelector(".manaStat")||enemyDock?.querySelector(".manaStat");
 if(enemyMana&&enemyDock&&enemyZone)(landscape?enemyDock:enemyZone).append(enemyMana);
 if(projected)fitProjection(wrap,infoDock);
 positionBattleLog();
}
function screenPoint(element,relative){const r=element.getBoundingClientRect(),o=relative.getBoundingClientRect();return {x:r.left-o.left,y:r.top-o.top};}
function mark(cell,name,x,y){let e=cell.querySelector('[data-plane-point="'+name+'"]');if(!e){e=document.createElement('span');e.className='planePoint';e.dataset.planePoint=name;e.setAttribute('aria-hidden','true');cell.append(e);}e.style.left=x+'%';e.style.top=y+'%';return e;}
function prepareCells(cells){cells.forEach((cell,i)=>{
 if(!cell.hasAttribute('data-cell'))cell.dataset.cell=String(i);
 mark(cell,'foot',50,50);mark(cell,'left',0,50);mark(cell,'right',100,50);
 for(const [name,x,y]of [['nw',0,0],['ne',100,0],['se',100,100],['sw',0,100]])mark(cell,name,x,y);
});
 // Native grid markers use the same cell fractions before the CSS transform.
 for(const {row,edgeY,outward} of royalEdges){
  const y=edgeY?100:0;
  for(const [col,x,side] of [[1,0,'left'],[3,100,'right']]){
   const cell=cells[row+col];
   if(!cell)continue;
   for(const [name,depth] of [['inner',royalGap],['outer',royalGap+royalDepth]])
    mark(cell,'royal-'+side+'-'+name,x,y+100*outward*depth);
  }
 }
}
function refreshPresentation(){if(current)renderPieces(current);else syncLayout();}
function queuePresentation(){if(layoutFrame)return;layoutFrame=requestAnimationFrame(()=>{layoutFrame=0;refreshPresentation();});}
window.addEventListener('resize',queuePresentation);
window.addEventListener('orientationchange',queuePresentation);
landscapeQuery.addEventListener('change',queuePresentation);
window.visualViewport?.addEventListener('resize',queuePresentation);
function bindPresentation(){
 bindHandScroll();
 $('infoContent')?.addEventListener('scroll',positionOpponentCard,{passive:true});
 const log=document.querySelector('.layoutLog');
 if(log){
  log.open=false;
  log.addEventListener('toggle',()=>{
   positionBattleLog();
   if(log.open&&!document.body.classList.contains('tutorial-mode'))$('log').scrollTop=$('log').scrollHeight;
   queueTutorialPresentation();
  });
  if(typeof ResizeObserver!=='undefined')new ResizeObserver(positionBattleLog).observe(log.querySelector('.logPanel'));
 }
 const wrap=$('board')?.closest('.boardWrap');if(wrap&&typeof ResizeObserver!=='undefined')new ResizeObserver(queuePresentation).observe(wrap);
 syncLayout();
}
function startPlayPresentation(){
 closeReader();
 detailContext=null;detailNotice=null;
 const log=document.querySelector('.layoutLog');if(log)log.open=false;
 setLatestAction();clearOpponentCards();clearAttackDamage();clearBattleOutcome();SummonPresentation.clear();
 previousLogExplanation=false;tutorialExplanation=null;
}
// The projected stream also includes the legacy identity of a face-down Mine.
function visibleCardUse(event,viewer){return !event.hidden&&(event.cardId!=='マイン'||event.side===viewer);}
// Only format public fields. In online play, a before/after difference is a
// net change, not an individual hit or proof that a missing token was defeated.
function describeBattleAction(events,{viewer,activeSide,before,after,turn,definitions}){
 const sides=['p','c'],other=side=>side==='p'?'c':'p';
 const label=side=>side===viewer?'あなた':'相手';
 // Only the formatter can mint a reference. Resolve these local indices before
 // writing either the visible log or its plain-text summary. Never scan names.
 const ids=[];
 const ref=id=>Object.hasOwn(definitions,id)?'\uE000'+(ids.push(id)-1)+'\uE001':id;
 const parts=text=>text.split(/\uE000(\d+)\uE001/).map((s,i)=>i%2?{id:ids[+s]}:s);
 const plain=text=>parts(text).map(p=>p.id??p).join('');
 const name=(piece,fallback='クリーチャー')=>ref(piece?.type||fallback);
 const unit=(piece,fallback)=>sides.includes(piece?.side)?label(piece.side)+'の'+name(piece,fallback):name(piece,fallback);
 const king=side=>label(side)+'の王';
 const board=(before?.board||[]).slice();
 const finalBoard=after?.board||[];
 const initialBoard=board.slice();
 const hpText=(from,to)=>Number.isFinite(from)&&Number.isFinite(to)?'（HP '+Math.max(0,from)+'→'+Math.max(0,to)+'）':'';
 const kingHP=Object.fromEntries(sides.map(side=>[side,before?.players?.[side]?.kingHp]));
 const find=(pieces,id)=>id==null?null:pieces.find(p=>p?.sourceInstanceId===id);
 const publicEnchant=e=>e&&!e.hidden&&e.cardId!=='マイン';
 const priorEnchant=new Map((before?.enchantments||[]).filter(publicEnchant).map(e=>[e.instanceId,e]));
 const finalEnchant=new Map((after?.enchantments||[]).filter(publicEnchant).map(e=>[e.instanceId,e]));
 const shownEffects=new Set(),shownWeak=new Set(),shownDamage=new Map(),shownDefeat=new Set(),shownToken=new Set();
 const manaEvents=new Set();
 const first=(...types)=>events.find(e=>types.includes(e.type));
 const card=events.find(e=>e.type==='card:played'&&visibleCardUse(e,viewer)&&Object.hasOwn(definitions,e.cardId));
 const hiddenCard=events.some(e=>e.type==='card:played'&&!visibleCardUse(e,viewer));
 const charge=first('mana:charged');
 const start=first('turn:started'),turnEnd=first('turn:ended');
 const attack=first('creature:attacked','creature:attack-resolved');
 const ability=first('creature:ability-used','king:ability-used','king:attack-targeted'),move=first('creature:moved');
 const end=first('game:over');
 const primary=card||charge||start||ability||attack||move;
 const lines=[],defeated=[];
 let title='',short='',drawSide=null,drawCount=0;
 const add=(text,summary='')=>lines.push({text,summary});
 function flushDraw(){
  if(drawCount)add(label(drawSide)+'が'+drawCount+'枚ドロー');
  drawCount=0;
 }
 const position=k=>boardPosition(k,viewer);
 const targetName=(target,pieces)=>target?.kind==='king'?king(target.side)
  :target?.kind==='creature'?unit(find(pieces,target.instanceId))
  :target?.kind==='cell'?position(target.k):target?.kind==='global'?'盤面全体':'';
 const pieceFor=(k,id)=>find(board,id)||find(initialBoard,id)||find(finalBoard,id)||board[k];
 const knownTarget=e=>e.targetKind==='king'||e.to===null?king(e.side||other(e.attacker?.side||board[e.from]?.side||activeSide))
  :unit(e.target||board[e.to]);
 const causeNames={salamander_counter:'反撃',attack_destroy_damaged:'破壊能力'};
 if(card)title=label(card.side)+'：'+ref(card.cardId)+(definitions[card.cardId].type==='creature'?'を召喚':'を使用');
 else if(charge)title=label(charge.side)+'：'+ref(charge.cardId)+'をマナに置いた';
 else if(start)title='ターン '+(turn??after?.turn??'')+'｜'+label(start.side)+'のターン開始';
 else if(ability){
  const source=ability.type==='creature:ability-used'?name(board[ability.from]):'王';
  title=label(ability.side)+'：'+source+(ability.type==='king:attack-targeted'?'が'+unit(board[ability.cell])+'を攻撃':'の能力を使用');
  if(ability.type==='king:attack-targeted')short=label(ability.side)+'：王が攻撃';
 }else if(attack){
  const actor=attack.attacker||board[attack.from];
  const subject=label(actor?.side||activeSide)+'：'+name(actor);
  title=subject+'が'+knownTarget(attack)+'を攻撃';
  short=subject+'が攻撃';
 }else if(move){
  const piece=board[move.from];
  title=label(activeSide)+'：'+(piece?.side===activeSide?name(piece)+'が移動':unit(piece)+'を移動');
 }else if(turnEnd)title=label(turnEnd.side)+'のターン終了';
 function resource(side,from,to){
  if(!from||!to)return;
  const changes=[['mana','未使用マナ'],['maxMana','最大マナ']].flatMap(([key,label])=>
   !Number.isFinite(from[key])||!Number.isFinite(to[key])||from[key]===to[key]?[]:[label+' '+from[key]+'→'+to[key]]);
  if(changes.length)add(label(side)+'の'+changes.join('、'));
 }
 let priorMove=null;
 for(const e of events){
  if(e.type==='card:drawn'){
   if(drawCount&&e.side!==drawSide)flushDraw();
   drawSide=e.side;drawCount++;continue;
  }
  // Consecutive draws can be counted together. Other results retain event order.
  flushDraw();
  switch(e.type){
   case 'creature:moved': {
    const swapping=priorMove?.displaced&&priorMove.from===e.to&&priorMove.to===e.from;
    const piece=swapping?priorMove.displaced:board[e.from];
    if(e!==primary&&piece)add(unit(piece)+'が移動');
    const displaced=board[e.to];board[e.to]=piece;
    if(!swapping)board[e.from]=null;
    priorMove={from:e.from,to:e.to,displaced};break;
   }
   case 'creature:exiled':case 'creature:vanished':
    add(unit(board[e.cell])+(e.type==='creature:exiled'?'を追放':'が消滅'));
    shownDefeat.add(board[e.cell]?.sourceInstanceId);board[e.cell]=null;break;
   case 'creature:returned':
   case 'creature:summoned': {
    const final=finalBoard[e.cell],id=final?.type===e.cardId&&final.side===e.side?final.sourceInstanceId:
     events.find(d=>d.type==='creature:defeated'&&d.cell===e.cell&&d.cardId===e.cardId)?.instanceId;
    board[e.cell]={type:e.cardId,side:e.side,sourceInstanceId:id,hp:definitions[e.cardId]?.hp};
    if(e.type==='creature:summoned'&&!e.token&&definitions[card?.cardId]?.type==='spell')add(unit(board[e.cell])+'を召喚');
    if(e.type==='creature:returned')add(unit(board[e.cell])+'が帰還');
    if(e.token){add(unit(board[e.cell])+'を生成');if(id!=null)shownToken.add(id);}
    break;
   }
   case 'damage:guarded':
    add(unit(board[e.guardian])+'が'+unit(board[e.cell])+'への'+e.amount+'ダメージを肩代わり');break;
   case 'advance:offered':
    if(!events.some(result=>result.type==='advance:chosen'&&result.instanceId===e.instanceId))
     add(label(e.side)+'の敵陣突破：ドロー選択待ち');
    break;
   case 'advance:chosen':
    add(label(e.side)+(e.accept?'は敵陣突破のドローを選択':'は敵陣突破のドローを辞退'));break;
   case 'advance:rewarded':
    add((e.side===viewer?'あなた':'相手')+'の'+(e.kind==='draw'?'敵陣突破！ 1枚ドロー':e.capped?'士気高揚！ 最大マナ上限':'士気高揚！ 最大マナ＋1'));break;
   case 'creature:damaged': {
    const piece=board[e.cell],old=piece?.hp,next=Number.isFinite(old)?old-e.amount:undefined;
    const target=unit(piece);
    const entry={text:target+'に'+e.amount+'ダメージ'+hpText(old,next),summary:target+'に'+e.amount+'ダメージ'};
    lines.push(entry);shownDamage.set(e.cell,entry);
    if(piece)board[e.cell]={...piece,hp:next};
    break;
   }
   case 'creature:defeated': {
    const piece=pieceFor(e.cell,e.instanceId),target=unit(piece&&{...piece,type:e.cardId||piece.type},e.cardId);
    const hit=shownDamage.get(e.cell);
    if(hit&&lines.at(-1)===hit){hit.text+='、撃破';hit.summary='';}
    else add(target+'を撃破');
    defeated.push(target);
    shownDefeat.add(e.instanceId);shownDamage.delete(e.cell);board[e.cell]=null;break;
   }
   case 'king:damaged':
    add(king(e.side)+'に'+e.amount+'ダメージ'+hpText(kingHP[e.side],e.hp),king(e.side)+'に'+e.amount+'ダメージ');
    kingHP[e.side]=e.hp;break;
   case 'king:hp-set':
    if(e.before!==e.after)add(king(e.side)+'のHP '+e.before+'→'+e.after);
    kingHP[e.side]=e.after;break;
   case 'creature:healed':
   case 'king:healed': {
    const piece=find(board,e.instanceId),target=e.type==='king:healed'?king(e.side):unit(piece);
    if(e.amount>0)add(target+'を'+e.amount+'回復'+hpText(e.hp-e.amount,e.hp));
    if(piece)board[board.indexOf(piece)]={...piece,hp:e.hp};
    else if(e.type==='king:healed')kingHP[e.side]=e.hp;
    break;
   }
   case 'mana:gained':
   case 'mana:changed':
    if(e.before?.mana!==e.after?.mana||e.before?.maxMana!==e.after?.maxMana){
     resource(e.side,e.before,e.after);
     manaEvents.add(e.side);
    }
    break;
   case 'creature:weakened': {
    const changed=finalBoard.filter(p=>p?.type===e.creature&&p.paralyzed&&
     !find(initialBoard,p.sourceInstanceId)?.paralyzed&&!shownWeak.has(p.sourceInstanceId));
    if(changed.length===1){shownWeak.add(changed[0].sourceInstanceId);add(unit(changed[0])+'に衰弱を付与');}
    else if(changed.length===0&&!finalBoard.some(p=>p?.type===e.creature&&shownWeak.has(p.sourceInstanceId)))add(ref(e.creature)+'に衰弱を付与');
    break;
   }
   case 'creature:controller-changed':
   case 'creature:promoted': {
    const old=e.before,next=e.after;
    if(e.type==='creature:promoted')add(unit(old)+'が'+ref(e.to)+'に変身'+hpText(old?.hp,next?.hp));
    else add(unit(old)+'の支配権が'+label(e.to)+'へ移動');
    if(board[e.cell]?.sourceInstanceId===old?.sourceInstanceId)board[e.cell]=next;
    break;
   }
   case 'enchantment:moved': {
    const from=targetName(priorEnchant.get(e.instanceId)?.target,initialBoard);
    const to=targetName(finalEnchant.get(e.instanceId)?.target,finalBoard);
    if(from&&to)add(ref(e.cardId)+'を'+from+'から'+to+'へ移動');
    shownEffects.add(e.instanceId);break;
   }
   case 'enchantment:cast':
   case 'enchantment:removed':
   case 'enchantment:expired': {
    if(!publicEnchant(e))break;
    const cast=e.type==='enchantment:cast',effect=(cast?finalEnchant:priorEnchant).get(e.instanceId);
    const target=targetName(effect?.target,cast?finalBoard:initialBoard);
    const verb=cast?'を付与':['dispelled','ability'].includes(e.reason)?'を解除':e.reason==='creature-defeated'||e.reason==='invalid-target'?'が解除':'の効果が終了（期限切れ）';
    add((target?target+'の':'')+ref(e.cardId)+verb);
    shownEffects.add(e.instanceId);break;
   }
   case 'enchantment:triggered':
    if(e.cardId==='マイン')add(ref(e.cardId)+'が発動');break;
   case 'ability:resolved': {
    const details={blood_oath:'ATK＋3',funeral_fire:'葬火が発動',rally_move:'移動権を回復'};
    const subject=find(board,e.instanceId);
    if(details[e.ability]&&subject)add(unit(subject)+'：'+details[e.ability]);
    break;
   }
   case 'ability:triggered':
    if(causeNames[e.ability])add(unit(board[e.cell])+'の'+causeNames[e.ability]+'が発動');break;
   case 'dispel:resolved':
    if(!e.removed)add('解除できる効果なし');break;
   case 'pressure:resolved':
    if(!e.success)add('圧殺の発動条件を満たさず不発');break;
  }
 }
 flushDraw();
 if(after){
  for(const next of finalBoard){
   if(!next)continue;
   const id=next.sourceInstanceId,old=find(initialBoard,id),tracked=find(board,id);
   if(old&&tracked&&tracked.type!==next.type)add(unit(tracked)+'が'+ref(next.type)+'に変身');
   if(old&&tracked&&tracked.side!==next.side)add(unit(tracked)+'の支配権が'+label(next.side)+'へ移動');
   if(old&&tracked?.type===next.type&&tracked.hp!==next.hp){
    const change=unit(next)+'のHP '+tracked.hp+'→'+next.hp;
    add(change,change);
   }
   // Projected online events omit token summons. A generated copy of a
   // deckable card (土ゴーレム) is marked on the public piece, not the definition.
   if(!old&&!shownToken.has(id)&&(definitions[next.type]?.token||next.generatedToken))add(unit(next)+'を生成');
   if(!shownWeak.has(id)&&!!old?.paralyzed!==!!next.paralyzed)add(unit(next)+(next.paralyzed?'に衰弱を付与':'の衰弱が解除'));
   if((next.poisonTurns||0)>(old?.poisonTurns||0))add(unit(next)+'に毒を付与');
   else if(old?.poisonTurns&&!next.poisonTurns)add(unit(next)+'の毒が解除');
   else if(old?.poisonTurns>next.poisonTurns)add(unit(next)+'の毒：残り'+next.poisonTurns+'ターン');
  }
  // A matching public graveyard instance is evidence of defeat on the
  // current rules path. A disappearance by itself has no such meaning.
  const graveyard=new Map(sides.flatMap(side=>(after.players?.[side]?.graveyard||[]).map(card=>[card.instanceId,card])));
  for(const old of initialBoard){
   if(!old||shownDefeat.has(old.sourceInstanceId)||find(finalBoard,old.sourceInstanceId))continue;
   if(graveyard.get(old.sourceInstanceId)?.cardId===old.type){
    add(unit(old)+'を撃破');defeated.push(unit(old));
   }else add(unit(old)+'が戦場から離れました');
  }
  for(const [id,e] of finalEnchant)if(!priorEnchant.has(id)&&!shownEffects.has(id)){
   const target=targetName(e.target,finalBoard);
   add((target?target+'の':'')+ref(e.cardId)+'を付与');
  }
  for(const [id,e] of priorEnchant)if(!finalEnchant.has(id)&&!shownEffects.has(id))add(ref(e.cardId)+'の効果が終了');
  for(const side of sides){
   if(!hiddenCard&&!manaEvents.has(side))resource(side,before?.players?.[side],after.players?.[side]);
   const next=after.players?.[side]?.kingHp,old=kingHP[side];
   if(Number.isFinite(old)&&Number.isFinite(next)&&old!==next)add(king(side)+'のHP '+old+'→'+next);
  }
 }
 if(end){
  const outcome=end.winner==null?'引き分け':end.winner===viewer?'あなたの勝利':'相手の勝利';
  const reasons={KING_HP_ZERO:'王のHPが0',DECK_EXHAUSTED:'山札切れ',DRAW_FAILED:'山札切れ',SURRENDER:label(other(end.winner))+'が投了',
   SIMULTANEOUS_LOSS:'双方が敗北条件を満たした',SEQUENTIAL_LOSS:'敗北条件を満たした',STATE_LOSS:'敗北条件を満たした'};
  const text='対戦終了｜'+outcome+(reasons[end.reason]?'（'+reasons[end.reason]+'）':'');
  if(title)add(text,outcome);else title=text;
 }
 if(!title&&lines.length)title=lines.shift().text;
 if(!title)return null;
 const result=defeated.length?defeated[0]+'が撃破された'+(defeated.length>1?'（計'+defeated.length+'体）':'')
  :lines.find(line=>line.summary)?.summary;
 return {title:parts(title),summary:plain(result?(short||title)+' → '+result:title),lines:lines.map(line=>parts(line.text)),card,turn:!!start};
}

function setLatestAction(text='直近の行動はありません'){
 $('latestActionText').textContent=text;
 if(landscapeQuery.matches)positionBattleLog();
}
function restoreLatestAction(){
 closeReader();
 const rows=$('log').querySelectorAll('[data-battle-action]');
 setLatestAction(rows[rows.length-1]?.dataset.summary);
}
function appendBattleLog(row){
 const log=$('log');
 const atEnd=log.scrollHeight-log.clientHeight-log.scrollTop<=3;
 const top=log.scrollTop;
 // Take offsets before changing the bounded history so a reader can stay
 // on the same surviving line when old entries are removed.
 const remove=Math.max(0,log.children.length-99);
 const removedHeight=remove?(log.children[remove]?.offsetTop??0)-log.firstElementChild.offsetTop:0;
 log.append(row);
 for(let i=0;i<remove;i++)log.firstElementChild.remove();
 log.scrollTop=atEnd?log.scrollHeight:Math.max(0,top-removedHeight);
}
function battleLogNotice(text){
 const row=document.createElement('div');
 row.textContent=text;appendBattleLog(row);
}
const damageDuration=800;
const damageNumbers=new Map();
const damageOffsets=[0,-18,18,-33,33];
function clearAttackDamage(){
 for(const [element,{timer}] of damageNumbers){clearTimeout(timer);element.remove();}
 damageNumbers.clear();
}
function positionAttackDamage(){
 for(const [element,{target,offset}] of damageNumbers){
  let x,y;
  if(typeof target==='number'){
   const foot=$('board').querySelector(`[data-cell="${target}"] [data-plane-point="foot"]`);
   if(!foot)continue;
   const r=foot.getBoundingClientRect();
   x=r.left;y=r.top-12;
  }else{
   const r=$(target+'Pedestal').querySelector('.crownModel').getBoundingClientRect();
   x=r.left+r.width/2;y=r.top+r.height/2-8;
  }
  element.style.left=Math.min(innerWidth-18,Math.max(18,x+offset))+'px';
  element.style.top=Math.min(innerHeight-18,Math.max(18,y-Math.abs(offset)*.3))+'px';
 }
}
function showHpNumber(target,amount,healing=false){
 if(!Number.isSafeInteger(amount)||amount<0||healing&&amount===0)return;
 let layer=$('attackDamageLayer');
 if(!layer){
  layer=document.createElement('div');layer.id='attackDamageLayer';
  layer.setAttribute('aria-hidden','true');document.body.append(layer);
 }
 const used=new Set([...damageNumbers.values()].filter(entry=>entry.target===target).map(entry=>entry.offset));
 const offset=damageOffsets.find(value=>!used.has(value))??0;
 const element=document.createElement('span');
 element.className='attackDamageNumber';
 element.dataset.damageTarget=String(target);
 if(healing)element.classList.add('healingNumber');
 element.textContent=String(amount);
 element.style.setProperty('--damage-duration',damageDuration+'ms');
 damageNumbers.set(element,{target,offset,timer:setTimeout(()=>{
  element.remove();damageNumbers.delete(element);
 },damageDuration)});
 positionAttackDamage();
 layer.append(element);
}
// Attach visuals only to the resolved impact, including guardian redirection and zero.
function* attackImpacts(events,viewer){
 for(const [i,attack] of events.entries()){
  if(attack.type!=='creature:attacked')continue;
  const next=events[i+1];
  if(attack.targetKind==='king'||attack.to===null){
   if(next?.type==='king:damaged'&&next.selfInflicted!==true&&['p','c'].includes(next.side))
    yield {target:next.side===viewer?'player':'enemy',amount:next.amount,event:next};
   continue;
  }
  if(!Number.isInteger(attack.to)||attack.to<0||attack.to>=25)continue;
  const guard=next?.type==='damage:guarded'&&next.cell===attack.to?next:null;
  const target=guard?guard.guardian:attack.to,hit=guard?events[i+2]:next;
  if(hit?.type==='creature:damaged'&&hit.selfInflicted!==true&&hit.cell===target)
   yield {target,amount:hit.amount,event:hit};
  else if(!guard&&hit?.type==='creature:attack-resolved'&&hit.from===attack.from&&hit.to===attack.to)
   yield {target,amount:0,event:hit};
 }
}
function presentHpNumbers(events,viewer,impacts=[...attackImpacts(events,viewer)]){
 if(document.visibilityState!=='visible')return;
 const byEvent=new Map(impacts.map(impact=>[impact.event,impact]));
 for(const event of events){
  const impact=byEvent.get(event);
  if(impact){showHpNumber(impact.target,impact.amount);continue;}
  switch(event.type){
   case 'king:damaged':if(event.selfInflicted!==true)break;
   case 'king:healed':
    if(['p','c'].includes(event.side))showHpNumber(event.side===viewer?'player':'enemy',event.amount,event.type==='king:healed');
    break;
   case 'creature:damaged':if(event.selfInflicted!==true)break;
   case 'creature:healed':
    if(Number.isInteger(event.cell)&&event.cell>=0&&event.cell<25)showHpNumber(event.cell,event.amount,event.type==='creature:healed');
    break;
  }
 }
}

function appendParts(node,parts){
 for(const part of parts){
  if(typeof part==='string'){node.append(part);continue;}
  const button=document.createElement('button');
  button.type='button';button.className='battleCardLink';button.textContent=part.id;
  node.append(button);
 }
}
function presentBattleAction(events,context){
 const action=describeBattleAction(events,context);
 if(!action)return;
 const row=document.createElement('div'),heading=document.createElement('div');
 row.dataset.battleAction='';row.dataset.revision=context.revision;row.dataset.summary=action.summary;
 if(action.turn)row.className='battleLogTurn';
 heading.className='battleLogHeading';appendParts(heading,action.title);row.append(heading);
 for(const line of action.lines){
  const result=document.createElement('div');
  result.className='battleLogResult';result.append('→ ');appendParts(result,line);row.append(result);
 }
 appendBattleLog(row);if(!context.tutorial)setLatestAction(action.summary);
 if(context.animate&&action.card&&action.card.side!==context.viewer&&['p','c'].includes(action.card.side)&&document.visibilityState==='visible'){
  const {cardId}=action.card,definition=context.definitions[cardId];
  if((definition.deckType??'normal')==='normal'&&['creature','spell','enchant'].includes(definition.type))enqueueOpponentCard(cardId,definition);
 }
}

// The fixed layer owns presentation time only. Neither Core nor online receipt waits on it.
const turnPresentationMs=Object.freeze({dice:2310,diceHold:700,order:2000,turn:1050});
let turnSequence=null;
const turnQueue=[];
let battleChoice=null,battleChoiceContext=null;
const turnPresentationBusy=()=>turnSequence!==null;

function diceForMatch(seed,first){
 // There are 30 ordered, unequal rolls. Choose a pair independent of game RNG
 // and orient it to the already decided side. Both peers hash the same ID.
 let hash=2166136261;
 for(const char of seed)hash=Math.imul(hash^char.codePointAt(0),16777619);
 const pair=(hash>>>0)%15;
 let index=0;
 for(let high=2;high<=6;high++){
  for(let low=1;low<high;low++){
   if(index++===pair)return first==='p'?{p:high,c:low}:{p:low,c:high};
  }
 }
}
const dicePips=[[],[5],[1,9],[1,5,9],[1,3,7,9],[1,3,5,7,9],[1,3,4,6,7,9]];
function setDieFace({cube,own},value){
 cube.dataset.roll=value;
 cube.setAttribute('aria-label',(own?'あなた':'相手')+' '+value+'の目');
 const pips=dicePips[value].map(index=>{
  const pip=document.createElement('i');pip.className='turnPip'+index;return pip;
 });
 cube.replaceChildren(...pips);
}
function die(side,viewer,value){
 const anchor=document.createElement('div'),cube=document.createElement('span'),own=side===viewer;
 anchor.className='turnDieAnchor';anchor.dataset.die=own?'own':'enemy';
 cube.className='turnDie';cube.setAttribute('role','img');
 anchor.append(cube);return {anchor,cube,side,own,value};
}
function rollDice(pair,dice){
 const settle=()=>{
  for(const die of dice)setDieFace(die,die.value);
  pair.removeAttribute('aria-hidden');
 };
 if(matchMedia('(prefers-reduced-motion: reduce)').matches){settle();return;}
 const duration=turnPresentationMs.dice-turnPresentationMs.diceHold;
 const start=performance.now();
 const animations=dice.map(({cube,side})=>cube.animate(
  [{transform:'rotate(0deg)'},{transform:side==='p'?'rotate(720deg)':'rotate(-720deg)'}],
  {duration,easing:'cubic-bezier(.2,.55,.4,1)'}
 ));
 pair.setAttribute('aria-hidden','true');
 let frame,previous=-1;
 function stop(){
  cancelAnimationFrame(frame);for(const animation of animations)animation.cancel();
 }
 function tick(now){
  const progress=Math.max(0,(now-start)/duration);
  if(progress>=1){stop();settle();return;}
  // Space the changes progressively farther apart as the dice slow down.
  // These faces are visual only and never consume the match RNG.
  const step=Math.floor((1-(1-progress)**2)*16);
  if(step!==previous){
   for(const die of dice)setDieFace(die,(die.value+step*(die.side==='p'?1:5))%6+1);
   previous=step;
  }
  frame=requestAnimationFrame(tick);
 }
 tick(start);
 return stop;
}
// Use the rendered cells in screen space, including the projected board.
function positionBoardAnnouncement(rects){
 const panels=[$('turnPopup'),$('battleOutcomePopup')].filter(panel=>panel?.firstElementChild);
 if(!panels.length)return;
 rects??=Array.from($('board').querySelectorAll('.cell'),cell=>cell.getBoundingClientRect());
 if(!rects.length)return;
 const viewport=window.visualViewport;
 const x=viewport?.offsetLeft??0,y=viewport?.offsetTop??0;
 const left=Math.max(x,Math.min(...rects.map(r=>r.left)));
 const top=Math.max(y,Math.min(...rects.map(r=>r.top)));
 const right=Math.min(x+(viewport?.width??innerWidth),Math.max(...rects.map(r=>r.right)));
 const bottom=Math.min(y+(viewport?.height??innerHeight),Math.max(...rects.map(r=>r.bottom)));
 const width=right-left,height=bottom-top;
 for(const panel of panels){
  const group=panel.firstElementChild;
  group.style.visibility=width>0&&height>0?'visible':'hidden';
  if(width<=0||height<=0)continue;
  const origin=panel.getBoundingClientRect();
  Object.assign(group.style,{left:(left-origin.left)+'px',top:(top-origin.top)+'px',width:width+'px',height:height+'px'});
  if(group.classList.contains('openingPresentation')){
   group.style.setProperty('--opening-board-height',height+'px');
   group.style.setProperty('--opening-die-limit',Math.min(height,width)*.28+'px');
  }
 }
}
const royalDefeatMs=220,outcomeNoticeMs=850;
let battleOutcomeTimer=null;
function finishBattleOutcome(){
 clearTimeout(battleOutcomeTimer);battleOutcomeTimer=null;
 $('battleOutcomePopup')?.remove();
 document.body.classList.remove('battleOutcomeActive');
}
function clearBattleOutcome(){
 finishBattleOutcome();
 for(const pedestal of document.querySelectorAll('.royalDefeated')){
  pedestal.classList.remove('royalDefeated');pedestal.style.removeProperty('--royal-defeat-duration');
 }
}
function presentBattleOutcome(events,viewer,players){
 const end=events.find(event=>event.type==='game:over');
 if(!end||document.visibilityState!=='visible'||battleOutcomeTimer!==null)return;
 const label=end.winner==null?'引き分け':end.winner===viewer?'勝利':'敗北';
 const style=end.winner==null?'draw':end.winner===viewer?'win':'loss';
 document.body.classList.add('battleOutcomeActive');
 let defeated=false;
 for(const side of ['p','c']){
  if(players[side].kingHp!==0)continue;
  const pedestal=$(side===viewer?'playerPedestal':'enemyPedestal');
  pedestal.style.setProperty('--royal-defeat-duration',royalDefeatMs+'ms');
  pedestal.classList.add('royalDefeated');
  defeated=true;
 }
 function announce(){
  const panel=document.createElement('div'),group=document.createElement('div'),notice=document.createElement('span');
  panel.id='battleOutcomePopup';panel.setAttribute('role','status');
  group.className='boardAnnouncement';
  notice.className='battleOutcomeNotice';notice.dataset.outcome=style;notice.textContent=label;
  group.append(notice);panel.append(group);document.body.append(panel);
  positionBoardAnnouncement();
  battleOutcomeTimer=setTimeout(finishBattleOutcome,outcomeNoticeMs);
 }
 if(defeated)battleOutcomeTimer=setTimeout(announce,royalDefeatMs);
 else announce();
}
function cancelTurnPresentation(preserveChoice=false){
 if(!preserveChoice){battleChoice=null;battleChoiceContext=null;}
 turnQueue.length=0;
 if(!turnSequence)return;
 clearTimeout(turnSequence.timer);turnSequence.stopStage?.();turnSequence=null;
 const panel=$('turnPopup');panel.hidden=true;panel.replaceChildren();delete panel.dataset.stage;
 panel.classList.remove('ownTurn','enemyTurn');
}
function finishTurnPresentation(){
 if(!turnSequence)return;
 const done=turnSequence.done,queued=turnQueue.splice(0);
 cancelTurnPresentation(true);
 if(document.visibilityState!=='visible'){done?.();for(const item of queued)item.done?.();return;}
 turnQueue.push(...queued);done?.();
 if(!turnPresentationBusy()&&turnQueue.length){
  const item=turnQueue.shift();showTurnSequence(item.stages,item.done,true);
 }
 if(!turnPresentationBusy()&&opponentCardTimer===null&&opponentCards.length)showOpponentCard();
}
function showTurnSequence(stages,done,append=false){
 if(document.visibilityState!=='visible'){done?.();return;}
 if(turnPresentationBusy()&&append){turnQueue.push({stages,done});return;}
 if(turnPresentationBusy())cancelTurnPresentation();
 const panel=$('turnPopup'),sequence=turnSequence={timer:null,done,stages};
 function next(){
  if(turnSequence!==sequence)return;
  const stage=stages.shift();
  if(!stage){finishTurnPresentation();return;}
  sequence.stopStage?.();
  sequence.current=stage;
  panel.dataset.stage=stage.kind;
  panel.classList.toggle('ownTurn',stage.own===true);panel.classList.toggle('enemyTurn',stage.own===false);
  if(panel.firstChild!==stage.content)panel.replaceChildren(stage.content);
  panel.hidden=false;
  positionBoardAnnouncement();
  sequence.timer=stage.hold?null:setTimeout(next,stage.duration??turnPresentationMs[stage.kind]);
  sequence.stopStage=stage.start?.();
 }
 sequence.next=next;next();
}
function turnStage(activeSide,viewer){
 const own=activeSide===viewer,content=document.createElement('div'),notice=document.createElement('span');
 content.className='boardAnnouncement';notice.className='turnNotification';
 notice.textContent=own?'あなたのターン':'相手のターン';
 content.append(notice);
 return {kind:'turn',own,content};
}
function showOpening({seed,first,viewer,activeSide,checkHand=false},done){
 const rolls=diceForMatch(seed,first),group=document.createElement('div');
 const pair=document.createElement('div'),result=document.createElement('span');
 // Keep the same nodes and their board-relative positions through both stages.
 const dice=[viewer,viewer==='p'?'c':'p'].map(side=>die(side,viewer,rolls[side]));
 group.className='boardAnnouncement openingPresentation';pair.className='turnDicePair';
 pair.append(...dice.map(({anchor})=>anchor));
 result.className='openingOrder';result.hidden=true;
 group.append(pair,result);
 showTurnSequence([
  {kind:'dice',content:group,start:()=>rollDice(pair,dice)},
  {kind:'order',content:group,start(){
   result.textContent=viewer===first?'あなたは先攻です':'あなたは後攻です';result.hidden=false;
  }},
  ...(checkHand?[]:[turnStage(activeSide,viewer)])
 ],done);
}
function showTurn(activeSide,viewer,done){
 const stage=turnStage(activeSide,viewer);
 const openingTurn=turnSequence?.stages.find(stage=>stage.kind==='turn');
 if(openingTurn){Object.assign(openingTurn,stage);return;}
 showTurnSequence([stage],done,true);
}
function updateChoiceButtons(choice){
 for(const [index,button] of choice.buttons.entries())
  button.disabled=!choice.enabled||choice.submitting||choice.drawRequired&&index===1;
}
function makeBattleChoice(choice,viewer,key,kind,enabled,drawRequired,deckCount){
 const own=choice.side===viewer,promotion=kind==='promotion';
 const content=document.createElement('div'),notice=document.createElement('div');
 const title=document.createElement('strong'),detail=document.createElement('small'),buttons=[];
 const stage={kind:promotion?'promotionChoice':'advanceChoice',own,content,hold:true};
 const popup={key,stage,buttons,enabled,drawRequired,submitting:false};
 content.className='boardAnnouncement';
 notice.className='turnNotification advanceRewardNotification battleChoiceNotification '+(promotion?'promotionChoice':'advanceDrawChoice');
 notice.dataset.side=choice.side;notice.setAttribute('role','group');
 notice.setAttribute('aria-label',promotion?'暗殺者への進化選択':'敵陣突破のドロー選択');
 title.textContent=promotion?(own?'暗殺者に進化しますか？':'相手が進化を選択中…'):'敵陣突破！';
 detail.textContent=promotion
  ?(own?'受けたダメージを引き継ぎ、行動権・付属効果・所有者を維持します。':'隠密から暗殺者への進化確認')
  :(own?'カードを1枚引きますか？':'相手がドローを選択中…');
 if(own&&!promotion){
  const count=document.createElement('span');
  count.className='advanceDeckCount';
  count.textContent='山札残り'+deckCount+'枚';
  title.append(count);
 }
 notice.append(title,detail);
 if(drawRequired){
  const guide=document.createElement('small');
  guide.className='tutorialDrawGuide';guide.textContent='今回は「1枚引く」を押してみよう。';notice.append(guide);
 }
 if(own){
  const actions=document.createElement('div');actions.className='advanceDrawButtons';
  const labels=promotion?['進化する','進化しない']:['1枚引く','引かない'];
  for(const [index,label] of labels.entries()){
   const button=document.createElement('button');button.type='button';button.textContent=label;
   button.onclick=()=>{
    if(battleChoice!==popup||button.disabled)return;
    popup.submitting=true;updateChoiceButtons(popup);
    try{battleChoiceContext.submit(kind,index===0);}
    finally{popup.submitting=false;updateChoiceButtons(popup);}
   };
   buttons.push(button);actions.append(button);
  }
  notice.append(actions);
 }
 content.append(notice);updateChoiceButtons(popup);
 return popup;
}
function syncBattleChoice(choice,viewer,submit,{enabled=true,drawRequired=false,deckCount}={}){
 if(choice)closeReader();
 battleChoiceContext={choice,viewer,submit,enabled,drawRequired,deckCount};
 const type=choice?.type??choice?.kind;
 const kind=type==='advanceDrawWait'?'advanceDraw':type;
 const key=['advanceDraw','promotion'].includes(kind)&&document.visibilityState==='visible'
  ?[kind,viewer,choice.side,choice.instanceId,choice.cell,drawRequired,kind==='advanceDraw'&&choice.side===viewer?deckCount:null].join(':'):null;
 if(battleChoice?.key===key){
  battleChoice.enabled=enabled;updateChoiceButtons(battleChoice);return;
 }
 const previous=battleChoice,popup=key?makeBattleChoice(choice,viewer,key,kind,enabled,drawRequired,deckCount):null;
 battleChoice=popup;
 if(previous){
  const remove=stages=>{const index=stages.indexOf(previous.stage);if(index!==-1)stages.splice(index,1);};
  if(turnSequence)remove(turnSequence.stages);
  for(const item of turnQueue)remove(item.stages);
  if(turnSequence?.current===previous.stage)turnSequence.next();
 }
 if(popup&&battleChoice===popup)showTurnSequence([popup.stage],undefined,true);
}
function presentAdvanceRewards(events,viewer,ended=false,done){
 if(ended||document.visibilityState!=='visible')return;
 const stages=events.filter(e=>e.type==='advance:rewarded').map(e=>{
  const content=document.createElement('div'),notice=document.createElement('span'),title=document.createElement('strong'),detail=document.createElement('small');
  content.className='boardAnnouncement';
  notice.className='turnNotification advanceRewardNotification';
  notice.dataset.reward=e.kind;notice.dataset.side=e.side;
  title.textContent=e.kind==='draw'?'敵陣突破！':'士気高揚！';
  detail.textContent=e.kind==='draw'?'1枚ドロー':e.capped?'最大マナ上限':'最大マナ＋1';
  notice.append(title,detail);content.append(notice);
  return {kind:'reward',own:e.side===viewer,content,duration:turnPresentationMs.turn};
 });
 if(stages.length)showTurnSequence(stages,done,true);
}
// Eat a click that started while the popup was visible, even when its pointer
// comes up after the timer expires. Keep match exit available.
let blockedPointer=false;
function battleInput(event){
 const target=event.target;
 return target instanceof Element&&target.closest('#app,#tutorialCoach,#surrenderDialog')
  &&!target.closest('.gameTopBar button[onclick="returnToTitle()"],#settingsButton');
}
document.addEventListener('pointerdown',event=>{
 blockedPointer=turnPresentationBusy()&&!!battleInput(event);
 if(blockedPointer){event.preventDefault();event.stopImmediatePropagation();}
},true);
document.addEventListener('click',event=>{
 const block=turnPresentationBusy()||(blockedPointer&&event.detail>0);
 blockedPointer=false;
 if(block&&battleInput(event)){event.preventDefault();event.stopImmediatePropagation();}
},true);

const opponentCardDuration=1000,opponentCards=[];
let opponentCardTimer=null;
function clearOpponentCards(){
 clearTimeout(opponentCardTimer);opponentCardTimer=null;opponentCards.length=0;
 const panel=$('opponentCard');if(panel){panel.hidden=true;panel.replaceChildren();}
}
function enqueueOpponentCard(cardId,definition){
 opponentCards.push({cardId,definition});
 if(opponentCardTimer===null&&!turnPresentationBusy())showOpponentCard();
}
function showOpponentCard(){
 opponentCardTimer=null;
 if(turnPresentationBusy()){
  const panel=$('opponentCard');panel.hidden=true;panel.replaceChildren();
  return;
 }
 const panel=$('opponentCard'),next=opponentCards.shift();
 if(!next||document.visibilityState!=='visible'){clearOpponentCards();return;}
 const {cardId,definition:d}=next;
 const card=document.createElement('div');
 card.className='card'+(d.type==='spell'?' spell':d.type==='enchant'?' enchant':'');
 card.dataset.card=cardId;
 card.innerHTML=cardHTML(cardId,d);
 if(d.type==='creature'){
  card.querySelector('.cost').prepend('クリーチャー / ');
  renderCreatureDetailImage(card,cardId,'opponentCardArt');
 }
 panel.replaceChildren(card);panel.hidden=false;positionOpponentCard();
 if(!matchMedia('(prefers-reduced-motion: reduce)').matches)card.animate([
  {opacity:0,transform:'translateY(3px)'},{opacity:1,transform:'none',offset:.1},
  {opacity:1,transform:'none',offset:.9},{opacity:0,transform:'none'}
 ],{duration:opponentCardDuration,fill:'both'});
 opponentCardTimer=setTimeout(showOpponentCard,opponentCardDuration);
}
function positionOpponentCard(){
 const panel=$('opponentCard');if(!panel||panel.hidden)return;
 const info=$('infoPanel').getBoundingClientRect(),viewport=window.visualViewport;
 const x=viewport?.offsetLeft||0,y=viewport?.offsetTop||0;
 const right=Math.min(info.right-4,x+(viewport?.width||innerWidth)-6);
 let bottom=Math.min(info.bottom-4,y+(viewport?.height||innerHeight)-6);
 const width=Math.max(1,Math.min(info.width-8,landscapeQuery.matches?260:Infinity));
 panel.style.width=width+'px';
 const height=panel.offsetHeight;
 const detail=$('infoContent'),clip=detail.getBoundingClientRect();
 const controls=[...document.querySelectorAll('#infoContent .detailPrompt,#infoContent .useCardButton,#actions:not(:empty)')]
  .map(el=>{
   const r=el.getBoundingClientRect();
   return detail.contains(el)?{left:r.left,right:r.right,top:Math.max(r.top,clip.top),bottom:Math.min(r.bottom,clip.bottom)}:r;
  }).filter(r=>r.right>r.left&&r.bottom>r.top);
 const obstacles=[...document.querySelectorAll('.royalPedestal,.royalDetails,.crownModel,.graveButton,#turnIndicator,#hand,#endTurn')]
  .map(el=>el.getBoundingClientRect()).filter(r=>r.width&&r.height);
 // Keep the right edge. Move above controls that reach the anchor, or lift
 // a little to clear nearby king/status elements before shrinking to fit.
 for(const r of controls)if(r.left<right&&r.right>right-width&&r.bottom+3>=bottom&&r.top<bottom)bottom=r.top-3;
 const liftFloor=bottom-32;
 for(const r of obstacles){
  if(r.left<right&&r.right+3>right-width&&r.bottom+3>bottom-height&&r.top<bottom&&r.top-3>=liftFloor)bottom=r.top-3;
 }
 let scale=Math.min(1,(right-x-6)/width,(bottom-y-6)/height);
 for(const r of [...obstacles,...controls]){
  if(r.left>=right||r.top>=bottom)continue;
  scale=Math.min(scale,Math.max((right-r.right-3)/width,(bottom-r.bottom-3)/height));
 }
 panel.style.visibility=scale>0?'visible':'hidden';
 panel.style.left=(right-width)+'px';
 panel.style.top=(bottom-height)+'px';
 panel.style.transform=scale<1?'scale('+Math.max(0,scale)+')':'';
}
function positionBattleOverlays(){positionBattleLog();positionOpponentCard();positionBoardAnnouncement();positionAttackDamage();globalThis.CardResourceUI?.position();SummonPresentation.position();}
window.addEventListener('resize',positionBattleOverlays);
window.visualViewport?.addEventListener('resize',positionBattleOverlays);
window.visualViewport?.addEventListener('scroll',positionBattleOverlays);
window.addEventListener('scroll',positionBattleOverlays,{passive:true});
document.addEventListener('visibilitychange',()=>{
 if(document.visibilityState!=='visible'){clearAttackDamage();clearOpponentCards();finishBattleOutcome();finishTurnPresentation();battleChoice=null;}
 else if(battleChoiceContext){const {choice,viewer,submit}=battleChoiceContext;syncBattleChoice(choice,viewer,submit,battleChoiceContext);}
});
window.addEventListener('pagehide',event=>{clearAttackDamage();clearOpponentCards();finishBattleOutcome();if(event.persisted)finishTurnPresentation();else cancelTurnPresentation();});
document.addEventListener('p2b1:exit',()=>{clearAttackDamage();clearOpponentCards();clearBattleOutcome();});
function fitLatestAction(latest,left,bottom){
 latest.style.removeProperty('max-width');
 const wrap=$('board')?.closest('.boardWrap'),max=latest.offsetWidth;
 const size=parseFloat(wrap?.style.getPropertyValue('--logical-board'));
 if(!max||!size)return;
 const rect=wrap.getBoundingClientRect();
 const origin=(axis,length)=>length/2+parseFloat(wrap.style.getPropertyValue('--plane-offset-'+axis));
 const x=rect.left+origin('x',wrap.clientWidth),y=rect.top+origin('y',wrap.clientHeight);
 const board=projectionShapes(size,presentationView==='left'?-45:0)[0].map(p=>({x:x+p.x,y:y+p.y}));
 // Keep the two-line envelope in the gap beside the drawn board, even for a short headline.
 const top=bottom-36;
 let upper=max;
 for(const el of document.querySelectorAll('.royalPedestal,.royalDetails,.royalGrave .graveButton')){
  const r=el.getBoundingClientRect();
  if(r.width&&r.left>left&&r.bottom>top&&r.top<bottom)upper=Math.min(upper,r.left-left-2);
 }
 const overlaps=width=>intersectsRect(board,{x1:left-2,x2:left+width+2,y1:top,y2:bottom+2});
 if(overlaps(upper)){
  let low=0;
  for(let i=0;i<9;i++){const mid=(low+upper)/2;if(overlaps(mid))upper=mid;else low=mid;}
  upper=low;
 }
 latest.style.maxWidth=Math.max(16,Math.floor(upper))+'px';
}
function positionBattleLog(){
 const log=document.querySelector('.layoutLog'),panel=log?.querySelector('.logPanel');if(!panel)return;
 const latest=$('latestAction');
 if(!landscapeQuery.matches){
  for(const key of ['left','top','max-width'])latest.style.removeProperty(key);
 }
 if(!landscapeQuery.matches||!log.open)for(const key of ['width','left','top','max-height','--log-space'])panel.style.removeProperty(key);
 if(!landscapeQuery.matches)return;
 const r=log.querySelector('summary').getBoundingClientRect();
 const explaining=document.body.classList.contains('tutorial-mode')&&tutorialExplanation?.glow?.includes('#log');
 const width=Math.min(360,innerWidth-16,explaining?tutorialLogWidthCap??Infinity:Infinity);
 const left=Math.max(8,Math.min((explaining?tutorialLogLeft:null)??r.left,innerWidth-width-8));
 if(!log.open){
  latest.style.left=left+'px';
  fitLatestAction(latest,left,r.top-6);
  latest.style.top=Math.max(8,r.top-6-latest.offsetHeight)+'px';
  return;
 }
 panel.style.width=width+'px';panel.style.left=left+'px';
 let space=Math.max(64,Math.min(190,r.top-16));if(tutorialLogHeightCap!==null&&explaining)space=Math.min(space,tutorialLogHeightCap);
 panel.style.maxHeight=space+'px';panel.style.setProperty('--log-space',space+'px');panel.style.top=Math.max(8,Math.min(r.top-6,explaining&&tutorialLogBottomLimit!==null?tutorialLogBottomLimit:Infinity)-panel.offsetHeight)+'px';
}
function tutorialSelectors(selectors){return selectors.map(selector=>{
 if(selector==='.kingZone.enemy .kingStat:not(.manaStat)')return '.royalHP.enemy';
 if(selector==='.kingZone.player .kingStat:not(.manaStat)')return '.royalHP.player';
 if(selector==='.kingZone.player .manaStat'&&landscapeQuery.matches)return '.manaDock .manaStat';
 if(selector==='.kingZone.enemy .manaStat'&&landscapeQuery.matches)return '.enemyInfoDock .manaStat';
 if(selector==='.kingZone.enemy .graveButton'&&landscapeQuery.matches)return '.royalGrave.enemy .graveButton';
 if(selector==='.kingZone.player .graveButton'&&landscapeQuery.matches)return '.royalGrave.player .graveButton';
 if(selector==='.status .statusButton'&&landscapeQuery.matches)return '.battleInfoDock .statusButton';
 return selector;
});}
let tutorialExplanation=null,tutorialPresentationFrame=0,previousLogExplanation=false,tutorialLogScrollPending=false,tutorialLogHeightCap=null,tutorialLogBottomLimit=null,tutorialLogWidthCap=null,tutorialLogLeft=null;
function refreshTutorialGeometry(){
 const board=$('board'),wrap=board?.closest('.boardWrap');if(!wrap)return;
 let svg=wrap.querySelector('.tutorialGrid');if(!svg){svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.classList.add('tutorialGrid');svg.setAttribute('aria-hidden','true');wrap.append(svg);}
 svg.setAttribute('viewBox','0 0 '+wrap.clientWidth+' '+wrap.clientHeight);svg.replaceChildren();
 for(const cell of board.querySelectorAll('.cell.tutorialGlow')){const e=document.createElementNS('http://www.w3.org/2000/svg','polygon');e.dataset.tutorialCell=cell.dataset.cell;e.setAttribute('points',['nw','ne','se','sw'].map(name=>{const p=screenPoint(cell.querySelector('[data-plane-point='+name+']'),wrap);return p.x+','+p.y;}).join(' '));svg.append(e);}
}
function presentTutorial(explanation){
 tutorialExplanation=explanation;
 const log=explanation?.glow?.includes('#log')||false,details=$('log')?.closest('details');
 if(log!==previousLogExplanation&&details){details.open=log;if(log)tutorialLogScrollPending=true;}previousLogExplanation=log;
 queueTutorialPresentation();
}
function queueTutorialPresentation(){if(tutorialPresentationFrame)return;tutorialPresentationFrame=requestAnimationFrame(()=>{tutorialPresentationFrame=0;tutorialLogHeightCap=null;tutorialLogBottomLimit=null;tutorialLogWidthCap=null;tutorialLogLeft=null;positionBattleLog();positionTutorialExplanation();refreshTutorialGeometry();});}
// The coach uses the ordinary detail-panel placement. Only the step4 log
// moves / changes its internal viewport when it crosses the coach or royal HUD.
function positionTutorialLog(coach){
 const column=document.querySelector('.boardColumn'),panel=document.querySelector('.logPanel'),entry=document.querySelector('.layoutLog summary');if(!column||!panel||!entry)return;
 const area=column.getBoundingClientRect(),anchor=entry.getBoundingClientRect(),vv=window.visualViewport,gap=8;
 const left=Math.max(area.left+6,vv?.offsetLeft||0),right=Math.min(area.right-6,(vv?.offsetLeft||0)+(vv?.width||innerWidth)),top=Math.max(area.top+4,vv?.offsetTop||0),bottom=Math.min(anchor.top-6,(vv?.offsetTop||0)+(vv?.height||innerHeight)-8);
 const rect=e=>e.getBoundingClientRect(),intersects=(a,b)=>a.left<b.right+gap&&a.right>b.left-gap&&a.top<b.bottom+gap&&a.bottom>b.top-gap;
 const obstacles=[coach,...document.querySelectorAll('#infoPanel,.royalPedestal,.royalDetails,.royalGrave,.enemyInfoDock,.battleInfoDock')].filter(e=>e.getClientRects().length).map(rect),maxWidth=Math.min(360,right-left);
 let best=null;
 for(const width of [...new Set([maxWidth,Math.min(300,maxWidth),Math.min(260,maxWidth),Math.min(220,maxWidth)])])for(const cap of [190,140,100,72]){
  tutorialLogWidthCap=width;tutorialLogHeightCap=cap;positionBattleLog();const height=panel.offsetHeight;
  const xs=[Math.max(left,Math.min(anchor.left,right-width)),left,right-width,...obstacles.flatMap(r=>[r.left-width-gap,r.right+gap])];
  const ys=[bottom-height,top,...obstacles.flatMap(r=>[r.top-height-gap,r.bottom+gap])];
  for(const x of xs)for(const y of ys){const box={left:x,top:y,right:x+width,bottom:y+height};if(x<left||box.right>right||y<top||box.bottom>bottom||obstacles.some(r=>intersects(box,r)))continue;
   const score=(maxWidth-width)*.5+(190-cap)*2+Math.abs(x-anchor.left)+Math.abs(box.bottom-bottom);
   if(!best||score<best.score)best={left:x,bottom:box.bottom,width,cap,score};
  }
 }
 // Extremely low viewports retain a scrollable log in the board region.
 best??={left,bottom:Math.max(top+72,bottom),width:maxWidth,cap:72};
 tutorialLogLeft=best.left;tutorialLogBottomLimit=best.bottom;tutorialLogWidthCap=best.width;tutorialLogHeightCap=best.cap;positionBattleLog();
}
function positionTutorialExplanation(){
 const coach=$('tutorialCoach');if(!coach)return;if(!document.body.classList.contains('tutorial-mode')){restoreLayoutNode(coach);coach.classList.remove('tutorialAtLog');return;}
 const step=tutorialExplanation;if(!step)return;
 const panel=$('infoPanel'),content=$('infoContent');let selectors=tutorialSelectors(step.glow||[]);
 if(step.action?.kind==='use')selectors=[...selectors,'#infoContent .useCardButton'];
 const targets=selectors.flatMap(s=>[...document.querySelectorAll(s)]),infoTarget=targets.find(e=>panel?.contains(e)),logTarget=targets.some(e=>e.id==='log');
 // Keep the highlighted detail or drawn card inside its own scroller.
 if(infoTarget&&content?.contains(infoTarget)){const a=infoTarget.getBoundingClientRect(),b=content.getBoundingClientRect();if(a.top<b.top||a.bottom>b.bottom)content.scrollTop+=a.top-b.top-4;}
 const hand=$('hand'),handTarget=targets.find(e=>hand?.contains(e));
 if(handTarget&&handTarget!==hand){
  const card=handTarget.getBoundingClientRect(),strip=hand.getBoundingClientRect();
  if(card.right>strip.right)hand.scrollLeft+=Math.ceil(card.right-strip.right);
  else if(card.left<strip.left)hand.scrollLeft-=Math.ceil(strip.left-card.left);
 }
 coach.classList.toggle('tutorialBesideInfo',!!infoTarget);
 const flowLog=logTarget&&!landscapeQuery.matches;
 if(flowLog){
  const details=$('log').closest('details');if(!coach.classList.contains('tutorialAtLog'))tutorialLogScrollPending=true;
  moveLayoutNode(coach,details.parentElement);details.before(coach);coach.classList.add('tutorialAtLog');
  for(const k of ['left','top','width','max-height','bottom','right','overflow-y','transform'])coach.style.removeProperty(k);
  if(tutorialLogScrollPending){tutorialLogScrollPending=false;coach.scrollIntoView({block:'start',behavior:'instant'});}return;
 }
 restoreLayoutNode(coach);coach.classList.remove('tutorialAtLog');
 if(landscapeQuery.matches){const host=infoTarget?document.querySelector('.boardColumn'):panel,r=host.getBoundingClientRect();coach.style.left=Math.max(4,r.left+6)+'px';coach.style.width=Math.max(195,Math.min(infoTarget?350:r.width-12,r.width-12))+'px';coach.style.maxHeight=Math.max(100,r.height-12)+'px';coach.style.bottom='auto';coach.style.right='auto';coach.style.top=Math.max(4,r.bottom-coach.offsetHeight-6)+'px';if(logTarget)positionTutorialLog(coach);}

 else{for(const k of ['left','top','width','max-height','bottom','right','overflow-y','transform'])coach.style.removeProperty(k);}
}
window.addEventListener('resize',queueTutorialPresentation);window.visualViewport?.addEventListener('resize',queueTutorialPresentation);window.addEventListener('scroll',queueTutorialPresentation,{passive:true});
function pieceNameParts(name){
 const glyphs=Array.from(String(name));
 return [glyphs[0]||"",glyphs.slice(1).join("")];
}
function pieceLabel(name){
 const [lead,rest]=pieceNameParts(name);
 const escapeHTML=t=>t.replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
 // A conservative cap ensures even long labels fit without affecting cell geometry.
 const restSize=Math.max(5,Math.min(12,Math.floor(38/Math.max(1,Array.from(rest).length))));
 return `<div class="pname"><span class="pnameLead">${escapeHTML(lead)}</span><span class="pnameRest" style="--rest-size:${restSize}px">${escapeHTML(rest)}</span></div>`;
}
function royalPlatform(cells,{row,outward},wrap){
 const left=cells[row+1],right=cells[row+3],far=outward<0;
 const corner=(cell,position)=>screenPoint(cell.querySelector('[data-plane-point='+position+']'),wrap);
 const a=corner(left,far?'nw':'sw'),b=corner(right,far?'ne':'se');
 const length=Math.hypot(b.x-a.x,b.y-a.y);
 if(!length)return null;
 const shape=[
  corner(left,'royal-left-inner'),corner(right,'royal-right-inner'),
  corner(right,'royal-right-outer'),corner(left,'royal-left-outer')
 ];
 const nx=outward*(a.y-b.y)/length,ny=outward*(b.x-a.x)/length;
 return {shape,center:{x:(a.x+b.x)/2,y:(a.y+b.y)/2},nx,ny};
}
function royalDetails(wrap,kind,pedestal){
 let details=wrap.querySelector('.royalDetails.'+kind);
 if(!details){
  details=document.createElement('div');details.className='royalDetails '+kind;
  const hp=document.createElement('span');hp.className='royalHP '+kind;
  details.append(pedestal.querySelector('.kingLabel'),hp);wrap.append(details);
 }
 const label=details.querySelector('.kingLabel');
 if(!label.dataset.fullLabel){label.dataset.fullLabel=label.textContent;label.textContent='王';pedestal.setAttribute('aria-label',label.dataset.fullLabel);}
 const stat=document.querySelector('.kingZone.'+kind+' .kingStat:not(.manaStat)');
 if(stat){stat.firstChild.textContent='❤️';details.querySelector('.royalHP').append(stat);}
 return details;
}
function landscapeRoyalArt(wrap){
 const {at}=boardProjection(wrap),style=getComputedStyle(wrap);
 const fraction=name=>parseFloat(style.getPropertyValue('--projected-art-'+name))/100;
 const width=fraction('width'),height=fraction('height'),top=fraction('top');
 const scale=Number(style.getPropertyValue('--projected-art-scale'));
 return ({edgeY,outward})=>{
  const y=(edgeY+outward*(royalGap+royalDepth/2))/5,foot=at(.5,y);
  const pitch=projectedPieceWidth(at(.4,y),at(.6,y));
  const artWidth=pitch*width*scale,artHeight=pitch*height*scale;
  const bottom=foot.y+pitch*(top+height/2-.5);
  // The existing king PNGs have a small transparent margin below the base.
  // Align the visible base to the projected creature artwork's bottom.
  const margin=.03*Math.min(artHeight,artWidth*341/512);
  return {x:foot.x,y:bottom-artHeight/2+margin,width:artWidth,height:artHeight};
 };
}
// One right-bottom rectangle owns both the near HP and deck in landscape B.
// It follows the visible board column and hand, never a graveyard fallback.
function landscapeRoyalResourceGroup(){
 if(!landscapeQuery.matches||presentationView!=='left')return null;
 const column=document.querySelector('.boardColumn')?.getBoundingClientRect();
 const hand=$('hand')?.getBoundingClientRect();
 if(!column?.width||!hand?.height)return null;
 const hp=document.querySelector('.royalDetails.player');
 const hpWidth=hp?.offsetWidth||63,hpHeight=hp?.offsetHeight||23;
 const deckWidth=65,deckHeight=24,gap=2,width=hpWidth+gap+deckWidth,height=Math.max(hpHeight,deckHeight);
 const info=$('infoPanel')?.getBoundingClientRect();
 const right=(info?.width?info.left:column.right)-2,bottom=Math.min(column.bottom,hand.top-4);
 const left=right-width,top=bottom-height;
 return {left,top,right,bottom,width,height,
  hp:{left,top:top+(height-hpHeight)/2,width:hpWidth,height:hpHeight},
  deck:{left:left+hpWidth+gap,top:top+(height-deckHeight)/2,width:deckWidth,height:deckHeight}};
}
function positionRoyalPedestals(){
 const board=$('board'),wrap=board?.closest('.boardWrap'),cells=board?.querySelectorAll('.cell');
 if(!wrap||cells.length!==25||!wrap.clientWidth||!wrap.clientHeight)return;
 const wr=wrap.getBoundingClientRect(),landscape=landscapeQuery.matches;
 const royals=royalEdges.map(edge=>({
  edge,pedestal:$(edge.kind+'Pedestal'),platform:royalPlatform(cells,edge,wrap)
 }));
 // Keep graveyards in the existing reservations unless a wider band reaches one.
 if(landscape)for(const {edge:{kind},platform} of royals){
  const grave=wrap.querySelector('.royalGrave.'+kind),point=screenPoint(wrap.querySelector('.royalFoot.'+kind),wrap);
  let x=point.x+(kind==='enemy'?-118:84);const y=point.y-16;
  if(platform&&intersectsRect(platform.shape,{x1:x-4,y1:y-4,x2:x+38,y2:y+36})){
   const {x1,x2}=shapeBounds([platform.shape]);
   const alternatives=kind==='enemy'?[x1-40,x2+6]:[x2+6,x1-40];
   x=alternatives.find(x=>x>=0&&x+34<=wrap.clientWidth)??x;
  }
  grave.style.left=x+'px';grave.style.top=y+'px';
 }
 const column=wrap.closest('.boardColumn');
 column.style.removeProperty('--royal-mana-offset');
 if(!landscape&&royals[1].platform){
  const mana=column.querySelector('.kingZone.player .manaStat');
  if(mana){
   const {left,top,right,bottom}=mana.getBoundingClientRect();
   const {shape}=royals[1].platform;
   if(intersectsRect(shape,{x1:left-wr.left-2,y1:top-wr.top-2,x2:right-wr.left+2,y2:bottom-wr.top+2})){
    const {y2}=shapeBounds([shape]);
    column.style.setProperty('--royal-mana-offset',Math.ceil(wr.top+y2-top+3)+'px');
   }
  }
 }
 const span=({shape:[a,b,c,d]})=>(Math.hypot(b.x-a.x,b.y-a.y)+Math.hypot(c.x-d.x,c.y-d.y))/2;
 const [enemy,player]=royals.map(royal=>royal.platform);
 if(!enemy||!player)return;
 // Dampen the apparent span ratio so the far king stays easy to identify.
 const farScale=Math.max(.92,Math.min(.98,1-.4*(1-span(enemy)/span(player))));
 const obstacles=[...document.querySelectorAll('.graveButton,.manaStat,#turnIndicator,.statusButton,#hand,.layoutLog,#infoPanel,.battleStrip,.gameTopBar button,.appHeader button')]
  .map(el=>el.getBoundingClientRect()).filter(r=>r.width&&r.height);
 const projectedArt=landscape?landscapeRoyalArt(wrap):null;
 for(const {edge,pedestal,platform} of royals){
  const {kind}=edge;
  if(!platform)continue;
  const {shape,center,nx,ny}=platform,{x1,y1,x2,y2}=shapeBounds([shape]);
  const width=x2-x1,height=y2-y1;
  Object.assign(pedestal.style,{left:x1+'px',top:y1+'px',width:width+'px',height:height+'px'});
  const svg=pedestal.querySelector('.royalPlatform');
  svg.setAttribute('viewBox','0 0 '+width+' '+height);
  svg.firstElementChild.setAttribute('points',shape.map(({x,y})=>(x-x1)+','+(y-y1)).join(' '));
  const far=kind==='enemy',diagonal=presentationView==='left';
  const scale=far?farScale:1,artWidth=36*scale,artHeight=24*scale;
  // Align the visible body of the PNG, whose alpha mass lies below its center.
  // Keep the near icon closer to the inner half of the deeper platform.
  const depth=far?.5:diagonal?.275:.4;
  const [a,b,c,d]=shape;
  // Retain the old anchor when ranking name/HP positions.
  const labelAnchor={
   x:((a.x+b.x)*(1-depth)+(c.x+d.x)*depth)/2+(!far&&diagonal?7:0),
   y:((a.y+b.y)*(1-depth)+(c.y+d.y)*depth)/2-artHeight*.09-(far?(diagonal?7:3):diagonal?1:0),
   width:artWidth,height:artHeight
  };
  const art=projectedArt?projectedArt(edge):labelAnchor;
  pedestal.style.setProperty('--royal-art-x',art.x-x1+'px');
  pedestal.style.setProperty('--royal-art-y',art.y-y1+'px');
  pedestal.style.setProperty('--royal-art-width',art.width+'px');
  pedestal.style.setProperty('--royal-art-height',art.height+'px');

  const details=royalDetails(wrap,kind,pedestal),actualWidth=details.offsetWidth,h=details.offsetHeight;
  const label=details.querySelector('.kingLabel');
  // Preserve the old placement anchors while only the painted HP label shrinks.
  const w=actualWidth+label.offsetWidth*(label.dataset.fullLabel.length-1);
  details.dataset.layoutWidth=w;
  const normalExtent=Math.abs(nx)*w/2+Math.abs(ny)*h/2;
  const clampX=x=>Math.min(innerWidth-wr.left-w/2-2,Math.max(w/2+2-wr.left,x));
  const clampY=y=>Math.min(innerHeight-wr.top-h/2-2,Math.max(h/2+2-wr.top,y));
  // Prefer the nearest readable position outside the board and away from the
  // centered art. A short slide along the edge can clear an existing dock.
  const positions=[];
  for(const outward of [4,12,22,31,42,54,72,90]){
   const distance=normalExtent+outward;
   for(const along of [0,-.45,.45,-.8,.8,-1.2,1.2,-1.6,1.6]){
    positions.push({x:clampX(center.x+nx*distance-ny*w*along),y:clampY(center.y+ny*distance+nx*w*along)});
   }
   for(const x of [x1-w/2-3,x2+w/2+3]){
    positions.push({x:clampX(x),y:clampY(center.y+ny*distance)});
   }
  }
  positions.sort((a,b)=>Math.hypot(a.x-labelAnchor.x,a.y-labelAnchor.y)-Math.hypot(b.x-labelAnchor.x,b.y-labelAnchor.y));
  const readable=({x,y})=>(x-center.x)*nx+(y-center.y)*ny>=normalExtent+2&&
   (Math.abs(x-labelAnchor.x)>=w/2+20||Math.abs(y-labelAnchor.y)>=h/2+14);
  const clearDock=({x,y})=>{
   const left=wr.left+x-w/2,right=left+w,top=wr.top+y-h/2,bottom=top+h;
   return !obstacles.some(r=>r.left<right&&r.right>left&&r.top<bottom&&r.bottom>top);
  };
  // The latest action row already adjusts to the final HUD rectangles.
  const clear=positions.filter(p=>readable(p)&&clearDock(p));
  const offPlatform=({x,y})=>!intersectsRect(shape,{x1:x-w/2-2,y1:y-h/2-2,x2:x+w/2+2,y2:y+h/2+2});
  const offArt=({x,y})=>Math.abs(x-art.x)>=(w+art.width)/2+2||Math.abs(y-art.y)>=(h+art.height)/2+2;
  let position=clear.find(offPlatform)||clear[0]||positions.find(readable)||positions[0];
  if(landscape&&!offArt(position))position=clear.find(p=>offPlatform(p)&&offArt(p))||clear.find(offArt)||position;
  if(landscape&&diagonal&&kind==='player'){
   const group=landscapeRoyalResourceGroup();
   if(group)position={x:group.hp.left+group.hp.width/2-wr.left,y:group.hp.top+group.hp.height/2-wr.top};
  }
  details.style.left=position.x+'px';details.style.top=position.y+'px';
 }
}

const CREATURE_ASSET_IDS={
 "歩兵":"infantry","銀級兵":"silver","金級兵":"gold","チャリオット":"chariot","アーチャー":"archer",
 "盗賊":"thief","サラマンダー":"salamander","踊り子":"dancer","戦狼":"war_wolf","ディアブロ":"diablo",
 "オルトロス":"orthros","隠密":"stealth","ソーサラー":"sorcerer","守備兵":"guard","バリケード":"barricade","暗殺者":"assassin"
};
const assetURL=name=>new URL((document.body.dataset.assetsBase||"assets/")+name,document.baseURI).href;
const CREATURE_ASSET_BASE=assetURL("creature/");
const creatureAssetCache=new Map();
function creatureAssetId(type){return CREATURE_ASSET_IDS[type]||null}
function creatureAssetPath(type){const id=creatureAssetId(type);return id?CREATURE_ASSET_BASE+id+".png":null}
function requestCreatureAsset(type){
  const path=creatureAssetPath(type);
  if(!path)return null;
  let entry=creatureAssetCache.get(path);
  if(entry)return entry;
  const image=new Image();
  let settled;const ready=new Promise(resolve=>settled=resolve);
  entry={status:"loading",path,image,ready};
  creatureAssetCache.set(path,entry);
  image.onload=()=>{entry.status="loaded";settled();redraw()};
  image.onerror=()=>{entry.status="missing";settled();redraw()};
  image.src=path;
  return entry;
}
// A token per detail container prevents a late image from replacing a newer selection.
const detailImageTokens=new WeakMap();
function renderCreatureDetailImage(container,type,className='infoCreatureBackdrop'){
 const token={};detailImageTokens.set(container,token);
 container.querySelectorAll('[data-creature-detail-image]').forEach(img=>img.remove());
 const entry=type?requestCreatureAsset(type):null;if(!entry)return;
 const show=()=>{if(entry.status!=='loaded'||!container.isConnected||detailImageTokens.get(container)!==token)return;
  const img=document.createElement('img');img.className=className;img.alt='';img.dataset.creatureDetailImage=type;img.onerror=()=>img.remove();img.src=entry.image.src;container.prepend(img);
 };
 if(entry.status==='loading')entry.ready.then(show);else show();
}
function bindCreatureAsset(img,pieceEl,type){
  const entry=requestCreatureAsset(type);
  if(!entry||entry.status==="missing"){img.remove();return}
  if(entry.status==="loaded"){
    img.src=entry.image.src;
    pieceEl.classList.add("hasCreatureAsset");
    return;
  }
  img.remove();
}
// These records describe public state; legal options still come exclusively from Core.
function creatureDisplay({piece,definition,power,pattern,rights,limit,used=piece.attacksUsed??(piece.a?limit:0)}){
 const patterns={move:pattern(piece,'move'),attack:pattern(piece,'attack')};
 const remaining=Math.max(0,limit-used);
 const reason=rights.reason==='mana'?'マナ不足':rights.reason==='absolute-domain'?'絶対領域':(piece.actionRestrictions||[]).some(e=>e.kind==='move-attack-prohibited')?'行動制約（移動・攻撃禁止）':'現在の行動制約';
 const action=kind=>{
  const range=patterns[kind];
  if(!range.length)return {kind,state:'none',label:kind==='attack'?'通常攻撃なし':'移動範囲なし'};
  if(kind==='attack'&&limit<=0)return {kind,state:'blocked',label:'攻撃権なし'};
  if(kind==='move'?piece.m:remaining===0)return {kind,state:'spent',label:(kind==='move'?'移動':'攻撃')+' 済'};
  if(!rights[kind])return {kind,state:'blocked',label:(kind==='move'?'移動':'攻撃')+' 不可：'+reason};
  return {kind,state:'ready',label:kind==='move'?'移動 可':limit>1?'攻撃 残り'+remaining+'回':'攻撃 可'};
 };
 return {hp:piece.hp,maxHp:definition.hp,atk:power,patterns,move:action('move'),attack:{...action('attack'),remaining,limit}};
}
const ACTION_SVG={
 move:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h8v8l5 3 2 1v5H3v-6l3-3Z"/><path class="iconCut" d="M4 16h6m-1-9h4m-4 3h4"/></svg>',
 attack:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m20 2 2 2-12 13-3-3Z"/><path class="iconCut" d="m4 12 8 8M3 21l5-5"/></svg>'
};
function actionBadge(action){return `<span class="actionBadge ${action.kind} ${action.state}" data-action-state="${action.state}" aria-label="${escape(action.label)}" title="${escape(action.label)}">${ACTION_SVG[action.kind]}<i class="spentSlash"></i>${action.kind==='attack'&&action.limit>1&&action.state!=='none'?`<b class="actionCount">${action.remaining}</b>`:''}</span>`;}
function healthHTML(hp){return `<span class="hpNumber">${escape(hp)}</span><span class="hpTrack"><span class="hpFill"></span></span>`;}
function updateRoyalHealth(){
 for(const kind of ['player','enemy']){const hud=document.querySelector('.royalHP.'+kind),stat=hud?.querySelector('.kingStat'),value=stat?.querySelector('b');if(!value)continue;
  // The gauge uses 20 as its full mark. The number shows the actual HP.
  for(const node of [...stat.childNodes])if(node!==value)node.remove();
  const hp=Number(value.textContent);stat.classList.add('hpNumber');
  let track=hud.querySelector('.hpTrack');if(!track){track=document.createElement('span');track.className='hpTrack';track.innerHTML='<span class="hpFill"></span>';hud.append(track);}
  track.firstChild.style.width=Math.max(0,Math.min(100,hp/20*100))+'%';hud.dataset.hp=hp;hud.dataset.maxHp=20;stat.style.minWidth=Math.max(2,String(hp).length)+'ch';hud.setAttribute('aria-label',(kind==='player'?'自分':'相手')+'の王 HP '+hp);
 }
}
const statusPhase=new Map();
function statusIcon(piece,index,now,seen,overlayPiece){
 const weakened=piece.paralyzed,poisoned=piece.poisonTurns>0;
 if(!weakened&&!poisoned)return '';
 const key=piece.sourceInstanceId??index;
 seen.add(key);
 if(!statusPhase.has(key)||statusPhase.get(key).both!==Boolean(weakened&&poisoned))
  statusPhase.set(key,{at:now,both:Boolean(weakened&&poisoned)});
 overlayPiece.style.setProperty('--status-delay',`${statusPhase.get(key).at-now}ms`);
 const label=weakened&&poisoned?'衰弱・毒':weakened?'衰弱':'毒';
 return `<span class="creatureStatus${weakened&&poisoned?' both':''}" aria-label="${label}" title="${label}">${weakened?'<span class="statusWeak">😓</span>':''}${poisoned?'<span class="statusPoison">🦠</span>':''}</span>`;
}
function renderPieces(model){
 current=model;syncLayout();
 const overlay=$("pieceOverlay"), board=$("board");
 if(!overlay||!board||!board.getClientRects().length||!board.clientWidth||!board.clientHeight)return;
 const cells=board.querySelectorAll(".cell");
 // The screen can be made visible before the caller has built its cells.
 if(cells.length!==25)return;
 overlay.innerHTML="";
 prepareCells(cells);
 projectCells(cells,board.closest(".boardWrap"));
 positionRoyalPedestals();updateRoyalHealth();positionAttackDamage();
 const wrapRect=overlay.getBoundingClientRect();
 const cellRects=[...cells].map(c=>c.getBoundingClientRect());
 positionBoardAnnouncement(cellRects);globalThis.CardResourceUI?.position();
 const pitch=Math.min(Math.max(...cellRects.map(r=>r.right))-Math.min(...cellRects.map(r=>r.left)),Math.max(...cellRects.map(r=>r.bottom))-Math.min(...cellRects.map(r=>r.top)))/5;
 const now=performance.now(),seenStatuses=new Set();
 const compactHUD=pitch<64;overlay.dataset.hudSize=compactHUD?'compact':'regular';
 cells.forEach((cell,k)=>{
  const index=Number(cell.dataset.cell??k),p=model.board[index];if(!p)return;
  const r=cell.getBoundingClientRect();
  const projected=document.body.classList.contains('projected-board');
  const foot=projected?screenPoint(cell.querySelector('[data-plane-point="foot"]'),overlay):{x:(r.left+r.right)/2-wrapRect.left,y:(r.top+r.bottom)/2-wrapRect.top};
  const x=foot.x,y=foot.y;
  const v=document.createElement("div");
  v.dataset.cell=String(index);v.className="overlayPiece "+(p.side===model.viewer?"player":"cpu");
  v.dataset.summonIdentity=String(p.sourceInstanceId);
  const enchantVisual=model.enchantVisual(p);
  if(enchantVisual)v.classList.add("hasCreatureEnchant");
  v.style.left=x+"px";v.style.top=y+"px";
  let width=Math.max(44,r.width*.92),height=Math.max(44,r.height*.98);
  if(projected){const a=screenPoint(cell.querySelector('[data-plane-point="left"]'),overlay),b=screenPoint(cell.querySelector('[data-plane-point="right"]'),overlay);width=projectedPieceWidth(a,b);height=width;v.style.zIndex=String(100+Math.round(y));v.dataset.footX=x;v.dataset.footY=y;}
  v.style.setProperty('--piece-w',width+'px');v.style.setProperty('--piece-h',height+'px');
  const display=model.describe(p,index);
  v.classList.add('combatHUD');if(compactHUD)v.classList.add('compactHUD');
  v.dataset.hp=display.hp;v.dataset.maxHp=display.maxHp;v.dataset.atk=display.atk;
  if(enchantVisual)v.style.setProperty("--creature-aura",enchantVisual.colors[0]||"#b985ff");
  v.innerHTML=`<div class="overlayNameLayer" title="${escape(p.type)}">${escape(p.type)}</div>${enchantVisual?'<div class="creatureEnchantVisual"></div>':''}<div class="overlayOrb"></div><img class="overlayCreatureAsset" alt="" aria-hidden="true"><div class="combatStack"><div class="overlayStatsLayer combatFeet"><span class="creatureATK" aria-label="攻撃力 ${display.atk}">${ACTION_SVG.attack}<b>${escape(display.atk)}</b></span><span class="actionBadges">${actionBadge(display.move)}${actionBadge(display.attack)}</span></div><div class="creatureHealth" aria-label="HP ${display.hp} / ${display.maxHp}">${healthHTML(display.hp,display.maxHp)}${statusIcon(p,index,now,seenStatuses,v)}</div></div>`;
  v.querySelector('.hpFill').style.width=(display.maxHp>0?Math.max(0,Math.min(100,display.hp/display.maxHp*100)):0)+'%';
  if(projected&&cell.classList.contains('cellEnchanted')){const badge=document.createElement('span');badge.className='planeCellStatus';badge.textContent=cell.classList.contains('ownMine')?'✹':'🔮';v.append(badge);}
  overlay.appendChild(v);
  const ring=v.querySelector('.creatureEnchantVisual');
  if(ring&&enchantVisual)ring.style.setProperty('--enchant-ring',enchantVisual.colors.length===1?enchantVisual.colors[0]:`conic-gradient(${enchantVisual.colors.join(',')})`);
  const assetImg=v.querySelector(".overlayCreatureAsset");
  if(assetImg)bindCreatureAsset(assetImg,v,p.type);
 });
 for(const key of statusPhase.keys())if(!seenStatuses.has(key))statusPhase.delete(key);
 if(model.afterRender)model.afterRender();
 SummonPresentation.position();
 if(landscapeQuery.matches&&!$('latestAction').closest('details').open)positionBattleLog();
 positionOpponentCard();
 refreshTutorialGeometry();queueTutorialPresentation();
 if(document.body.classList.contains("projected-board"))refreshCellRings(cells,board.closest(".boardWrap"),board.closest(".boardWrap").querySelector(".boardGrid"));
}
const RANGE_ARROWS={'-1,-1':'↖','-1,0':'↑','-1,1':'↗','0,-1':'←','0,1':'→','1,-1':'↙','1,0':'↓','1,1':'↘'};
function rangeDiagram(p,action,pattern){
 const offsets=pattern(p,action), active=new Map(), through=new Set();
 let radius=2;
 for(const [dr,dc] of offsets){
  const steps=Math.max(Math.abs(dr),Math.abs(dc));
  radius=Math.max(radius,steps);
  const straight=dr===0||dc===0||Math.abs(dr)===Math.abs(dc);
  active.set(`${dr},${dc}`,straight?RANGE_ARROWS[`${Math.sign(dr)},${Math.sign(dc)}`]:'●');
  if(steps>1){for(let i=1;i<steps;i++){
   const r=dr*i/steps,c=dc*i/steps;
   if(Number.isInteger(r)&&Number.isInteger(c))through.add(`${r},${c}`);
  }}
 }
 const title=action==='move'?'移動範囲':'攻撃範囲';
 const kind=action==='move'?'movement':'attack';
 let cells='';
 for(let r=-radius;r<=radius;r++)for(let c=-radius;c<=radius;c++){
  const key=`${r},${c}`;
  const origin=r===0&&c===0;
  const arrow=active.get(key);
  const pass=!arrow&&through.has(key);
  cells+=`<span class="rangeCell ${origin?'origin':arrow?'arrow':pass?'pass':''}">${origin?'◯':arrow|| (pass?'・':'')}</span>`;
 }
 return `<div class="rangeSection"><div class="rangeTitle">${title}</div><div class="rangeGrid ${kind}${radius>2?` rangeSize${2*radius+1}`:''}" role="img" aria-label="${title}：前方が上。◯がクリーチャー。">${cells}</div>`+
  (action==='attack'&&offsets.some(([dr,dc])=>Math.max(Math.abs(dr),Math.abs(dc))>1)?'<div class="rangeNote">・は射程途中のマス（攻撃対象外）</div>':'')+'</div>';
}
function rangePair(p,pattern){return `<div class="rangePair">${rangeDiagram(p,'move',pattern)}${rangeDiagram(p,'attack',pattern)}</div>`;}

// Explicit legacy short forms only. Unregistered spells use their own definition.
const SPELL_SHORT={ファイヤーボルト:'対象に2ダメージ',ホープ:'対象のプレイヤーが2枚引く',転移魔法:'敵味方の駒を空きマスへ転移',解呪:'公開エンチャント・一時効果を解除（盤面全体も対象）',裏切り:'敵味方の駒の支配権を反転',圧殺:'自軍10体以上なら相手王のHPを0に',マナ:'自分の最大・未使用マナ+1（上限10）'};
const SPELL_ICON={ファイヤーボルト:'🔥',ホープ:'✨',転移魔法:'🌀',解呪:'✨',裏切り:'↩️',圧殺:'💥',マナ:'💧',突風:'💨',竜巻:'🌀'};
function cardHTML(t,d,{spell=d.type==='spell',enchant=d.type==='enchant',text=''}={}){
 const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const description=d.description??text,icon=enchant?({封魔:'🔒',王の覚醒:'👑',防御結界:'🛡️',バーサーク:'💢',マイン:'💢',決戦:'💢'}[t]||''):spell?(SPELL_ICON[t]||''):'';
 const body=spell?(Object.hasOwn(SPELL_SHORT,t)?SPELL_SHORT[t]:description):enchant?description:`ATK ${d.atk} / HP ${d.hp}${d.abilities?.length?'\n'+description:''}`;
 return `<div class="name">${icon?icon+' ':''}${esc(t)}</div><div class="cost">${enchant?'エンチャント / ':spell?'スペル / ':''}コスト ${d.cost}</div><div class="desc">${esc(body).replace(/\n/g,'<br>')}</div>`;
}
function createVisualSettings({includeCPU=true}={}){
const KING_ASSET_PATHS={
 default:assetURL('kings/default.png'),
 dark:assetURL('kings/dark.png'),
 simple1:assetURL('kings/simple1.png'),
 simple2:assetURL('kings/simple2.png'),
 oldking:assetURL('kings/oldking.png'),
 oldking2:assetURL('kings/oldking2.png'),
 youngking:assetURL('kings/youngking.png')
};
let kingAssetRequestId=0;
function loadImageAsset(src){return new Promise(resolve=>{const img=new Image();img.onload=()=>resolve(true);img.onerror=()=>resolve(false);img.src=src;});}
async function applyKingAsset(kind){
 const requestId=++kingAssetRequestId;
 const requested=KING_ASSET_PATHS[kind]||KING_ASSET_PATHS.default;
 let src=requested;
 let ok=await loadImageAsset(src);
 if(!ok && src!==KING_ASSET_PATHS.default){src=KING_ASSET_PATHS.default;ok=await loadImageAsset(src);}
 if(requestId!==kingAssetRequestId)return;
 if(ok){
   document.documentElement.style.setProperty('--king-image',`url("${src}")`);
   document.body.classList.add('king-external-loaded');
 }else{
   document.documentElement.style.removeProperty('--king-image');
   document.body.classList.remove('king-external-loaded');
 }
}
function readStoredVisualSettings(){try{const v=JSON.parse(localStorage.getItem('phase2VisualSettings')||'{}');return v&&typeof v==='object'&&!Array.isArray(v)?v:{};}catch(e){return {};}}
const VisualSettings={
 state:{view:'current',board:'rich',king:'default',creatureNames:true,...(includeCPU?{cpuDifficulty:'weak'}:{})},
 load(){try{const v=readStoredVisualSettings();if(['current','left'].includes(v.view))this.state.view=v.view;if(['light','antique','rich','simple'].includes(v.board))this.state.board=v.board;if(v.king==='pop')v.king='default';if(v.king==='simple')v.king='simple1';if(['default','dark','simple1','simple2','oldking','oldking2','youngking'].includes(v.king))this.state.king=v.king;if(typeof v.creatureNames==='boolean')this.state.creatureNames=v.creatureNames;if(includeCPU&&['weak','strong','tactical','gachi'].includes(v.cpuDifficulty))this.state.cpuDifficulty=v.cpuDifficulty}catch(e){}this.apply()},
 apply(){presentationView=this.state.view;document.body.classList.remove('board-light','board-antique','board-rich','board-simple','king-default','king-dark','king-simple1','king-simple2','king-oldking','king-oldking2','king-youngking','creature-names-off');document.body.classList.add('board-'+this.state.board,'king-'+this.state.king);if(!this.state.creatureNames)document.body.classList.add('creature-names-off');applyKingAsset(this.state.king);document.querySelectorAll('.settingsChoices[data-setting]').forEach(g=>g.querySelectorAll('button').forEach(b=>b.classList.toggle('active',b.dataset.value===this.state[g.dataset.setting])));document.querySelectorAll('#creatureNameChoices button').forEach(b=>b.classList.toggle('active',(b.dataset.nameVisible==='true')===this.state.creatureNames));try{localStorage.setItem('phase2VisualSettings',JSON.stringify({...readStoredVisualSettings(),...this.state}))}catch(e){}refreshPresentation();},
 set(key,value){if(!Object.hasOwn(this.state,key))return;if(key==='cpuDifficulty'&&!['weak','strong','tactical','gachi'].includes(value))return;if(key==='view'&&!['current','left'].includes(value))return;if(key==='king'&&!Object.hasOwn(KING_ASSET_PATHS,value))return;if(key==='board'&&!['light','antique','rich','simple'].includes(value))return;this.state[key]=value;this.apply()}
};
function openSettings(){document.getElementById('settingsOverlay').classList.add('show');document.getElementById('settingsOverlay').setAttribute('aria-hidden','false')}
function closeSettings(){document.getElementById('settingsOverlay').classList.remove('show');document.getElementById('settingsOverlay').setAttribute('aria-hidden','true')}
document.getElementById('settingsButton').addEventListener('click',openSettings);
document.getElementById('settingsClose').addEventListener('click',closeSettings);
document.getElementById('settingsOverlay').addEventListener('click',e=>{if(e.target.id==='settingsOverlay')closeSettings()});
document.querySelectorAll('.settingsChoices[data-setting]').forEach(g=>g.addEventListener('click',e=>{const b=e.target.closest('button[data-value]');if(b)VisualSettings.set(g.dataset.setting,b.dataset.value)}));
document.getElementById('creatureNameChoices').addEventListener('click',e=>{const b=e.target.closest('button[data-name-visible]');if(b)VisualSettings.set('creatureNames',b.dataset.nameVisible==='true')});
function bindAudioSettings(name,player,describe){
 const buttons=document.querySelectorAll('[data-'+name+'-enabled]'),slider=$(name+'Volume');
 const value=button=>button.getAttribute('data-'+name+'-enabled')==='true';
 buttons.forEach(button=>button.addEventListener('click',event=>player.setEnabled(value(button),event)));
 slider.addEventListener('input',event=>player.setVolume(Number(slider.value),event));
 player.subscribe(({enabled,volume,status})=>{
  buttons.forEach(button=>{const on=value(button)===enabled;button.classList.toggle('active',on);button.setAttribute('aria-pressed',String(on));});
  slider.value=String(volume);$(name+'VolumeValue').value=volume+'％';slider.setAttribute('aria-valuetext',volume+'％');
  if(describe)$(name+'Status').textContent=describe(status);
 });
}
bindAudioSettings('bgm',globalThis.CardTacticsBGM,status=>status==='unavailable'?'音源を読み込めません。設定は保存されています。':status==='blocked'?'再生を開始できませんでした。画面を操作すると再試行します。':'対戦中にループ再生します。音量0％は無音です。');
bindAudioSettings('summon-se',SummonPresentation);
bindPresentation();VisualSettings.load();return VisualSettings;

}
function renderTurn({activeSide,viewer,paused=false,ended=false}){
 if(paused||ended)clearOpponentCards();
 const e=$('turnIndicator');if(!e)return;e.hidden=paused||ended;
 const own=activeSide===viewer;e.textContent=own?'あなたのターン中':'相手ターン中';
 e.classList.toggle('ownTurn',own);e.classList.toggle('enemyTurn',!own);
}
let handScrollUpdate=null;
function bindHandScroll(){
 if(handScrollUpdate)return handScrollUpdate;
 const hand=$('hand');if(!hand)return ()=>{};
 const arrows=direction=>[...document.querySelectorAll(direction<0?'#handScrollLeft,[data-scroll-hand="-1"]':'#handScrollRight,[data-scroll-hand="1"]')];
 const update=()=>{
  const rect=hand.getBoundingClientRect(),overflow=hand.scrollWidth>hand.clientWidth+3;
  for(const direction of [-1,1]){
   const on=rect.width>0&&overflow&&(direction<0?hand.scrollLeft>3:hand.scrollLeft+hand.clientWidth<hand.scrollWidth-3);
   for(const el of arrows(direction)){
    const visible=on&&!(el.classList.contains('scrollHint')&&landscapeQuery.matches);
    el.hidden=!visible;el.disabled=!visible;el.classList.toggle('show',visible);
    if(el.classList.contains('scrollHint')){el.style.left=(direction<0?rect.left+3:rect.right-18)+'px';el.style.top=(rect.top+rect.height/2-10)+'px';}
   }
  }
 };
 for(const direction of [-1,1])for(const el of arrows(direction))if(el.tagName==='BUTTON')el.onclick=()=>{hand.scrollBy({left:direction*Math.max(100,hand.clientWidth*.75),behavior:'instant'});update();};
 hand.addEventListener('scroll',update,{passive:true});
 window.addEventListener('resize',update);window.addEventListener('orientationchange',update);
 if(typeof ResizeObserver!=='undefined')new ResizeObserver(update).observe(hand);
 if(typeof MutationObserver!=='undefined')new MutationObserver(update).observe(hand,{childList:true,subtree:true,characterData:true});
 handScrollUpdate=update;update();return update;
}

const escape=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const infoLine=x=>`<div class="infoLine">${escape(x)}</div>`;
 function attackStatus(piece,limit){const remaining=Math.max(0,limit-(piece.attacksUsed??(piece.a?limit:0)));return limit>1?(remaining?`攻撃 残${remaining}`:'攻撃 済'):(remaining?'攻撃 可':'攻撃 済');}
// Only live selections have an instance or controller. A remaining opportunity
// does not imply that the unit can move or reach the row right now.
function rewardLine(label,used,limited=false){
 const tone=used?'spent':limited?'limited':'unused';
 const text=used?'発動済み':limited?'未発動<span>（今ターン上限）</span>':'未発動';
 return '<div class="rewardStatus '+tone+'">'+label+'：'+text+'</div>';
}
function breakthroughHTML(history,piece){
 if(!history||!piece.sourceInstanceId)return '';
 return rewardLine('敵陣突破',history.drawnIds.includes(piece.sourceInstanceId),history.periodUsed[piece.side]);
}
function moraleHTML(history,side){
 return history?rewardLine('士気高揚',history.manaClaimed[side]):'';
}
 function creatureInfoHTML({piece:p,advanceRewards,viewer,definition:d,power:current,display,range,abilityHTML='',description='',berserkDescription='基本攻撃力1.5倍（端数切り上げ）、移動・攻撃は前方1マスのみ。',cellEffects=[]}){
  return `<div class="infoName creatureInfoName">${escape(p.type)}</div><div class="creatureBasics">`+infoLine(`${p.side===viewer?'自軍':'敵軍'} / コスト ${p.generatedToken||d.token?'—':d.cost??'—'}`)+infoLine(`HP ${p.hp} / ${d.hp}　ATK ${current.total}（基本 ${current.base}${p.baseAtkLoss?` / ベンケイ −${p.baseAtkLoss}適用済み`:''}${current.dancer?` / 踊り子 +${current.dancer}`:''}${current.pack?` / 味方 +${current.pack}`:''}${current.commander?` / 戦術指揮官 +${current.commander}`:''}${current.growth?` / 蓄積 ${current.growth>0?'+':''}${current.growth}`:''}）`)+infoLine(`${display.move.label} / ${display.attack.label}`)+breakthroughHTML(advanceRewards,p)+range+'</div>'+(p.destroyAtEnd?infoLine('幻想の召喚：このターン終了時に破壊。'):'')+(p.paralyzed?infoLine('衰弱：次の自軍ターン開始時に移動権・攻撃権が回復しません。'):'')+(p.poisonTurns>0?infoLine(`毒：残り${p.poisonTurns}ターン。自軍ターン開始時に1点のダメージ。`):'')+(p.vanguardGuard?infoLine('鉄牙の先駆兵：次に受ける敵の通常攻撃を2点軽減。次の自軍ターン開始まで。'):'')+(p.bloodOathBoost?infoLine('血盟の闘士：ATK＋3。このターン終了まで。'):'')+abilityHTML+(description?`<div class="infoEffect">${escape(description)}</div>`:'')+(p.berserk>0?`<div class="infoEffect">バーサーク：残り${p.berserk}ターン<br>${escape(berserkDescription)}</div>`:'')+(current.battle?`<div class="infoEffect">決戦：${current.battleTurns.map(t=>t+'T').join('・')} / ATK +${current.battle}</div>`:'')+cellEffects.map(e=>`<div class="infoEffect">このマス：${escape(e.cardId)} 残り${e.remainingTurns}ターン<br>${escape(e.description||'')}</div>`).join('');
 }
// Keep explicit references for legacy ability IDs. Never infer links from prose.
function relatedHTML(d,definitions) {
  const links = [
    {ability:'guard_barricade',label:'生成',target:'バリケード'},
    {ability:'promote_assassin',label:'変身先',target:'暗殺者'}
  ].filter(r=>d.abilities?.includes(r.ability));
  if (d.evolution) links.push({label:'進化先',target:d.evolution.to});
  if (d.generatedCreature) links.push({
    label:definitions[d.generatedCreature]?.deckType==='token'?'生成（トークン）':'生成',
    target:d.generatedCreature
  });
  const buttons = links.filter(r=>definitions[r.target]).map(r=>
    '<button type="button" data-related="'+escape(r.target)+'">'+r.label+'：'+escape(r.target)+'</button>');
  return buttons.length ? '<div class="deckRelated">'+buttons.join('')+'</div>' : '';
}
function renderBaseCard(container,id,definitions,attributeCost) {
  const d = definitions[id];
  if (!d) return;
  const normal = (d.deckType ?? 'normal') === 'normal';
  const price = attributeCost ? (normal ? attributeCost(id) : '') : 'コスト '+(d.cost ?? '—');
  container.innerHTML = '<div class="deckInfoTitle">《'+escape(id)+'》</div><div>'+{creature:'クリーチャー',spell:'スペル',enchant:'エンチャント'}[d.type]+
    (price ? ' / '+price : '')+'</div>'+
    (d.type==='creature' ? '<div class="deckInfoStats">HP '+d.hp+' ／ ATK '+d.atk+'</div>'+
      rangePair({type:id,side:'p',berserk:0},(_,kind)=>(kind==='attack'?d.attack||d.move:d.move)||[]) : '')+
    '<div class="deckInfoText">'+escape(d.description||'能力なし。')+'</div>'+
    (normal ? '' : '<p class="deckInfoLocked">投入不可：'+(d.deckType==='token'?'生成トークン':'変身先カード')+'</p>')+
    relatedHTML(d,definitions);
  renderCreatureDetailImage(container,d.type==='creature'?id:null,'infoCreatureBackdrop deckCreatureBackdrop');
  container.scrollTop=0;
}

// A read-only layer. Never reuse a live card/target selection to navigate it.
let readerSource,trail=[];
function closeReader(){
 trail=[];
 $('battleReader')?.remove();
 $('infoPanel')?.classList.remove('readingCard');
}
function bindReader(source){
 readerSource=source;
 document.addEventListener('click',event=>{
  const el=event.target.closest('button');
  if(el?.matches('#log .battleCardLink,#infoPanel .battleCardLink,#battleReader [data-related]')){
   if(source.blocked())return;
   // The visible label is the complete public ID, including in restored Undo HTML.
   const id=el.dataset.related??el.textContent;
   if(!Object.hasOwn(source.definitions,id))return;
   if(el.closest('#log')){
    // Switching log entries replaces only the current card, not a grave list below it.
    const index=trail.findIndex(item=>item.id);
    if(index>=0)trail.length=index;
    else if(trail.length)trail.at(-1).top=$('readerBody').scrollTop;
   }
   else if(el.closest('#infoContent'))trail=[{tutorialGrave:true}];
   else if(trail.length)trail.at(-1).top=$('readerBody').scrollTop;
   trail.push({id});paintReader();
  }else if(el?.matches('#readerBack')){
   trail.pop();paintReader();
  }else if(trail.length&&event.target.closest('#board,#hand,.king,.royalPedestal,#endTurn,.statusButton,#showEffects')){
   closeReader();
  }
 },true);
}
function openGraveyard(side){
 if(readerSource.blocked())return;
 trail=[{side}];paintReader();
}
function refreshReader(){
 if(!trail.length)return;
 if(readerSource.blocked()){closeReader();return;}
 const entry=trail.at(-1);
 if(entry.side){
  const cards=readerSource.grave(entry.side);
  if(entry.signature!==JSON.stringify(cards.map(c=>c.cardId))){
   entry.top=$('readerBody').scrollTop;paintReader();
  }
 }
}
function paintReader(){
 const entry=trail.at(-1);
 if(!entry||entry.tutorialGrave){closeReader();return;}
 let layer=$('battleReader');
 if(!layer){
  layer=document.createElement('section');layer.id='battleReader';
  layer.innerHTML='<button type="button" id="readerBack"></button><div id="readerBody" class="infoContent"></div>';
  $('infoPanel').append(layer);$('infoPanel').classList.add('readingCard');
 }
 const body=$('readerBody'),previous=trail.at(-2);
 $('readerBack').textContent='‹ '+(!previous?'元に戻る':previous.id?'前のカード':'墓地一覧へ戻る');
 if(entry.side){
  const cards=readerSource.grave(entry.side);
  entry.signature=JSON.stringify(cards.map(c=>c.cardId));
  renderCreatureDetailImage(body,null);
  body.innerHTML=graveyardHTML(cards,readerSource.label(entry.side));
 }else renderBaseCard(body,entry.id,readerSource.definitions,readerSource.price?.());
 body.scrollTop=entry.top||0;
}

function graveyardHTML(cards,label){
 const counts=new Map();
 for(const {cardId} of cards)counts.set(cardId,(counts.get(cardId)||0)+1);
 const rows=Array.from(counts,([id,n])=>{
  const name=Object.hasOwn(readerSource.definitions,id)
   ?'<button type="button" class="battleCardLink">'+escape(id)+'</button>':escape(id);
  return '<div class="infoLine">'+name+' ×'+n+'</div>';
 });
 return '<div class="infoName">'+escape(label)+'の墓地 🪦'+cards.length+'</div>'+
  (rows.length?rows.join(''):infoLine('墓地は空です。'))+infoLine('カードは元の持ち主の墓地に入ります。');
}
 function globalEffectsHTML(cards){return `<div class="infoName">全体エンチャント 🔮${cards.length}</div>`+(cards.length?cards.map(c=>`<button type="button" class="globalEnchantButton" data-effect-detail="${escape(c.instanceId)}">《${escape(c.cardId)}》${c.remainingTurns!=null?`　残り${c.remainingTurns}ターン`:''}</button>`).join(''):infoLine('効果中の全体エンチャントはありません。'));}
 function globalDetailHTML(card,definition,description){return card?`<div class="infoName">${escape(card.cardId)}</div>`+infoLine(`全体エンチャント / コスト ${definition?.cost??'-'}`)+(card.remainingTurns!=null?infoLine(`残り ${card.remainingTurns}ターン`):'')+`<div class="infoEffect">${escape(description||'')}</div><button type="button" class="useCardButton" data-effects-back>一覧に戻る</button>`:`<div class="infoName">全体エンチャント</div>`+infoLine('このエンチャントの効果は終了しました。');}
 function bindInfoScroll(){const panel=$('infoContent'),up=$('infoScrollUp'),down=$('infoScrollDown');if(!panel||!up||!down)return ()=>{};const update=()=>{const r=panel.getBoundingClientRect(),can=panel.scrollHeight>panel.clientHeight+3;for(const [el,on,y]of [[up,can&&panel.scrollTop>3,r.top+4],[down,can&&panel.scrollTop+panel.clientHeight<panel.scrollHeight-3,r.bottom-20]]){el.classList.toggle('show',on);el.style.left=(r.left+r.width/2-8)+'px';el.style.top=y+'px';}};panel.addEventListener('scroll',update,{passive:true});window.addEventListener('resize',update);if(typeof ResizeObserver!=='undefined')new ResizeObserver(update).observe(panel);return update;}
 function hitBurst(element,{id,remaining=710}={}){if(!element||matchMedia('(prefers-reduced-motion: reduce)').matches)return;element.querySelectorAll('.sharedHitBurst').forEach(n=>n.remove());const burst=document.createElement('span');burst.className='sharedHitBurst';burst.textContent='✴️';burst.dataset.hitFx=String(id);burst.style.animationDuration=Math.max(80,remaining)+'ms';element.append(burst);return burst;}
globalThis.NormalGameUI=Object.freeze({enemyRange,showEnemyRange,renderBaseCard,bindReader,openGraveyard,closeReader,refreshReader,setNotice,renderDetailStatus,cardUseReason,mandatoryPrompt,dispelEffectLabel,creaturePairGuide,paidAbilityReason,paidAbilitySelection,enchantmentAbility,abilityEffectOptions,boardPosition,silenceReason,startPlayPresentation,presentBattleAction,syncBattleChoice,presentAdvanceRewards,attackImpacts,presentHpNumbers,clearAttackDamage,presentBattleOutcome,clearBattleOutcome,battleLogNotice,restoreLatestAction,tutorialSelectors,refreshTutorialGeometry,presentTutorial,clear(){HandPicker.close();battleChoiceContext=null;closeReader();globalThis.CardResourceUI?.clear();current=null;detailContext=null;detailNotice=null;statusPhase.clear();clearAttackDamage();clearBattleOutcome();clearOpponentCards();cancelTurnPresentation();SummonPresentation.clear();},renderPieces,creatureDisplay,ACTION_SVG,positionRoyalPedestals,landscapeRoyalResourceGroup,cardHTML,rangeDiagram,rangePair,requestCreatureAsset,renderCreatureDetailImage,createVisualSettings,renderTurn,bindHandScroll,attackStatus,creatureInfoHTML,moraleHTML,graveyardHTML,globalEffectsHTML,globalDetailHTML,bindInfoScroll,hitBurst,showOpening,showTurn,turnPresentationBusy,cancelTurnPresentation,clearOpponentCards});
})();
