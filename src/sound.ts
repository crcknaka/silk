import {PI,abs,exp,max,min,mix,sat,sin} from './base'
// Every sound is made on the fly from filtered noise and a few partials: no files to
// load. Short sounds are built from small grains, so no two of them are the same.
type Loop={gain:GainNode;filter:BiquadFilterNode;level:number}
const rand=(a:number,b:number)=>a+(b-a)*Math.random()
export type Scene={tool:number;grab:boolean;speed:number;power:number;heat:number;pan:number;wet:number}
export class Sound{
 ctx:BaseAudioContext|null=null;on=true
 private out!:GainNode;private room!:GainNode;private white!:AudioBuffer
 private loops:Record<string,Loop>={};private motor:OscillatorNode[]=[]
 private last:Record<string,number>={};private drip=0;private tick=0;private hiss=0;private used=0;private pan!:StereoPannerNode
 // Browsers allow audio only after a gesture: call from a press.
 wake(){
  if(!this.on)return
  if(!this.ctx){
   const Kind=globalThis.AudioContext??(globalThis as any).webkitAudioContext
   if(!Kind)return
   try{this.open(new Kind({latencyHint:'interactive'}))}catch{return}
  }
  const c=this.ctx as AudioContext
  this.used=c.currentTime
  if(c.state==='suspended')c.resume?.().catch(()=>{})
 }
 open(ctx:BaseAudioContext){
  this.ctx=ctx
  const limit=ctx.createDynamicsCompressor()
  limit.threshold.value=-14;limit.ratio.value=8;limit.attack.value=.002;limit.release.value=.12
  this.out=ctx.createGain();this.out.gain.value=1.55;this.pan=ctx.createStereoPanner()
  this.out.connect(this.pan).connect(limit).connect(ctx.destination)
  const rate=ctx.sampleRate
  this.white=ctx.createBuffer(1,rate*2,rate)
  const w=this.white.getChannelData(0);for(let i=0;i<w.length;i++)w[i]=Math.random()*2-1
  // A small, close room: 0.35 s of darkening noise.
  const ir=ctx.createBuffer(2,rate*.35|0,rate)
  for(let c=0;c<2;c++){
   const d=ir.getChannelData(c);let low=0
   for(let i=0;i<d.length;i++){const t=i/d.length;low+=(Math.random()*2-1-low)*mix(.8,.12,t);d[i]=low*exp(-6.5*t)*(t<.02?t*50:1)}
  }
  const verb=ctx.createConvolver();verb.buffer=ir
  this.room=ctx.createGain();this.room.gain.value=.5;this.room.connect(verb).connect(this.out)
  this.loop('spray','highpass',3400,.4);this.loop('mist','bandpass',6800,.6)
  this.loop('air','lowpass',900,.3);this.loop('rush','bandpass',2300,.7);this.loop('swish','bandpass',1900,.8)
  this.loop('wind','bandpass',430,.9);this.loop('slick','bandpass',950,1.4);this.loop('steam','highpass',5200,.5)
  // The motor of the dryer: two detuned tones behind the air.
  const hum=ctx.createGain(),soft=ctx.createBiquadFilter();hum.gain.value=0;soft.type='lowpass';soft.frequency.value=520
  for(const f of [118,237.2]){const o=ctx.createOscillator();o.type='sawtooth';o.frequency.value=f;o.connect(soft);o.start();this.motor.push(o)}
  soft.connect(hum).connect(this.out);this.loops.hum={gain:hum,filter:soft,level:0}
 }
 private loop(name:string,type:BiquadFilterType,f:number,q:number){
  const c=this.ctx!,s=c.createBufferSource(),filter=c.createBiquadFilter(),gain=c.createGain()
  s.buffer=this.white;s.loop=true;s.playbackRate.value=rand(.94,1.06)
  filter.type=type;filter.frequency.value=f;filter.Q.value=q;gain.gain.value=0
  s.connect(filter).connect(gain);gain.connect(this.out);s.start(0,Math.random()*1.5)
  this.loops[name]={gain,filter,level:0}
 }
 private set(name:string,level:number,time=.05,f=0){
  const l=this.loops[name],t=this.ctx!.currentTime
  if(abs(l.level-level)>.0004){l.level=level;l.gain.gain.setTargetAtTime(level,t,time)}
  if(f)l.filter.frequency.setTargetAtTime(f,t,.06)
 }
 // One grain of noise through a band: attack, then an exponential fall.
 private grain(at:number,length:number,f:number,q:number,level:number,room=.25,to=f,attack=.0012){
  const c=this.ctx!,s=c.createBufferSource(),b=c.createBiquadFilter(),g=c.createGain()
  s.buffer=this.white;b.type='bandpass';b.frequency.setValueAtTime(f,at);b.Q.value=q
  if(to!==f)b.frequency.exponentialRampToValueAtTime(to,at+length)
  g.gain.setValueAtTime(0,at);g.gain.linearRampToValueAtTime(level,at+attack);g.gain.exponentialRampToValueAtTime(level*.001,at+attack+length)
  s.connect(b).connect(g);this.send(g,room);s.start(at,Math.random()*1.8,length+attack+.02)
 }
 private tone(at:number,length:number,f:number,level:number,room=.3,to=f,attack=.001){
  const c=this.ctx!,o=c.createOscillator(),g=c.createGain()
  o.frequency.setValueAtTime(f,at);if(to!==f)o.frequency.exponentialRampToValueAtTime(to,at+length*.7)
  g.gain.setValueAtTime(0,at);g.gain.linearRampToValueAtTime(level,at+attack);g.gain.exponentialRampToValueAtTime(level*.001,at+attack+length)
  o.connect(g);this.send(g,room);o.start(at);o.stop(at+attack+length+.02)
 }
 private send(g:GainNode,room:number){
  g.connect(this.out)
  if(room){const r=this.ctx!.createGain();r.gain.value=room;g.connect(r).connect(this.room)}
 }
 private ready(name:string,gap:number){
  if(!this.on||!this.ctx)return 0
  const t=this.ctx.currentTime+.004
  if(t-(this.last[name]??-9)<gap)return 0
  this.last[name]=this.used=t;return t
 }
 // Blades slide, hair crunches between them, the blades meet. amount 0 is a snip in the air.
 snip(amount:number){
  const t=this.ready('snip',.125);if(!t)return false
  const p=rand(.93,1.08),close=rand(.058,.078)
  this.grain(t,.05,3300*p,1.1,.16,.2,7200*p,.02)
  if(amount>0)for(let i=0,n=5+Math.round(11*sat(amount));i<n;i++){
   const u=Math.random();this.grain(t+.012+close*.95*u,rand(.004,.012),rand(1500,4300),rand(1,2.4),rand(.3,.72)*(.5+.5*u),.18)
  }
  const end=t+close
  this.grain(end,.016,5200*p,.9,.46,.5)
  for(const [f,d,l] of [[2870,.05,.05],[4310,.075,.045],[6740,.05,.03],[9150,.03,.018]])this.tone(end,d*rand(.8,1.3),f*p,l,.6)
  this.tone(end,.035,235*p,.12,.15,150)
  // The lock lands softly.
  if(amount>0)this.grain(t+rand(.42,.55),.22,900,.5,.035*sat(.4+amount),.4,500,.06)
  return true
 }
 clip(open:boolean){
  const t=this.ready('clip',.05);if(!t)return
  const p=open?.86:1
  this.grain(t,.006,2600*p,1.2,.4,.4);this.tone(t,.03,1650*p,.07,.5)
  this.grain(t+.052,.01,3900*p,1,.55,.5);this.tone(t+.052,.06,2480*p,.08,.6);this.tone(t+.052,.04,310*p,.16,.2,220)
 }
 // The trigger of the sprayer, and the last drops after it.
 pump(){
  const t=this.ready('pump',.09);if(!t)return
  this.grain(t,.012,1100,1.5,.34,.3);this.tone(t,.03,420,.1,.2,260);this.hiss=1
 }
 grabHair(){const t=this.ready('grab',.12);if(t)for(let i=0;i<7;i++)this.grain(t+i*.011+rand(0,.008),.03,rand(1700,3600),.9,rand(.03,.075),.2)}
 release(speed:number){const t=this.ready('release',.15);if(t&&speed>2)this.grain(t,.24,520,.8,.03+.05*sat(speed/14),.3,1500,.07)}
 // The iron closes on a lock: a light plastic clack.
 clamp(){
  const t=this.ready('clamp',.08);if(!t)return
  this.grain(t,.008,1900,1.3,.3,.35);this.tone(t,.04,880,.05,.3,640);this.grain(t+.035,.01,2900,1.1,.22,.4)
 }
 tap(){const t=this.ready('tap',.04);if(t){this.tone(t,.05,620,.05,.3,480);this.grain(t,.006,2400,1,.07,.3)}}
 drop(level=1){
  const t=this.ready('drop',0);if(!t)return
  const f=rand(480,1250);this.tone(t,rand(.028,.07),f,rand(.02,.06)*level,.75,f*rand(1.5,2.3),.002)
 }
 // Continuous tools, once per frame. Loops that are not in use are silent.
 update(s:Scene,dt:number){
  const c=this.ctx;if(!c)return
  const live=this.on&&s.grab,v=sat(s.speed/9),now=c.currentTime
  if(live)this.used=now
  this.pan.pan.setTargetAtTime(sat(s.pan,-1,1)*.45,now,.05)
  const spray=live&&s.tool===5,dry=live&&s.tool===6,comb=live&&s.tool===1,wind=live&&s.tool===2,dye=live&&s.tool===9,hold=live&&s.tool===0,iron=live&&s.tool===10
  this.hiss=spray?max(0,this.hiss-dt*3.5):0
  const pulse=1+.16*sin(now*2*PI*5.3)+.1*sin(now*2*PI*8.1+1)
  this.set('spray',spray?(.058+.05*this.hiss)*pulse:0,spray?.025:.06,3400+900*v)
  this.set('mist',spray?.06*pulse:0,spray?.03:.09)
  this.set('air',dry?.17+.13*s.power:0,dry?.16:.22,650+700*s.power)
  this.set('rush',dry?.028+.045*s.power:0,dry?.2:.2,1900+900*s.heat+500*v)
  this.set('hum',dry?.018+.018*s.power:0,dry?.22:.3)
  for(const [i,o] of this.motor.entries())o.frequency.setTargetAtTime((i?237.2:118)*(dry?.84+.22*s.power:.5),now,dry?.18:.35)
  this.set('swish',comb?.042*v:hold?.022*v:0,.04,1500+1500*v)
  this.set('wind',wind?.20+.16*v:0,wind?.2:.35,330+420*v+90*sin(now*1.7))
  this.set('slick',dye?.05+.10*v:0,.05,800+700*v)
  // Hot iron on the hair: a soft hiss, louder on wet hair, and small crackles.
  this.set('steam',iron?(.018+.05*s.wet)*(1+.2*sin(now*2*PI*3.1)):0,iron?.08:.25,4800+1600*s.wet)
  if(iron&&Math.random()<dt*(6+30*s.wet))this.grain(now,rand(.003,.008),rand(3000,7000),2,rand(.03,.09)*(.5+s.wet),.2)
  // Drops on wet hair while the sprayer works, and a few after it.
  if(spray)this.drip=min(1,this.drip+dt*1.5);else this.drip=max(0,this.drip-dt*.8)
  if(this.on&&this.drip>.02&&Math.random()<dt*(spray?15:9)*this.drip)this.drop(spray?1:.7)
  // Teeth of the comb tick at the rate they pass over the strands.
  if(comb&&v>.02){
   this.tick+=dt*(14+46*v)
   while(this.tick>1){this.tick--;this.grain(now+Math.random()*dt,rand(.004,.009),rand(2300,5200)*(1-.25*s.wet),2.4,rand(.12,.34)*(.4+.6*v),.2)}
  }
  if(dye&&v>.03&&Math.random()<dt*22*v)this.grain(now,rand(.015,.035),rand(500,1300),3,rand(.04,.11),.25,rand(900,2000))
  const real=c as AudioContext
  if(now-this.used>3&&real.state==='running'&&real.suspend)real.suspend().catch(()=>{})
 }
 toggle(on:boolean){this.on=on;if(!on&&this.ctx)for(const n of Object.keys(this.loops))this.set(n,0,.03)}
}
