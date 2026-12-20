(() => {
  'use strict';
  const $=s=>document.querySelector(s);
  const statOrder=['vocal','dance','stage','style','charisma'];
  const statLabel={vocal:'VOCAL',dance:'DANCE',stage:'STAGE',style:'STYLE',charisma:'CHARISMA'};
  const battleMatchId=(crypto.randomUUID?crypto.randomUUID():`${Date.now()}-${Math.random()}`);
  let rewardSent=false;
  let me=null,cards=[],byId=new Map(),mine=[],rival=[],round=0,myScore=0,cpuScore=0,prevMine=false,prevCpu=false,done=false,busy=false,history=[];
  const audio=$('#winnerAudio');
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));

  async function api(url){
    const r=await fetch(url,{credentials:'same-origin'});
    const d=await r.json();
    if(!r.ok||d.ok===false)throw new Error(d.error||'Request failed');
    return d;
  }
  function toast(s){
    const t=$('#battleToast');t.textContent=s;t.classList.add('show');
    clearTimeout(toast.timer);toast.timer=setTimeout(()=>t.classList.remove('show'),2400);
  }
  function randomCPU(){
    const weight=[['SR',.02],['S',.07],['A',.16],['B',.25],['C',.27],['D',.23]];
    const roll=Math.random();let sum=0,tier='D';
    for(const [t,p] of weight){sum+=p;if(roll<=sum){tier=t;break;}}
    const pool=cards.filter(c=>c.tier===tier);
    return pool[Math.floor(Math.random()*pool.length)]||cards[Math.floor(Math.random()*cards.length)];
  }
  function startLineup(){
    mine=me.deck.map(id=>byId.get(id)).filter(Boolean);
    if(mine.length!==5)throw new Error('Deck tersimpan harus berisi 5 kartu. Kembali ke lobby dan atur Deck Edit.');
    rival=[];
    while(rival.length<5){const c=randomCPU();if(!rival.some(x=>x.id===c.id))rival.push(c);}
    if(!rival.some(c=>c.tier==='S'||c.tier==='SR')){const elite=cards.filter(c=>c.tier==='S'||c.tier==='SR');if(elite.length)rival[Math.floor(Math.random()*rival.length)]=elite[Math.floor(Math.random()*elite.length)];}
    $('#playerName').textContent=me.username.toUpperCase();
  }
  function cardHtml(c){
    return `<div class="battle-card-face"><img src="${esc(c.image)}" alt="${esc(c.name)} ${esc(c.tier)}"></div>`;
  }
  function passiveBonus(c,stat,index,score,opponent,previous){
    const p=c.passive;if(p.stat!==stat)return 0;
    let active=false;
    switch(p.condition){
      case'always':active=true;break;
      case'behind':active=score<opponent;break;
      case'previous':active=previous;break;
      case'last':active=index===4;break;
      case'first':active=index===0;break;
    }
    return active?Number(p.bonus||0):0;
  }
  function setResult(kind,title,desc){
    const el=$('#battleResult');
    el.className='battle-result '+kind;
    el.innerHTML=`<span class="result-icon">${kind==='player-win'?'✦':kind==='cpu-win'?'◆':'✧'}</span><div><b>${esc(title)}</b><small>${esc(desc)}</small></div>`;
  }
  function refreshBoard(){
    $('#playerScore').textContent=myScore;
    $('#cpuScore').textContent=cpuScore;
    const shownRound=Math.min(Math.max(round,1),5);
    const shownIndex=Math.min(Math.max(round-1,0),4);
    $('#roundLabel').textContent=done?'MATCH COMPLETE':`ROUND ${String(shownRound).padStart(2,'0')} / 05`;
    $('#statName').textContent=done?'FINAL SHOWDOWN':`${statLabel[statOrder[shownIndex]]} ROUND`;
    $('#stageState').textContent=done?'RESULT CONFIRMED':'ROUND COMPLETE';
    $('#roundProgress').innerHTML=Array.from({length:5},(_,i)=>{
      const o=history[i]?.outcome;
      const cls=o==='player-win'?'win':o==='cpu-win'?'loss':o==='draw'?'draw':(i===round&&!done?'current':'');
      return `<i class="${cls}"></i>`;
    }).join('');
    $('#roundHistory').innerHTML=history.length?history.map((h,i)=>{
      const resultClass=h.outcome==='player-win'?'win':h.outcome==='cpu-win'?'loss':'draw';
      return `<div class="history-item ${resultClass}"><b>ROUND 0${i+1} · ${resultClass.toUpperCase()}</b><small>${esc(h.mine)} ${h.mineScore} : ${h.cpuScore} ${esc(h.cpu)}</small></div>`;
    }).join(''):'<span class="history-empty">No rounds played yet.</span>';
  }
  function resetReveal(){
    const stage=$('#battleStage');
    stage.classList.remove('tension','player-victory','cpu-victory','draw-result','card-impact');
    for(const panel of [$('#playerCardWrap').parentElement,$('#cpuCardWrap').parentElement]){
      panel.classList.remove('round-winner','round-loser','round-draw');
      const wrap=panel.querySelector('.battle-card-wrap');
      wrap.classList.remove('revealed');
      const old=wrap.querySelector('.battle-card-face');if(old)old.remove();
      wrap.querySelector('.card-back').style.display='flex';
    }
    $('#playerCardName').textContent='Awaiting performer';
    $('#cpuCardName').textContent='A challenger approaches';
    $('#playerCardMeta').textContent='YOUR LINEUP';
    $('#cpuCardMeta').textContent='CPU LINEUP';
    $('#playerPower').textContent='—';$('#cpuPower').textContent='—';
    $('#playerBonus').textContent='';$('#cpuBonus').textContent='';
    $('#winnerTrackName').textContent='Waiting for the winning card';
    $('#revealButton').classList.remove('hidden');
    $('#nextButton').classList.add('hidden');
    $('#finishButton').classList.add('hidden');
    document.querySelectorAll('.fighter-index').forEach(el=>el.textContent=`${String(round+1).padStart(2,'0')} / 05`);
  }
  function addReveal(wrapId,c){
    const wrap=$('#'+wrapId);
    wrap.insertAdjacentHTML('beforeend',cardHtml(c));
    wrap.querySelector('.card-back').style.display='none';
    wrap.classList.add('revealed');
  }
  function animatePower(id){
    const el=$('#'+id);
    el.classList.remove('power-pop');
    void el.offsetWidth;
    el.classList.add('power-pop');
    setTimeout(()=>el.classList.remove('power-pop'),700);
  }
  function markOutcome(outcome){
    const player=$('#playerCardWrap').parentElement;
    const rivalPanel=$('#cpuCardWrap').parentElement;
    const stage=$('#battleStage');
    if(outcome==='player-win'){
      player.classList.add('round-winner');rivalPanel.classList.add('round-loser');
      stage.classList.add('player-victory');
    }else if(outcome==='cpu-win'){
      rivalPanel.classList.add('round-winner');player.classList.add('round-loser');
      stage.classList.add('cpu-victory');
    }else{
      player.classList.add('round-draw');rivalPanel.classList.add('round-draw');
      stage.classList.add('draw-result');
    }
    stage.classList.add('card-impact');
  }

  async function reveal(){
    if(busy||done)return;
    busy=true;
    $('#revealButton').disabled=true;
    window.ENCORESound?.unlock();
    const stat=statOrder[round],a=mine[round],b=rival[round];
    $('#stageState').textContent='BUILDING THE MOMENT';
    $('#battleStage').classList.add('tension');
    window.ENCORESound?.play('suspense');
    setResult('', 'THE CROWD GOES SILENT', 'Two performers. One spotlight. Let the cards decide.');
    await wait(680);

    // Both cards turn together so the reveal feels like one dramatic showdown.
    addReveal('playerCardWrap',a);
    addReveal('cpuCardWrap',b);
    $('#playerCardName').textContent=a.name;
    $('#playerCardMeta').textContent=`${a.group} · TIER ${a.tier}`;
    $('#cpuCardName').textContent=b.name;
    $('#cpuCardMeta').textContent=`${b.group} · TIER ${b.tier}`;
    $('#stageState').textContent='THE SHOWDOWN';
    window.ENCORESound?.play('reveal');
    await wait(820);

    const bonusA=passiveBonus(a,stat,round,myScore,cpuScore,prevMine);
    const bonusB=passiveBonus(b,stat,round,cpuScore,myScore,prevCpu);
    const powerA=Number(a.stats[stat]||0)+bonusA;
    const powerB=Number(b.stats[stat]||0)+bonusB;
    $('#playerPower').textContent=powerA;
    $('#cpuPower').textContent=powerB;
    $('#playerBonus').textContent=bonusA?`+${bonusA} PASSIVE`:'';
    $('#cpuBonus').textContent=bonusB?`+${bonusB} PASSIVE`:'';
    animatePower('playerPower');animatePower('cpuPower');

    let outcome;
    if(powerA>powerB){
      myScore++;prevMine=true;prevCpu=false;outcome='player-win';
      setResult(outcome,`${a.name.toUpperCase()} TAKES THE SPOTLIGHT`,`${powerA} ${statLabel[stat]} vs ${powerB} · Score ${myScore} : ${cpuScore}`);
      playWinnerTrack(a);window.ENCORESound?.play('win');
    }else if(powerB>powerA){
      cpuScore++;prevMine=false;prevCpu=true;outcome='cpu-win';
      setResult(outcome,`${b.name.toUpperCase()} CLAIMS THE STAGE`,`${powerB} ${statLabel[stat]} vs ${powerA} · Score ${myScore} : ${cpuScore}`);
      playWinnerTrack(b);window.ENCORESound?.play('loss');
    }else{
      prevMine=false;prevCpu=false;outcome='draw';
      setResult(outcome,'A PERFECTLY EVEN SHOWDOWN',`Both performers scored ${powerA}. No point awarded.`);
      $('#winnerTrackName').textContent='No winner — no cover track this round';
      window.ENCORESound?.play('draw');
    }

    markOutcome(outcome);
    history.push({outcome,mine:a.name,cpu:b.name,mineScore:powerA,cpuScore:powerB});
    round++;done=round===5;refreshBoard();
    $('#stageState').textContent=done?'MATCH COMPLETE':'ROUND DECIDED';
    $('#battleStage').classList.remove('tension');
    $('#revealButton').classList.add('hidden');
    await wait(1050);

    if(done){
      if(!rewardSent){rewardSent=true;const outcome=myScore>cpuScore?'win':myScore<cpuScore?'loss':'draw';fetch('/api/battle/reward',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({type:'cpu',outcome,matchId:battleMatchId})}).then(r=>r.json()).then(d=>{if(d.ok&&d.reward>0)toast(`+${d.reward} Encore Points earned!`)}).catch(()=>{});}
      const final=myScore>cpuScore?'YOU OWN THE ENCORE':myScore<cpuScore?'THE RIVAL TAKES THE STAGE':'A PERFECT DRAW';
      $('#stageState').textContent='MATCH COMPLETE';
      setResult(myScore>cpuScore?'player-win':myScore<cpuScore?'cpu-win':'draw',final,
        `Final score ${myScore} : ${cpuScore}. ${myScore>cpuScore?'Victory is yours.':myScore<cpuScore?'Try another lineup and return.':'Neither side claimed the stage.'}`);
      $('#finishButton').classList.remove('hidden');
    }else{
      $('#nextButton').classList.remove('hidden');
    }
    busy=false;
    $('#revealButton').disabled=false;
  }

  function playWinnerTrack(card){
    if(card.song){
      audio.pause();audio.src=card.song;audio.currentTime=0;
      audio.play().then(()=>$('#winnerTrackName').textContent=`${card.name} — ${card.song.split('/').pop()}`)
        .catch(()=>$('#winnerTrackName').textContent=`${card.name} won · Tap this track bar to play`);
    }else $('#winnerTrackName').textContent=`${card.name} won · Cover track not added yet`;
  }
  $('#winnerTrack').addEventListener('click',()=>{if(audio.src)audio.play().catch(()=>toast('Browser masih memblokir audio.'));});
  function nextRound(){
    audio.pause();if(done)return;
    resetReveal();
    $('#roundLabel').textContent=`ROUND ${String(round+1).padStart(2,'0')} / 05`;
    $('#statName').textContent=`${statLabel[statOrder[round]]} ROUND`;
    $('#stageState').textContent='READY TO REVEAL';
    $('#roundProgress').querySelectorAll('i')[round].classList.add('current');
    setResult('','NEXT PERFORMER, PLEASE',`Round ${round+1} is ready. The next stat is ${statLabel[statOrder[round]]}.`);
  }

  const soundButton=$('#soundToggle');
  function updateSoundButton(){
    const on=window.ENCORESound?.enabled()??true;
    soundButton.textContent=on?'SOUND ON':'SOUND OFF';
    soundButton.setAttribute('aria-pressed',String(on));
    soundButton.classList.toggle('is-muted',!on);
  }
  soundButton.addEventListener('click',()=>{window.ENCORESound?.toggle();updateSoundButton();});

  async function boot(){
    try{
      const meData=await api('/api/me');me=meData.user;
      if(!me){window.location.href='/';return;}
      const cat=await api('/api/catalog');cards=cat.cards;byId=new Map(cards.map(c=>[c.id,c]));
      startLineup();refreshBoard();resetReveal();
      setResult('','THE SPOTLIGHT IS READY','Tap reveal to turn both cards.');
      updateSoundButton();
    }catch(e){toast(e.message);setTimeout(()=>window.location.href='/',1000);}
  }
  $('#revealButton').addEventListener('click',reveal);
  $('#nextButton').addEventListener('click',nextRound);
  $('#finishButton').addEventListener('click',()=>{audio.pause();window.location.href='/'});
  $('#exitBattle').addEventListener('click',()=>{audio.pause();window.location.href='/'});
  boot();
})();
