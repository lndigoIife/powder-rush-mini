(() => {
  "use strict";
  const { zones, MountainView } = window.PowderView;
  const $ = id => document.getElementById(id);
  const clamp = (x,lo,hi) => Math.min(hi,Math.max(lo,x));
  const mix = (a,b,t) => a+(b-a)*t;
  const format = seconds => Math.floor(seconds/60)+":"+String(Math.floor(seconds)%60).padStart(2,"0");
  const STORE = "powder-rush-mini-1";
  const query = new URLSearchParams(location.search);
  let webApp, telegram = false;
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const canvas = $("mountain");
  const touches = new Map(), keys = new Set();

  function saved() {
    try { return JSON.parse(localStorage.getItem(STORE)) || {}; }
    catch { return {}; }
  }
  const options = saved();
  const records = options.records && typeof options.records === "object" ? options.records : {};
  const prefs = { level:clamp(Number(options.level)||0,0,zones.length-1), relax:options.relax!==false, sound:options.sound!==false, records };
  function save() { try { localStorage.setItem(STORE,JSON.stringify(prefs)); } catch {} }

  const game = {
    state:"menu", clock:0, speed:0, distance:0, x:0, turnSpeed:0, air:0, vertical:0, inAir:false,
    spinAngle:0, spin:false, buffer:0, recover:0, time:0, count:0, score:0, coins:0, spins:0,
    combo:0, comboTimer:0, notice:0, snap:true, previous:"ride"
  };

  let view;
  function failed(error) {
    document.body.dataset.state="error";
    for (const screen of ["menu","ride","sheets"]) $(screen).hidden=true;
    $("error").hidden=false;
    game.state="error";
    game.snap=true;
    audio.suspend();
    console.warn("Powder Rush renderer:",error);
  }

  const audio = {
    ctx:null, master:null, lastNote:0, note:0,
    start() {
      if(!prefs.sound) return;
      try {
        this.ctx ||= new (window.AudioContext||window.webkitAudioContext)();
        if (!this.master) {
          this.master=this.ctx.createGain();
          this.master.gain.value=.29;
          this.master.connect(this.ctx.destination);
        }
        this.ctx.resume().catch(()=>{});
      } catch {}
    },
    tone(from, to, length, volume=.14, type="sine") {
      if(!prefs.sound || !this.ctx || this.ctx.state!=="running") return;
      const t=this.ctx.currentTime, osc=this.ctx.createOscillator(), amp=this.ctx.createGain();
      osc.type=type;
      osc.frequency.setValueAtTime(from,t);
      osc.frequency.exponentialRampToValueAtTime(to,t+length);
      amp.gain.setValueAtTime(.0001,t);
      amp.gain.exponentialRampToValueAtTime(volume,t+.018);
      amp.gain.exponentialRampToValueAtTime(.0001,t+length);
      osc.connect(amp);amp.connect(this.master);
      osc.start(t);osc.stop(t+length+.02);
    },
    bed() {
      if(!this.ctx || !prefs.sound || this.ctx.state!=="running" || game.clock < this.lastNote) return;
      const notes=[196,293.66,349.23,440,523.25,392,293.66,261.63,174.61,261.63,329.63,392,523.25,440,329.63,261.63];
      const hz=notes[this.note++%notes.length];
      this.tone(hz,hz*.998,1.08,.044);
      if(this.note%4===1) this.tone(hz/2,hz/2,.99,.028);
      this.lastNote=game.clock+(prefs.relax?.59:.38);
    },
    suspend() { if(this.ctx?.state==="running") this.ctx.suspend().catch(()=>{}); }
  };

  function initTelegram() {
    if (telegram) return;
    webApp = window.Telegram?.WebApp;
    telegram = Boolean(webApp && (webApp.platform !== "unknown" || webApp.initData));
    if (!telegram) return;
    const syncInsets=()=> {
      const viewport=window.visualViewport;
      const css=document.documentElement.style, device=webApp.safeAreaInset||{}, content=webApp.contentSafeAreaInset||{};
      for(const [suffix,side] of Object.entries({t:"top",b:"bottom",l:"left",r:"right"})) {
        const requested=Math.max(0,Number(device[side]||0)+Number(content[side]||0));
        css.setProperty("--s"+suffix,"max(env(safe-area-inset-"+side+", 0px), "+requested+"px)");
      }
      if(viewport && viewport.height>0) requestAnimationFrame(resize);
    };
    webApp.ready();
    webApp.expand();
    webApp.setHeaderColor("#11182b");
    webApp.setBackgroundColor("#11182b");
    if (webApp.isVersionAtLeast("7.10")) webApp.setBottomBarColor("#11182b");
    if (webApp.isVersionAtLeast("7.7")) webApp.disableVerticalSwipes();
    if (webApp.isVersionAtLeast("8.0")) {
      $("full").hidden=false;
      $("full").addEventListener("click",()=>webApp.isFullscreen?webApp.exitFullscreen():webApp.requestFullscreen());
      for(const event of ["safeAreaChanged","contentSafeAreaChanged","fullscreenChanged"]) webApp.onEvent(event,syncInsets);
      webApp.onEvent("deactivated",()=>{ if (isPlaying()) pause(); audio.suspend(); });
    }
    webApp.onEvent("viewportChanged",syncInsets);
    webApp.BackButton.onClick(()=>{ if(isPlaying()) pause(); else if(game.state!=="menu") menu(); });
    if (game.state!=="menu") webApp.BackButton.show();
    syncInsets();
  }

  function buzz(kind) {
    if(!telegram || !webApp.isVersionAtLeast("6.1")) return;
    if(kind==="score") webApp.HapticFeedback.selectionChanged();
    if(kind==="bump") webApp.HapticFeedback.impactOccurred("light");
    if(kind==="finish") webApp.HapticFeedback.notificationOccurred("success");
  }
  function resize() { view?.resize(canvas.clientWidth,canvas.clientHeight); }
  function isPlaying() { return game.state==="ride" || game.state==="count"; }
  function screen(state) {
    game.state=state;
    document.body.dataset.state=state;
    $("menu").hidden=state!=="menu";
    $("ride").hidden=!isPlaying();
    $("sheets").hidden=state!=="pause"&&state!=="finish";
    $("paused").hidden=state!=="pause";
    $("finish").hidden=state!=="finish";
    if(telegram) { if(state==="menu") webApp.BackButton.hide(); else webApp.BackButton.show(); }
  }
  function choose(index) {
    if (view.track?.zone!==zones[index]) view.load(index);
    prefs.level=index;
    save();
    const zone=zones[index];
    document.body.dataset.zone=zone.id;
    $("zone-name").textContent=zone.name;
    $("route-detail").textContent=zone.length+" м · "+zone.ramps.length+(zone.ramps.length===5?" трамплинов":" трамплина");

    document.querySelectorAll(".route").forEach((button,i)=>button.setAttribute("aria-pressed",i===index));
    game.snap=true;
  }
  function updateOptions() {
    $("relax").setAttribute("aria-checked",prefs.relax);
    $("mode-label").textContent=prefs.relax?"Релакс":"На время";
    $("mode-hint").textContent=prefs.relax?"Мягкие столкновения и свободный темп":"Больше скорости и комбо за чистые трюки";
    document.querySelectorAll("[data-audio]").forEach(button=>{
      button.setAttribute("aria-pressed",!prefs.sound);
      button.setAttribute("aria-label",prefs.sound?"Выключить звук":"Включить звук");
    });
  }
  function releaseAll() {
    touches.clear(); keys.clear();
    document.querySelectorAll("[data-hold]").forEach(button=>delete button.dataset.lit);
  }
  function start() {
    audio.start();
    releaseAll();
    Object.assign(game,{speed:0,distance:0,x:0,turnSpeed:0,air:0,vertical:0,inAir:false,
      spinAngle:0,spin:false,buffer:0,recover:0,time:0,count:2.55,score:0,coins:0,spins:0,combo:0,comboTimer:0,notice:0,snap:true});
    for(const token of view.track.tokens) { token.taken=false; token.group.visible=true; }
    screen("count"); paint();
    audio.tone(470,520,.19);
  }
  function menu() {
    releaseAll();
    Object.assign(game,{air:0,turnSpeed:0,spinAngle:0,snap:true});
    screen("menu");
  }
  function pause() {
    if(!isPlaying()) return;
    game.previous=game.state;
    releaseAll();
    screen("pause");
    audio.suspend();
  }
  function resume() {
    if(game.state!=="pause") return;
    screen(game.previous);
    audio.start();
  }
  function toast(text, seconds=1.35) {
    $("toast").textContent=text;
    game.notice=seconds;
    $("toast").hidden=false;
  }
  function trick() {
    if(game.state!=="ride") return;
    if(game.inAir && !game.spin) {
      game.spin=true;
      game.spinAngle=.002;
      audio.tone(670,940,.20,.10);
    } else if(!game.inAir) {
      game.buffer=.3;
    }
  }
  function bump(log) {
    if(game.recover>0) return;
    game.recover=prefs.relax?.60:1.04;
    game.speed*=prefs.relax?.81:.51;
    if(!prefs.relax) game.combo=0;
    toast(log?"Бревно!":"Мягче в поворот",1.01);
    audio.tone(143,73,.22,.11,"triangle");
    if(!prefs.relax) buzz("bump");
  }
  function land() {
    if(game.spin) {
      const valid=game.spinAngle>=Math.PI*1.65;
      if(valid || (prefs.relax && game.spinAngle>1.16)) {
        game.combo=(game.comboTimer>0 ? game.combo : 0)+1;
        game.comboTimer=8.5;
        game.spins++;
        const add=(valid?180:100)+Math.max(0,game.combo-1)*40;
        game.score+=add;
        game.speed+=prefs.relax?2.2:3.9;
        toast("+"+add+" · "+(valid?"Чистый 360°":"Мягкая посадка")+(game.combo>1?" ×"+game.combo:""));
        audio.tone(660,1140,.28);
        buzz("score");
      } else {
        bump(false);
        toast("Крути раньше на следующем трамплине");
      }
    }
    game.air=0;game.vertical=0;game.inAir=false;game.spin=false;game.spinAngle=0;
  }
  function finish() {
    const key=zones[prefs.level].id+"-"+(prefs.relax?"chill":"dash");
    const previous=records[key];
    const record=!previous || game.time<previous.time || game.score>previous.score;
    records[key]={time:Math.min(game.time,previous?.time??Infinity),score:Math.max(game.score,previous?.score??0)};
    save();
    $("finish-label").textContent=record?"ЛИЧНЫЙ РЕКОРД":"СПУСК ПРОЙДЕН";
    $("result-time").textContent=format(game.time);
    $("result-score").textContent=game.score;
    $("result-line").textContent="Жетоны "+game.coins+" · Трюки "+game.spins;
    $("next").firstChild.textContent=prefs.level+1===zones.length?"На первую трассу ":"Следующая трасса ";
    releaseAll();
    screen("finish");
    audio.tone(587,988,.60,.19);
    buzz("finish");
  }
  function held(action) {
    return keys.has(action) || [...touches.values()].some(t=>t.action===action);
  }
  function steering() {
    const drag=[...touches.values()].find(t=>t.action==="drag");
    return clamp((held("right")?1:0)-(held("left")?1:0)+(drag?drag.value:0),-1,1);
  }
  function advance(dt) {
    const track=view.track, zone=track.zone, d=game.distance, ice=track.icy(d);
    const turn=steering(), boost=held("boost"), brake=held("brake");
    game.time+=dt;
    game.recover=Math.max(0,game.recover-dt);
    game.buffer=Math.max(0,game.buffer-dt);
    game.comboTimer-=dt;
    game.notice-=dt;
    const rough=Math.abs(game.x)>zone.width-.9;
    let top=(prefs.relax?19.5:24.6)*zone.pace+(boost?9.8:0)+(ice?2.2:0);
    if(rough) top*=prefs.relax?.89:.74;
    if(brake) top*=.46;
    if(game.recover>0) top*=prefs.relax?.94:.75;
    game.speed=mix(game.speed,top,1-Math.exp(-dt*(brake?3.5:boost?1.27:.89)));
    const curve=(track.slope(d+4)-track.slope(d-4));
    const slip=-curve*game.speed*(prefs.relax?.17:ice?.85:.45);
    game.turnSpeed=mix(game.turnSpeed,turn*(5.6+game.speed*.134)+slip,1-Math.exp(-dt*(ice?4.1:7.7)));
    game.x+=game.turnSpeed*dt;
    if(Math.abs(game.x)>zone.width+1) {
      game.x=clamp(game.x,-zone.width-1,zone.width+1);
      if(!prefs.relax) bump(false);
      game.turnSpeed*=.40;
    }
    const next=Math.min(zone.length,d+game.speed*dt);
    const ground=track.y(d,game.x), higher=track.y(next,game.x);
    if(!game.inAir) {
      const launch=track.ramps.some(ramp=>d<ramp+13 && next>=ramp+13);
      if(launch && Math.abs(game.x)<6.0 && game.speed>9.6) {
        game.inAir=true;
        game.air=Math.max(.045,ground-higher);
        game.vertical=4.8+game.speed*.147;
        if(game.buffer>0) trick();
        toast("В воздухе · 360°",1.15);
        audio.tone(320,530,.27,.12);
      }
    } else {
      game.vertical-=17.5*dt;
      game.air+=game.vertical*dt+ground-higher;
      if(game.spin) game.spinAngle=Math.min(Math.PI*2,game.spinAngle+dt*Math.PI*2/(prefs.relax?.59:.77));
      if(game.air<=0) land();
    }
    for(const obstacle of track.obstacles) {
      if(obstacle.d>=d-.3 && obstacle.d<=next+.19 && Math.abs(game.x-obstacle.x)<obstacle.r+.44 && game.air<.66) bump(obstacle.log);
    }
    for(const token of track.tokens) {
      if(token.taken || token.d<d-.48 || token.d>next+.41) continue;
      if(Math.abs(game.x-token.x)>(prefs.relax?1.46:1.12) || game.air>1.57) continue;
      token.taken=true;token.group.visible=false;
      game.coins++;game.score+=25;
      if(game.notice<.3) toast("+25 · Снежный жетон",.84);
      audio.tone(840,1280,.15,.082);
    }
    game.distance=next;
    if(next>=zone.length) finish();
  }
  function paint() {
    $("time").textContent=format(game.time);
    $("score").textContent=game.score;
    $("speed").textContent=Math.round(game.speed*3.6);
    $("progress").style.transform="scaleX("+game.distance/zones[prefs.level].length+")";
    $("toast").hidden=game.notice<=0 || game.state==="count";
    $("count").hidden=game.state!=="count";
    if(game.state==="count") $("count").textContent=Math.ceil(game.count);
    $("spin").dataset.lit=game.inAir&&!game.spin;
  }

  function installControls() {
    const routes=$("routes");
    zones.forEach((zone,index)=>{
      const button=document.createElement("button"), name=document.createElement("b"), detail=document.createElement("small");
      button.type="button";button.className="route";
      button.style.setProperty("--tone",zone.accent);
      name.textContent=zone.card;detail.textContent=zone.hint;
      button.append(name,detail);routes.append(button);
      button.addEventListener("click",()=>choose(index));
    });
    $("relax").addEventListener("click",()=>{prefs.relax=!prefs.relax;save();updateOptions();});
    $("play").addEventListener("click",start);
    $("pause").addEventListener("click",pause);
    $("resume").addEventListener("click",resume);
    $("again").addEventListener("click",start);
    $("next").addEventListener("click",()=>{ choose((prefs.level+1)%zones.length);start(); });
    $("reload").addEventListener("click",()=>location.reload());
    document.querySelectorAll("[data-menu]").forEach(button=>button.addEventListener("click",menu));
    document.querySelectorAll("[data-audio]").forEach(button=>button.addEventListener("click",()=>{
      prefs.sound=!prefs.sound;
      if(prefs.sound) audio.start(); else audio.suspend();
      save();updateOptions();
    }));
    $("spin").addEventListener("pointerdown",event=>{event.preventDefault();trick();});
    $("spin").addEventListener("click",event=>{if(event.detail===0)trick();});
    document.querySelectorAll("[data-hold]").forEach(button=>{
      button.addEventListener("pointerdown",event=>{
        if(!isPlaying() || event.button!==0) return;
        event.preventDefault();
        button.setPointerCapture(event.pointerId);
        button.dataset.lit="true";
        touches.set(event.pointerId,{action:button.dataset.hold});
      });
      const end=event=>{touches.delete(event.pointerId);delete button.dataset.lit;};
      for(const type of ["pointerup","pointercancel","lostpointercapture"]) button.addEventListener(type,end);
    });
    canvas.addEventListener("pointerdown",event=>{
      if(!isPlaying() || event.button!==0 || !event.isPrimary && event.pointerType==="mouse") return;
      canvas.setPointerCapture(event.pointerId);
      touches.set(event.pointerId,{action:"drag",start:event.clientX,value:0});
    });
    canvas.addEventListener("pointermove",event=>{
      const active=touches.get(event.pointerId);
      if(active?.action==="drag") active.value=clamp((event.clientX-active.start)/55,-1,1);
    });
    for(const type of ["pointerup","pointercancel","lostpointercapture"]) canvas.addEventListener(type,event=>touches.delete(event.pointerId));
    const keyboard={ArrowLeft:"left",KeyA:"left",ArrowRight:"right",KeyD:"right",ArrowUp:"boost",KeyW:"boost",ArrowDown:"brake",KeyS:"brake"};
    window.addEventListener("keydown",event=>{
      if(keyboard[event.code] && isPlaying()) { keys.add(keyboard[event.code]);event.preventDefault(); }
      if(event.repeat) return;
      if(event.code==="Escape") { if(isPlaying())pause();else if(game.state==="pause")resume();else menu(); }
      if(event.code==="Enter" && event.target.tagName!=="BUTTON") { if(game.state==="menu"||game.state==="finish")start();else if(game.state==="pause")resume(); }
      if(event.code==="Space" && isPlaying() && event.target.tagName!=="BUTTON") { event.preventDefault();trick(); }
      if(event.code==="KeyR" && game.state!=="menu") start();
    });
    window.addEventListener("keyup",event=>keys.delete(keyboard[event.code]));
    window.addEventListener("blur",()=>{ if(isPlaying()) pause(); });
    document.addEventListener("visibilitychange",()=>{if(document.hidden){if(isPlaying())pause();audio.suspend();}});
    window.addEventListener("resize",resize);
    window.visualViewport?.addEventListener("resize",resize);
    canvas.addEventListener("webglcontextlost",event=>{event.preventDefault();failed("WebGL context lost");});
  }

  let previous=0, lastPaint=0;
  function frame(now) {
    if(game.state==="error") return;
    const dt=previous?clamp((now-previous)/1000,0,.065):.017;
    previous=now;
    game.clock+=dt;
    if(game.state==="count") {
      const last=Math.ceil(game.count);
      game.count-=dt;
      if(game.count<=0) { screen("ride");toast("Поехали!",.87);audio.tone(570,810,.25); }
      else if(last!==Math.ceil(game.count)) audio.tone(470,515,.17);
    } else if(game.state==="ride") {
      const steps=Math.ceil(dt/.019);
      for(let i=0;i<steps && game.state==="ride";i++) advance(dt/steps);
    }
    if(isPlaying() && game.clock-lastPaint>.045) { paint();lastPaint=game.clock; }
    if(isPlaying() || game.state==="finish") audio.bed();
    if (game.state!=="pause" && (!reduceMotion || game.state!=="menu" || game.snap)) view.render(game,dt);
    game.snap=false;
    requestAnimationFrame(frame);
  }

  try {
    view=new MountainView(canvas);
    installControls();
    $("tg-sdk").addEventListener("load",initTelegram,{once:true});
    initTelegram();
    choose(prefs.level);
    updateOptions();
    requestAnimationFrame(frame);
    if(query.has("verify") && /^(localhost|127\.0\.0\.1)$/.test(location.hostname)) {
      window.powderVerify={
        run(index,relax) {
          choose(index);prefs.relax=relax;start();screen("ride");
          let launched=0, ice=false;
          for(let step=0;step<7200 && game.state==="ride";step++) {
            const wasAir=game.inAir;
            ice ||= view.track.icy(game.distance);
            touches.set(1,{action:"drag",value:clamp(-game.x*.55,-1,1)});
            if(game.inAir && game.air>.65 && !game.spin) trick();
            advance(1/60);
            if(!wasAir && game.inAir) launched++;
          }
          return {state:game.state,distance:game.distance,score:game.score,spins:game.spins,coins:game.coins,launched,ice};
        }
      };
    }
  } catch(error) { failed(error); }
})();