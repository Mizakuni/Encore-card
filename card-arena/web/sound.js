(() => {
  'use strict';
  let context=null, master=null, enabled=true;

  function setup() {
    if (context) return context;
    const AudioContextClass=window.AudioContext||window.webkitAudioContext;
    if (!AudioContextClass) return null;
    context=new AudioContextClass();
    master=context.createGain();
    master.gain.value=enabled?0.58:0;
    master.connect(context.destination);
    return context;
  }
  function unlock() {
    const ctx=setup();
    if (ctx?.state==='suspended') ctx.resume().catch(()=>{});
  }
  function voice(freq, endFreq, duration, volume, type='sine', delay=0, options={}) {
    const ctx=setup();if(!ctx||!master||!enabled)return;
    const start=ctx.currentTime+delay;
    const osc=ctx.createOscillator(),amp=ctx.createGain();
    const filter=ctx.createBiquadFilter();
    osc.type=type;
    osc.frequency.setValueAtTime(Math.max(1,freq),start);
    if(endFreq && endFreq!==freq)osc.frequency.exponentialRampToValueAtTime(Math.max(1,endFreq),start+duration);
    filter.type=options.filterType||'lowpass';
    filter.frequency.setValueAtTime(options.cutoff||4200,start);
    amp.gain.setValueAtTime(.0001,start);
    amp.gain.exponentialRampToValueAtTime(Math.max(.0002,volume),start+.018);
    amp.gain.exponentialRampToValueAtTime(.0001,start+duration);
    osc.connect(filter);filter.connect(amp);amp.connect(master);
    osc.start(start);osc.stop(start+duration+.035);
  }
  function noise(duration, volume, delay=0, cutoff=2600, type='bandpass') {
    const ctx=setup();if(!ctx||!master||!enabled)return;
    const length=Math.max(1,Math.floor(ctx.sampleRate*duration));
    const buffer=ctx.createBuffer(1,length,ctx.sampleRate);
    const data=buffer.getChannelData(0);
    for(let i=0;i<length;i++)data[i]=(Math.random()*2-1)*(1-i/length);
    const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),amp=ctx.createGain();
    const start=ctx.currentTime+delay;
    source.buffer=buffer;filter.type=type;filter.frequency.setValueAtTime(cutoff,start);
    amp.gain.setValueAtTime(.0001,start);
    amp.gain.exponentialRampToValueAtTime(Math.max(.0002,volume),start+.025);
    amp.gain.exponentialRampToValueAtTime(.0001,start+duration);
    source.connect(filter);filter.connect(amp);amp.connect(master);
    source.start(start);source.stop(start+duration+.02);
  }
  function play(name) {
    unlock();
    if(!enabled)return;
    switch(name) {
      case 'suspense':
        voice(58,92,.95,.12,'sine',0,{cutoff:240});
        voice(110,165,.72,.065,'triangle',.18,{cutoff:700});
        voice(164,246,.62,.045,'sine',.48,{cutoff:1200});
        noise(.9,.025,.08,900,'lowpass');
        break;
      case 'reveal':
        noise(.32,.055,0,3400,'highpass');
        voice(520,880,.38,.055,'triangle',.03,{cutoff:3500});
        voice(780,1175,.48,.035,'sine',.12,{cutoff:5000});
        break;
      case 'win':
        voice(130,92,.42,.13,'sine',0,{cutoff:420});
        [[523,.00],[659,.08],[784,.16],[1046,.28],[1318,.39]].forEach(([f,d],i)=>voice(f,f*1.005,.72,.045-i*.004,'triangle',d,{cutoff:5600}));
        noise(.7,.035,.25,6500,'highpass');
        break;
      case 'loss':
        voice(196,72,.82,.11,'sawtooth',0,{cutoff:520});
        voice(294,110,.7,.055,'sine',.12,{cutoff:900});
        noise(.38,.025,.04,700,'lowpass');
        break;
      case 'draw':
        voice(440,440,.35,.045,'sine',0);
        voice(554,554,.38,.04,'triangle',.16);
        voice(659,659,.42,.035,'sine',.32);
        break;
      case 'gacha':
        noise(.65,.045,0,5200,'highpass');
        [[392,0],[523,.11],[659,.22],[784,.33],[1046,.46],[1568,.62]].forEach(([f,d],i)=>voice(f,f*1.012,.58,.038-i*.003,'triangle',d,{cutoff:6200}));
        voice(98,49,.8,.09,'sine',.05,{cutoff:260});
        break;
      case 'tap':
        voice(660,880,.12,.025,'sine');
        break;
    }
  }
  function toggle() {
    enabled=!enabled;
    if(master)master.gain.setTargetAtTime(enabled ? 0.58 : 0,context.currentTime,.035);
    if(enabled)unlock();
    return enabled;
  }
  window.ENCORESound={play,unlock,toggle,enabled:()=>enabled};
})();
