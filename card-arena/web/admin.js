(() => {
  'use strict';
  const $=s=>document.querySelector(s);
  let catalog=[],selected=null,players=[];
  async function api(url,options={}){
    const headers={...(options.body && typeof options.body==='string'?{'Content-Type':'application/json'}:{}),...(options.headers||{})};
    const r=await fetch(url,{credentials:'same-origin',...options,headers});
    const d=await r.json().catch(()=>({ok:false,error:'Invalid server response'}));
    if(!r.ok||d.ok===false)throw new Error(d.error||`HTTP ${r.status}`);
    return d;
  }
  function toast(s){const el=$('#adminToast');el.textContent=s;el.classList.add('show');clearTimeout(toast.t);toast.t=setTimeout(()=>el.classList.remove('show'),2800)}
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const number=s=>Number(s||0).toLocaleString('en-US');

  function filtered(){
    const q=$('#cardSearch').value.toLowerCase(),cat=$('#categoryFilter').value,tier=$('#tierFilter').value;
    return catalog.filter(c=>(cat==='all'||c.category===cat)&&(tier==='all'||c.tier===tier)&&(`${c.name} ${c.group}`.toLowerCase().includes(q)));
  }
  function artworkName(url){const file=String(url||'').split('/').pop()||'';return file.replace(/\.[^.]+$/,'').replace(/^(jpop|kpop)-/i,'').replace(/-(sr|s|a|b|c|d)$/i,'').replace(/[-_]+/g,' ').replace(/\b\w/g,ch=>ch.toUpperCase())||'Artwork';}
  function renderSelect(){
    const list=filtered();
    $('#grantCard').innerHTML=catalog.map(c=>`<option value="${esc(c.id)}">${esc(c.name)} — ${esc(c.tier)}</option>`).join('');window.ENCORESelects?.refresh($('#grantCard'));
    $('#cardSelect').innerHTML=list.map(c=>`<option value="${esc(c.id)}">${esc(c.name)} — ${esc(c.group)} / ${esc(c.tier)}</option>`).join('');
    if(!list.length){
      selected=null;
      $('#selectedAsset').innerHTML='<div class="asset-placeholder">✧</div><div class="asset-description"><b>No card found</b><small>Try changing your filters.</small></div>';
      return;
    }
    if(!list.some(c=>c.id===selected))selected=list[0].id;
    $('#cardSelect').value=selected;
    window.ENCORESelects?.refresh($('#cardSelect'));
    renderSelected();
  }
  function renderSelected(){
    const c=catalog.find(x=>x.id===selected);if(!c)return;
    $('#selectedAsset').innerHTML=`<img src="${esc(c.image)}?v=${Date.now()}" alt=""><div class="asset-description"><b>${esc(c.name)} · ${esc(c.tier)}</b><small>${esc(c.category)} / ${esc(c.group)}<br>Artwork: ${esc(artworkName(c.image))}<br>Song: ${c.song?esc(c.song):'Not uploaded yet'}</small></div>`;
  }
  async function upload(kind){
    const input=kind==='image'?$('#imageFile'):$('#musicFile'),status=kind==='image'?$('#imageStatus'):$('#musicStatus');
    const file=input.files[0];if(!file){toast('Choose a file first.');return;}if(!selected){toast('Select a card first.');return;}
    status.textContent='Uploading…';
    try{
      const d=await api(`/api/admin/upload?id=${encodeURIComponent(selected)}&kind=${kind}`,{method:'POST',headers:{'X-File-Name':file.name,'Content-Type':file.type||'application/octet-stream'},body:file});
      status.textContent=d.message;
      const data=await api('/api/catalog');catalog=data.cards;renderSelected();toast(d.message);
    }catch(e){status.textContent=e.message;toast(e.message);}
  }

  function renderPlayers(){
    $('#playerRows').innerHTML=players.map(p=>`<tr><td>${esc(p.username)}</td><td>${esc(p.role)}</td><td>${p.cards}</td><td class="coin-cell">${number(p.coins)}</td><td>${p.createdAt?new Date(p.createdAt).toLocaleDateString():'—'}</td></tr>`).join('')||'<tr><td colspan="5">No registered players.</td></tr>';
  }
  function renderCoinPlayers(){
    const current=$('#coinPlayer').value;
    const eligible=players.filter(p=>String(p.role).toLowerCase()!=='admin');
    $('#coinPlayer').innerHTML='<option value="">Select a player</option>'+eligible.map(p=>`<option value="${esc(p.username)}">${esc(p.username)} — ${number(p.coins)} coins</option>`).join('');
    if(eligible.some(p=>p.username===current))$('#coinPlayer').value=current;
    $('#coinConfirm').disabled=!eligible.length;
    window.ENCORESelects?.refresh($('#coinPlayer'));
    updateCoinHint();
  }
  function updateCoinHint(){
    const player=players.find(p=>p.username===$('#coinPlayer').value);
    $('#coinBalanceHint').textContent=player?`Current balance: ${number(player.coins)} Encore Coins`:'Select a player to view the current balance.';
  }

  async function boot(){
    try{
      const [me,cat,summary]=await Promise.all([api('/api/me'),api('/api/catalog'),api('/api/admin/summary')]);
      if(!me.user?.isAdmin){window.location.href='/';return;}
      catalog=cat.cards;players=summary.players||[];
      $('#playerCount').textContent=summary.playerCount;
      $('#cardCount').textContent=summary.cardCount;
      $('#musicCount').textContent=summary.musicCount;
      renderPlayers();renderCoinPlayers();renderSelect();
      $('#grantPlayer').innerHTML='<option value="">Select a player</option>'+players.filter(p=>String(p.role).toLowerCase()!=='admin').map(p=>`<option value="${esc(p.username)}">${esc(p.username)}</option>`).join('');window.ENCORESelects?.refresh($('#grantPlayer'));
    }catch(e){toast(e.message);setTimeout(()=>window.location.href='/',1000);}
  }

  $('#cardSearch').addEventListener('input',renderSelect);
  $('#categoryFilter').addEventListener('change',renderSelect);
  $('#tierFilter').addEventListener('change',renderSelect);
  $('#cardSelect').addEventListener('change',e=>{selected=e.target.value;renderSelected();});
  $('#uploadImage').addEventListener('click',()=>upload('image'));
  $('#uploadMusic').addEventListener('click',()=>upload('music'));
  $('#coinPlayer').addEventListener('change',updateCoinHint);

  $('#coinForm').addEventListener('submit',async e=>{
    e.preventDefault();
    const username=$('#coinPlayer').value;
    const amount=Number($('#coinAmount').value);
    const action=$('#coinAction').value;
    const status=$('#coinStatus');
    if(!username){status.textContent='Pilih player terlebih dahulu.';return;}
    if(!Number.isSafeInteger(amount)||amount<1||amount>1_000_000_000){status.textContent='Jumlah harus bilangan bulat antara 1 dan 1.000.000.000.';return;}
    const button=$('#coinConfirm');button.disabled=true;button.textContent='PROCESSING…';status.textContent='Saving transaction…';
    try{
      const data=await api('/api/admin/coins',{method:'POST',body:JSON.stringify({username,amount,action})});
      const updated=data.player;
      const player=players.find(p=>p.username===updated.username);
      if(player)player.coins=updated.coins;
      renderPlayers();renderCoinPlayers();
      $('#coinPlayer').value=updated.username;window.ENCORESelects?.refresh($('#coinPlayer'));updateCoinHint();
      status.textContent=data.message;toast(data.message);$('#coinAmount').value='';
    }catch(err){status.textContent=err.message;toast(err.message);}
    finally{button.disabled=false;button.textContent='CONFIRM TRANSACTION';}
  });

  $('#cardGrantForm').addEventListener('submit',async e=>{e.preventDefault();const button=$('#cardGrantConfirm'),status=$('#cardGrantStatus');const payload={username:$('#grantPlayer').value,cardId:$('#grantCard').value,amount:Number($('#grantAmount').value),action:$('#grantAction').value};if(!payload.username){status.textContent='Pilih player terlebih dahulu.';return;}if(!Number.isSafeInteger(payload.amount)||payload.amount<1||payload.amount>10000){status.textContent='Jumlah kartu tidak valid.';return;}button.disabled=true;button.textContent='PROCESSING…';try{const d=await api('/api/admin/cards',{method:'POST',body:JSON.stringify(payload)});status.textContent=d.message;toast(d.message);const p=players.find(x=>x.username===payload.username);if(p&&d.player)p.cards=d.player.cards;renderPlayers();}catch(err){status.textContent=err.message;toast(err.message);}finally{button.disabled=false;button.textContent='CONFIRM CARD TRANSACTION';}});

  $('#passwordForm').addEventListener('submit',async e=>{
    e.preventDefault();const status=$('#passwordStatus');status.textContent='Updating…';
    try{
      const d=await api('/api/admin/password',{method:'POST',body:JSON.stringify({newPassword:$('#newAdminPassword').value})});
      status.textContent=d.message;$('#newAdminPassword').value='';toast(d.message);
    }catch(err){status.textContent=err.message;toast(err.message);}
  });
  boot();
})();
