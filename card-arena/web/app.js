(() => {
  'use strict';
  const $ = (selector, root=document) => root.querySelector(selector);
  const $$ = (selector, root=document) => [...root.querySelectorAll(selector)];
  const state = { user:null, cards:[], byId:new Map(), page:'lobby', authMode:'login', deck:[], tracks:[], trackIndex:-1, selectedCategory:'all', selectedTier:'all' };
  const labels = {vocal:'VOCAL',dance:'DANCE',stage:'STAGE',style:'STYLE',charisma:'CHARISMA'};
  const stats = ['vocal','dance','stage','style','charisma'];

  async function api(path, options={}) {
    const response = await fetch(path, {credentials:'same-origin', ...options, headers:{...(options.body instanceof FormData ? {} : {'Content-Type':'application/json'}), ...(options.headers||{})}});
    const data = await response.json().catch(()=>({ok:false,error:'Respons server tidak valid.'}));
    if (!response.ok || data.ok === false) throw new Error(data.error || `HTTP ${response.status}`);
    return data;
  }
  const post = (path, body={}) => api(path,{method:'POST',body:JSON.stringify(body)});
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const cardById = id => state.byId.get(id);
  const totalStats = c => stats.reduce((sum,k)=>sum+Number(c.stats?.[k]||0),0);
  function toast(message){const el=$('#toast');el.textContent=message;el.classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.classList.remove('show'),2600)}

  function showAuth(mode='login'){
    state.authMode=mode;
    $$('.auth-tab').forEach(b=>b.classList.toggle('active',b.dataset.auth===mode));
    $('#authEyebrow').textContent=mode==='login'?'WELCOME BACK':'YOUR JOURNEY STARTS HERE';
    $('#authTitle').textContent=mode==='login'?'Return to the stage.':'Create your performer ID.';
    $('#authDescription').textContent=mode==='login'?'Sign in to continue your collection.':'Your first five cards are waiting.';
    $('#authSubmit').innerHTML=mode==='login'?'ENTER ENCORE <span>↗</span>':'CREATE ACCOUNT <span>↗</span>';
    $('#authPass').autocomplete=mode==='login'?'current-password':'new-password';
    $('#authPass').minLength=mode==='login'?8:8;
    $('#authError').textContent='';
  }

  function cardTile(c, options={}){
    const {owned=0,button=false,selected=false}=options;
    return `<article class="card-tile tier-${esc(c.tier)}" data-tier="${esc(c.tier)}" data-card="${esc(c.id)}">
      <div class="card-art-wrap"><img src="${esc(c.image)}" alt="${esc(c.name)} ${esc(c.tier)} card" loading="lazy"><span class="card-tier">${esc(c.tier)}</span>${owned>1?`<span class="card-count">×${owned}</span>`:''}</div>
      <div class="card-details"><span class="card-category">${esc(c.category)} / ${esc(c.tier)}</span><h4>${esc(c.name)}</h4><div class="card-group">${esc(c.group)}</div><div class="card-mini-stats"><span>🎤 ${c.stats.vocal}</span><span>♟ ${c.stats.dance}</span><span>✦ ${totalStats(c)}</span></div></div>
      ${button?`<button class="add-card-button" data-add="${esc(c.id)}" ${selected?'disabled':''}>${selected?'IN LINEUP':'＋ ADD TO LINEUP'}</button>`:''}
    </article>`;
  }
  function artworkLabel(url){const file=String(url||'').split('/').pop()||'';return file.replace(/\.[^.]+$/,'').replace(/^(jpop|kpop)-/i,'').replace(/-(sr|s|a|b|c|d)$/i,'').replace(/[-_]+/g,' ').replace(/\b\w/g,ch=>ch.toUpperCase())||'Artwork';}
  function openPreview(id){
    const c=cardById(id); if(!c)return;
    $('#modalContent').innerHTML=`<div class="preview-layout"><div class="preview-card">${cardTile(c)}</div><div class="preview-info"><span class="preview-rarity">${esc(c.category)} · ${esc(c.group)} · TIER ${esc(c.tier)} · #${esc(c.serial)}</span><h2>${esc(c.name)}</h2><p class="muted" style="font-size:11px">Vocal performer card · ${state.user.collection.filter(x=>x===id).length} owned</p>
      <div class="stat-grid">${stats.map(k=>`<div class="preview-stat"><b>${c.stats[k]}</b><small>${labels[k]}</small></div>`).join('')}</div>
      <div class="preview-box"><b>✧ PASSIVE — ${esc(c.passive.name)}</b><p>${esc(c.passive.description)}</p></div>
      <div class="preview-box"><b>PERFORMER STORY</b><p>${esc(c.story)}</p><p class="muted">Fan-made game interpretation. Story and stats are fictional game elements.</p></div>
      <div class="preview-box"><b>ARTWORK & COVER TRACK</b><p>Artwork: <code>${esc(artworkLabel(c.image))}</code><br>Song: <code>${c.song?esc(c.song):'Belum tersedia — upload file lagu melalui Admin Tools.'}</code></p></div>
      </div></div>`;
    $('#cardModal').classList.remove('hidden');
  }
  function closePreview(){$('#cardModal').classList.add('hidden')}

  function updateHeader(){
    $('#sideName').textContent=state.user.username;$('#avatar').textContent=state.user.username.slice(0,1).toUpperCase();$('#avatar').style.backgroundImage=state.user.avatar?`url(${state.user.avatar})`:'';$('#avatar').style.backgroundSize='cover';$('#encorePoints').textContent=Number(state.user.encorePoints||0).toLocaleString('en-US');
    $('#sideRole').textContent=state.user.isAdmin?'ADMINISTRATOR':'PLAYER';
    $('#adminButton').classList.toggle('hidden',!state.user.isAdmin);
    $('#sideCoins').textContent=state.user.coins.toLocaleString('en-US');$('#gachaCoins').textContent=state.user.coins.toLocaleString('en-US');
    $('#ownedCount').textContent=state.user.collection.length;$('#lobbyCollectionCount').textContent=state.user.collection.length;
    $('#storageTotal').textContent=state.user.collection.length;
  }
  async function refreshUser(){const data=await api('/api/me');state.user=data.user;if(!state.user)throw new Error('Sesi login tidak ditemukan.');state.deck=[...state.user.deck];updateHeader();}
  async function loadCatalog(){const data=await api('/api/catalog');state.cards=data.cards;state.byId=new Map(state.cards.map(c=>[c.id,c]));}

  function navigate(page){
    state.page=page;$$('.nav-item').forEach(b=>b.classList.toggle('active',b.dataset.page===page));$$('.page').forEach(p=>p.classList.toggle('active',p.id===`page-${page}`));
    const titles={lobby:['THE MUSIC LOBBY','Welcome to ENCORE'],deck:['STRATEGY ROOM','Deck Edit'],storage:['YOUR ARCHIVE','Deck Storage'],gacha:['DISCOVERY','Gacha Deck']};
    $('#pageEyebrow').textContent=titles[page][0];$('#pageTitle').textContent=titles[page][1];
    if(page==='lobby')renderLobby();if(page==='deck')renderDeck();if(page==='storage')renderStorage();
  }
  function renderLobby(){
    const slots=Array.from({length:5},(_,i)=>{const c=cardById(state.deck[i]);return c?cardTile(c):`<div class="empty-card-slot">EMPTY SLOT<br>${i+1}</div>`;});
    $('#lobbyLineup').innerHTML=slots.map(html=>`<div class="lineup-slot">${html}</div>`).join('');
    $$('#lobbyLineup [data-card]').forEach(el=>el.addEventListener('click',()=>openPreview(el.dataset.card)));
  }
  function renderDeck(){
    $('#deckCount').textContent=`${state.deck.length} / 5`;
    $('#deckSaveHint').textContent=state.deck.length===5?'Five cards selected. Your lineup is ready.':`Select ${5-state.deck.length} more card${5-state.deck.length===1?'':'s'} to complete your deck.`;
    $('#selectedDeck').innerHTML=Array.from({length:5},(_,i)=>{const c=cardById(state.deck[i]);return c?`<div class="selected-slot">${cardTile(c)}<button class="remove-selected" data-remove="${i}" title="Remove">×</button></div>`:`<div class="empty-card-slot">＋<br>SELECT CARD<br>${i+1}</div>`;}).join('');
    $$('#selectedDeck [data-card]').forEach(el=>el.addEventListener('click',()=>openPreview(el.dataset.card)));
    $$('[data-remove]').forEach(btn=>btn.addEventListener('click',e=>{e.stopPropagation();state.deck.splice(Number(btn.dataset.remove),1);renderDeck();}));
    renderDeckCollection();
  }
  function ownedUnique(){const counts=new Map();for(const id of state.user.collection)counts.set(id,(counts.get(id)||0)+1);return [...counts.entries()].map(([id,count])=>({card:cardById(id),count})).filter(x=>x.card);}
  function renderDeckCollection(){
    const query=$('#deckSearch').value.trim().toLowerCase(),category=$('#deckCategory').value,tier=$('#deckTier').value;
    const cards=ownedUnique().filter(({card})=>(category==='all'||card.category===category)&&(tier==='all'||card.tier===tier)&&(`${card.name} ${card.group}`.toLowerCase().includes(query))).sort((a,b)=>tierRank(a.card.tier)-tierRank(b.card.tier)||a.card.name.localeCompare(b.card.name));
    $('#deckCollection').innerHTML=cards.map(({card,count})=>`<div>${cardTile(card,{owned:count,button:true,selected:state.deck.includes(card.id)})}</div>`).join('')||'<p class="muted">No matching cards in your collection.</p>';
    $$('#deckCollection [data-card]').forEach(el=>el.addEventListener('click',e=>{if(e.target.closest('[data-add]'))return;openPreview(el.dataset.card)}));
    $$('#deckCollection [data-add]').forEach(btn=>btn.addEventListener('click',e=>{e.stopPropagation();const id=btn.dataset.add;if(state.deck.length>=5){toast('Your lineup is already full.');return}if(state.deck.includes(id)){toast('This card is already in your lineup.');return}state.deck.push(id);renderDeck();}));
  }
  function tierRank(t){return ({SR:0,S:1,A:2,B:3,C:4,D:5})[t]??9}
  function renderStorage(){
    const query=$('#storageSearch').value.trim().toLowerCase(),category=$('#storageCategory').value,tier=$('#storageTier').value;
    const cards=ownedUnique().filter(({card})=>(category==='all'||card.category===category)&&(tier==='all'||card.tier===tier)&&(`${card.name} ${card.group}`.toLowerCase().includes(query))).sort((a,b)=>tierRank(a.card.tier)-tierRank(b.card.tier)||a.card.name.localeCompare(b.card.name));
    $('#storageCollection').innerHTML=cards.map(({card,count})=>`<div class="storage-card-wrap">${cardTile(card,{owned:count})}</div>`).join('')||'<p class="muted">Your archive is empty.</p>';
    $$('#storageCollection [data-card]').forEach(el=>el.addEventListener('click',()=>openPreview(el.dataset.card)));
  }
  const wait = ms => new Promise(resolve=>setTimeout(resolve,ms));
  async function animateSummon(cards){
    const stage=$('#gachaStage'),orbit=$('#summonOrbit');
    stage.classList.remove('hidden','is-complete');
    const page=$('#page-gacha');
    state.skipGacha=false;$('#skipGacha').disabled=false;$('#skipGacha').textContent='SKIP ANIMATION ↗';
    orbit.classList.toggle('single',cards.length===1);
    $('#gachaSummonTitle').textContent=cards.length===1?'One performer is stepping into the light':`${cards.length} performers are answering the encore`;
    $('#gachaSummonStatus').textContent='The cards are resonating…';
    orbit.innerHTML=cards.map((c,i)=>`<div class="summon-card tier-${esc(c.tier)}" style="--card-index:${i}">
      <div class="summon-card-inner is-shuffling">
        <div class="summon-card-back"><span class="summon-card-emblem">E</span><small>ENCORE</small><i>✦</i></div>
        <div class="summon-card-front"><img src="${esc(c.image)}" alt="${esc(c.name)} card"><span class="summon-tier">${esc(c.tier)}</span></div>
      </div>
    </div>`).join('');
    window.ENCORESound?.play('gacha');
    await waitOrSkip(1780);
    $$('.summon-card',orbit).forEach((el,i)=>setTimeout(()=>{
      const inner=el.querySelector('.summon-card-inner');
      inner.classList.remove('is-shuffling');
      void inner.offsetWidth;
      el.classList.add('is-open');
      window.ENCORESound?.play('reveal');
    },i*155));
    await waitOrSkip(1750);
    stage.classList.add('is-complete');
    $('#gachaSummonStatus').textContent='RESONANCE COMPLETE · PERFORMERS REVEALED';
    await waitOrSkip(760);
    stage.classList.add('hidden');$('#skipGacha').disabled=true;
  }
  function waitOrSkip(ms){return new Promise(resolve=>{const started=Date.now();const tick=()=>{if(state.skipGacha||Date.now()-started>=ms)resolve();else setTimeout(tick,40)};tick();});}
  async function doGacha(count){
    const scrollY=window.scrollY;const buttons=[$('#drawOne'),$('#drawFive')];
    buttons.forEach(button=>button.disabled=true);
    $('#gachaResult').classList.add('hidden');
    window.ENCORESound?.unlock();
    try{
      const data=await post('/api/gacha',{count});
      state.user=data.user;updateHeader();renderStorage();
      const cards=data.cards||[];
      await animateSummon(cards);window.scrollTo({top:scrollY,behavior:'instant'});
      $('#gachaResult').classList.remove('hidden');
      $('#gachaResult').innerHTML=`<p class="eyebrow">GACHA RESULT / ${count} CARD${count>1?'S':''}</p><h3>${count===1?'A new star has arrived.':'Your new lineup of stars.'}</h3><div class="card-grid">${cards.map(c=>`<div>${cardTile(c)}</div>`).join('')}</div>`;
      $$('#gachaResult [data-card]').forEach(el=>el.addEventListener('click',()=>openPreview(el.dataset.card)));
      toast(`${count} card${count>1?'s':''} added to your storage.`);
    }catch(e){toast(e.message)}
    finally{buttons.forEach(button=>button.disabled=false);}
  }

  async function loadLobbyMusic(){
    try{const data=await api('/api/music');state.tracks=data.tracks||[];if(state.tracks.length){$('#nowPlaying').textContent='Ready to shuffle';$('#musicToggle').disabled=false;$('#musicNext').disabled=false;playRandomTrack(true)}else{$('#nowPlaying').textContent='Add tracks to music folders';$('#musicToggle').disabled=true;$('#musicNext').disabled=true;}}
    catch{ $('#nowPlaying').textContent='Music library unavailable'; }
  }
  function playRandomTrack(autoplay=true){
    if(!state.tracks.length){toast('No music files found. Add MP3, OGG, M4A, or WAV to the music folders.');return}
    let index=Math.floor(Math.random()*state.tracks.length);if(state.tracks.length>1&&index===state.trackIndex)index=(index+1)%state.tracks.length;
    state.trackIndex=index;const track=state.tracks[index];const audio=$('#lobbyAudio');audio.src=track.url;$('#nowPlaying').textContent=track.name.replace(/\.[^.]+$/,'');$('#musicToggle').textContent='▶';
    if(autoplay)audio.play().catch(()=>toast('Tap play to start lobby music.'));
  }
  $('#lobbyAudio').addEventListener('ended',()=>playRandomTrack(true));
  $('#musicNext').addEventListener('click',()=>playRandomTrack(true));
  $('#musicToggle').addEventListener('click',()=>{const audio=$('#lobbyAudio');if(!audio.src){playRandomTrack(true);return}if(audio.paused)audio.play().catch(()=>toast('Browser blocked playback. Tap again.'));else audio.pause();$('#musicToggle').textContent=audio.paused?'▶':'Ⅱ';});
  $('#lobbyAudio').addEventListener('play',()=>$('#musicToggle').textContent='Ⅱ');$('#lobbyAudio').addEventListener('pause',()=>$('#musicToggle').textContent='▶');

  async function enterApp(){
    $('#authScreen').classList.add('hidden');$('#app').classList.remove('hidden');updateHeader();navigate('lobby');renderLobby();await loadLobbyMusic();
  }
  async function initialize(){
    try{await refreshUser();await loadCatalog(); // refresh with catalog available
      renderLobby();await enterApp();
    }catch{state.user=null;$('#authScreen').classList.remove('hidden');$('#app').classList.add('hidden');showAuth('login');}
  }

  $('#authForm').addEventListener('submit',async e=>{
    e.preventDefault();$('#authError').textContent='';const username=$('#authUser').value.trim(),password=$('#authPass').value;
    try{
      const endpoint=state.authMode==='register'?'/api/register':'/api/login';
      const result=await post(endpoint,{username,password});state.user=result.user;state.deck=[...state.user.deck];
      await loadCatalog();await enterApp();toast(state.authMode==='register'?'Account created. Five starter cards added.':'Welcome back to ENCORE.');
    }catch(error){$('#authError').textContent=error.message;}
  });
  $$('.auth-tab').forEach(btn=>btn.addEventListener('click',()=>showAuth(btn.dataset.auth)));
  $('#logout').addEventListener('click',async()=>{
    const button=$('#logout');button.disabled=true;
    try{await post('/api/logout',{});}
    catch(error){toast('Sesi lokal ditutup. Periksa koneksi bila sesi server masih aktif.');}
    finally{
      state.user=null;state.deck=[];state.cards=[];state.byId.clear();
      $('#lobbyAudio').pause();$('#lobbyAudio').removeAttribute('src');
      $('#app').classList.add('hidden');$('#authScreen').classList.remove('hidden');
      $('#authForm').reset();showAuth('login');button.disabled=false;
    }
  });
  $$('.nav-item').forEach(btn=>btn.addEventListener('click',()=>navigate(btn.dataset.page)));
  $$('[data-goto]').forEach(btn=>btn.addEventListener('click',()=>navigate(btn.dataset.goto)));
  $('#adminButton').addEventListener('click',()=>{window.location.href='/admin.html'});
  $('#deckSearch').addEventListener('input',renderDeckCollection);$('#deckCategory').addEventListener('change',renderDeckCollection);$('#deckTier').addEventListener('change',renderDeckCollection);
  $('#storageSearch').addEventListener('input',renderStorage);$('#storageCategory').addEventListener('change',renderStorage);$('#storageTier').addEventListener('change',renderStorage);
  $('#saveDeck').addEventListener('click',async()=>{
    if(state.deck.length!==5){toast('Select exactly five cards first.');return}
    try{const data=await post('/api/deck',{deck:state.deck});state.user=data.user;state.deck=[...state.user.deck];renderDeck();renderLobby();toast('Lineup saved to your account.');}
    catch(e){toast(e.message)}
  });
  $('#startMatch').addEventListener('click',async()=>{if(state.deck.length!==5){toast('Your deck must contain five cards.');navigate('deck');return}try{await post('/api/deck',{deck:state.deck});$('#matchModal').classList.remove('hidden')}catch(e){toast(e.message)}});
  $('#playCPU').addEventListener('click',()=>{window.location.href='/battle.html'});
  let matchPoll=null,activeRoom='';
  function showRoom(r){activeRoom=r.code;$('#roomPanel').classList.remove('hidden');$('#roomCodeLabel').textContent='ROOM '+r.code;$('#roomPlayers').textContent=`Host: ${r.host} ${r.hostReady?'✓':''} · Player 2: ${r.guest||'Waiting...'} ${r.guestReady?'✓':''} · ${r.status}`;$('#roomChatLog').innerHTML=(r.chat||[]).map(m=>`<p><b>${esc(m.user)}:</b> ${esc(m.message)}</p>`).join('');$('#stakeCard').innerHTML=ownedUnique().map(({card})=>`<option value="${esc(card.id)}">${esc(card.name)} · ${card.tier}</option>`).join('');if(r.status==='ready')$('#matchStatus').textContent='Both players ready. PvP battle room prepared.';}
  async function pollMatch(){try{const d=await api('/api/match/status');if(d.room){showRoom(d.room);$('#matchStatus').textContent='Opponent connected. Choose stake and ready up.'}else if(d.queued){$('#matchStatus').textContent='Searching for another player…';$('#cancelSearch').classList.remove('hidden')}}catch(e){$('#matchStatus').textContent=e.message}}
  $('#searchMatch').addEventListener('click',async()=>{if(state.user.collection.length<10){toast('PvP requires at least 10 cards in Storage.');return}try{const d=await post('/api/match/search',{});if(d.room)showRoom(d.room);else{$('#matchStatus').textContent='Searching for another player…';$('#cancelSearch').classList.remove('hidden')}if(!matchPoll)matchPoll=setInterval(pollMatch,1800)}catch(e){toast(e.message)}});
  $('#cancelSearch').addEventListener('click',async()=>{await post('/api/match/cancel',{});clearInterval(matchPoll);$('#cancelSearch').classList.add('hidden');$('#matchStatus').textContent='Search cancelled.'});
  $('#createRoom').addEventListener('click',async()=>{try{const d=await post('/api/match/room',{});showRoom(d.room);$('#matchStatus').textContent='Share this room code with your opponent.';if(!matchPoll)matchPoll=setInterval(pollMatch,1800)}catch(e){toast(e.message)}});
  $('#joinRoom').addEventListener('click',async()=>{try{const d=await post('/api/match/join',{code:$('#roomCodeInput').value});showRoom(d.room);$('#matchStatus').textContent='Joined room. Choose your stake.';if(!matchPoll)matchPoll=setInterval(pollMatch,1800)}catch(e){toast(e.message)}});
  $('#saveStake').addEventListener('click',async()=>{try{const d=await post('/api/match/stake',{code:activeRoom,cardId:$('#stakeCard').value});showRoom(d.room);toast('Stake selected.')}catch(e){toast(e.message)}});
  $('#readyRoom').addEventListener('click',async()=>{try{const d=await post('/api/match/ready',{code:activeRoom,ready:true});showRoom(d.room)}catch(e){toast(e.message)}});
  $('#sendRoomChat').addEventListener('click',async()=>{try{const d=await post('/api/match/chat',{code:activeRoom,message:$('#roomChatInput').value});$('#roomChatInput').value='';showRoom(d.room)}catch(e){toast(e.message)}});
  $('#settingsButton').addEventListener('click',()=>{ $('#settingsModal').classList.remove('hidden');$('#settingsProfile').innerHTML=`<div class="profile-large" style="${state.user.avatar?`background-image:url('${state.user.avatar}')`:''}">${state.user.avatar?'':esc(state.user.username[0].toUpperCase())}</div><b>${esc(state.user.username)}</b><p>${esc(state.user.bio||'No bio yet.')}</p><small>ENCORE POINTS: ${Number(state.user.encorePoints||0).toLocaleString()}</small>`;$('#bioInput').value=state.user.bio||'';});
  $$('[data-close-settings]').forEach(b=>b.addEventListener('click',()=>$('#settingsModal').classList.add('hidden')));
  $('#showProfile').addEventListener('click',()=>toast(`${state.user.username} · ${state.user.bio||'No bio yet.'}`));
  $('#editBio').addEventListener('click',()=>$('#profileEditor').classList.remove('hidden'));
  $('#editAvatar').addEventListener('click',()=>{$('#profileEditor').classList.remove('hidden');$('#avatarInput').click()});
  $('#saveProfile').addEventListener('click',async()=>{try{let avatar=state.user.avatar||'';const file=$('#avatarInput').files[0];if(file){if(file.size>130000)throw new Error('Image must be 130 KB or smaller.');avatar=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(file)})}const d=await post('/api/profile',{bio:$('#bioInput').value,avatar});state.user=d.user;updateHeader();$('#settingsButton').click();toast('Profile saved to your account.')}catch(e){toast(e.message)}});
  $$('[data-close-match]').forEach(b=>b.addEventListener('click',()=>$('#matchModal').classList.add('hidden')));
  $('#skipGacha').addEventListener('click',()=>{state.skipGacha=true;$('#gachaSummonStatus').textContent='REVEAL SKIPPED';});
  $('#drawOne').addEventListener('click',()=>doGacha(1));$('#drawFive').addEventListener('click',()=>doGacha(5));
  $$('[data-close="modal"]').forEach(btn=>btn.addEventListener('click',closePreview));$('#cardModal').addEventListener('click',e=>{if(e.target.classList.contains('modal-backdrop'))closePreview()});
  document.addEventListener('keydown',e=>{if(e.key==='Escape')closePreview()});
  initialize();
})();
