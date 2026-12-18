(() => {
  "use strict";
  const T = window.THREE;
  const TAU = Math.PI * 2;
  const zones = [
    { id:"dawn", name:"Розовый перевал", card:"Перевал", hint:"Утро", length:640, width:10, curve:16, wave:62, grade:.125,
      sky:0xd19fc3, far:0xf7cdd5, snow:0xf3e7f2, road:0x9ca5c5, ice:0x9fe5ee, trees:0x527394, rock:0x746e8f, light:0xffe6d9, sun:0xffedb5, flags:0xfd7b88, accent:"#d8ff7c",
      ramps:[125,285,470], iceZones:[[162,209],[357,409]], obstacles:12, pace:1 },
    { id:"ridge", name:"Ледяное ущелье", card:"Ущелье", hint:"День", length:830, width:8, curve:22, wave:55, grade:.169,
      sky:0x85b8df, far:0xbfe5fb, snow:0xe9f8ff, road:0xa8cadd, ice:0x62d0e7, trees:0x2d687e, rock:0x506f99, light:0xe1f2ff, sun:0xfff1cc, flags:0xffa771, accent:"#fbe78a",
      ramps:[95,256,413,637], iceZones:[[122,190],[286,350],[490,554],[693,755]], obstacles:20, pace:1.13 },
    { id:"aurora", name:"Северное сияние", card:"Сияние", hint:"Ночь", length:955, width:8.8, curve:26, wave:53, grade:.155,
      sky:0x253555, far:0x6683a5, snow:0xc8d7f0, road:0x838fbf, ice:0x62bbc9, trees:0x275873, rock:0x4f597f, light:0xa9d0ff, sun:0xc5f8ee, flags:0xc6ff7f, accent:"#aafae0",
      ramps:[111,267,432,610,794], iceZones:[[157,216],[333,386],[496,558],[664,738],[853,902]], obstacles:24, pace:1.24 }
  ];

  function seeded(seed) {
    return () => {
      seed = Math.imul(1664525, seed) + 1013904223 | 0;
      return (seed >>> 0) / 4294967296;
    };
  }
  const between = (rng, a, b) => a + (b - a) * rng();
  const mat = color => new T.MeshStandardMaterial({ color, roughness: .88 });
  const matrix = new T.Matrix4(), position = new T.Vector3(), rotation = new T.Quaternion(), scales = new T.Vector3();
  const up = new T.Vector3(0, 1, 0);
  function instance(mesh, index, x, y, z, sx, sy, sz, angle=0) {
    position.set(x, y, z);
    rotation.setFromAxisAngle(up, angle);
    scales.set(sx, sy, sz);
    matrix.compose(position, rotation, scales);
    mesh.setMatrixAt(index, matrix);
  }
  function shape(geo, material, parent, x, y, z, sx=1, sy=1, sz=1) {
    const mesh = new T.Mesh(geo, material);
    mesh.position.set(x,y,z);
    mesh.scale.set(sx,sy,sz);
    parent.add(mesh);
    return mesh;
  }
  function disposeTree(root) {
    const geometry = new Set(), materials = new Set();
    root.traverse(node => {
      if (node.geometry) geometry.add(node.geometry);
      if (node.material) materials.add(node.material);
      if (node.isInstancedMesh) node.dispose();
    });
    geometry.forEach(item => item.dispose());
    materials.forEach(item => item.dispose());
  }

  class Track {
    constructor(zone, index, detail) {
      this.zone = zone;
      this.root = new T.Group();
      this.ramps = zone.ramps;
      this.iceZones = zone.iceZones;
      this.obstacles = [];
      this.tokens = [];
      this.rng = seeded(index * 9871 + 8463);
      this.makeTerrain();
      this.makeMountains();
      this.makeForest(detail);
      this.makeItems();
    }
    center(d) { return this.zone.curve * (Math.sin(d / this.zone.wave) + .28 * Math.sin(d / 29)); }
    slope(d) { return this.zone.curve * (Math.cos(d / this.zone.wave) / this.zone.wave + .28 * Math.cos(d / 29) / 29); }
    height(d) { return -d * this.zone.grade + 2.8 * Math.sin(d / 40) + .8 * Math.sin(d / 13); }
    lift(d) {
      for (const ramp of this.ramps) {
        const at = d - ramp;
        if (at >= 0 && at <= 13) return 2.45 * (at / 13) ** 1.7;
        if (at > 13 && at < 20) return (20 - at) * .35;
      }
      return 0;
    }
    icy(d) { return this.iceZones.some(([from,to]) => from <= d && d <= to); }
    x(d, offset=0) { return this.center(d) + offset; }
    y(d, offset=0) {
      const wall = Math.max(0, Math.abs(offset) - this.zone.width);
      const bank = Math.min(1, wall / 12) * (1.7 + 1.18 * Math.sin(d / 24 + offset / 7));
      return this.height(d) + bank + this.lift(d) * (1 - T.MathUtils.smoothstep(Math.abs(offset), 4, 6));
    }
    makeTerrain() {
      const rows = [], xyz = [], rgb = [], indices = [];
      const width = this.zone.width;
      const columns = [-150,-105,-68,-45,-27,-18,-12,-width-1,-width,-width+.7,-5.7,-3.9,-2,0,2,3.9,5.7,width-.7,width,width+1,12,18,27,45,68,105,150];
      const snow = new T.Color(this.zone.snow), road = new T.Color(this.zone.road), ice = new T.Color(this.zone.ice);
      const color = new T.Color();
      for (let d=-34; d<=this.zone.length+94; d+=2) rows.push(d);
      for (let row=0; row<rows.length; row++) {
        const d = rows[row];
        for (let col=0; col<columns.length; col++) {
          const offset = columns[col];
          const inRoad = 1 - T.MathUtils.smoothstep(Math.abs(offset), width-.95, width+.35);
          const surface = this.icy(d) ? ice : road;
          color.copy(snow).lerp(surface, inRoad * .92);
          const pattern = Math.sin(offset * 1.2 + d * .31) * Math.sin(offset / 3 - d / 7);
          color.multiplyScalar(.94 + pattern * .066 + this.rng() * .047);
          xyz.push(this.x(d,offset), this.y(d,offset), -d);
          rgb.push(color.r,color.g,color.b);
          if (row === rows.length-1 || col === columns.length-1) continue;
          const i = row * columns.length + col, j = i + columns.length;
          indices.push(i,i+1,j, i+1,j+1,j);
        }
      }
      const geometry = new T.BufferGeometry();
      geometry.setAttribute("position",new T.Float32BufferAttribute(xyz,3));
      geometry.setAttribute("color",new T.Float32BufferAttribute(rgb,3));
      geometry.setIndex(indices);
      geometry.computeVertexNormals();
      shape(geometry,new T.MeshStandardMaterial({vertexColors:true,roughness:.89}),this.root,0,0,0);
    }
    makeMountains() {
      const rng = this.rng, zone = this.zone, peaks = 60;
      const stone = new T.InstancedMesh(new T.ConeGeometry(1,1,6), mat(zone.rock), peaks);
      const snow = new T.InstancedMesh(new T.ConeGeometry(1,1,6), mat(zone.snow), peaks);
      const facet = new T.Color();
      for (let i=0;i<peaks;i++) {
        const vista = i >= 49;
        const d = vista ? between(rng,-160,-73) : -103 + Math.floor(i / 4) * 107 + between(rng,-28,28);
        const side = i % 2 ? 1 : -1;
        const x = vista ? (i-54)*13 : this.x(d, side * between(rng, 64,198)), base = this.height(d) - 13;
        const radius = between(rng,24,64), h = vista ? between(rng,18,53) : between(rng,31,104), yaw = rng() * TAU;
        instance(stone,i,x,base+h*.5,-d,radius,h,radius*.92,yaw);
        instance(snow,i,x,base+h*.784,-d,radius*.455,h*.464,radius*.423,yaw);
        facet.setScalar(between(rng,.68,1));
        stone.setColorAt(i,facet);
      }
      this.root.add(stone,snow);
      if (zone.id === "aurora") this.makeAurora();
    }
    makeAurora() {
      const colors = [0x62e6bb,0x71a1fc,0x93dfff];
      for (let layer=0;layer<3;layer++) {
        const points = [], indices = [], vertexColors = [], color = new T.Color(colors[layer]);
        for (let i=0;i<=65;i++) {
          const x = (i-32) * 12, z = -272 + layer * 50 + 68*Math.sin(i/9+layer), y = 55 + layer * 8 + Math.sin(i/8+layer)*13;
          points.push(x,y,z, x,y+17+Math.sin(i/3)*8,z);
          vertexColors.push(color.r,color.g,color.b, 0,0,0);
          if (i<65) indices.push(i*2,i*2+1,i*2+2, i*2+1,i*2+3,i*2+2);
        }
        const geo = new T.BufferGeometry();
        geo.setAttribute("position",new T.Float32BufferAttribute(points,3));
        geo.setAttribute("color",new T.Float32BufferAttribute(vertexColors,3));
        geo.setIndex(indices);
        shape(geo,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,transparent:true,opacity:.43,blending:T.AdditiveBlending,depthWrite:false}),this.root,0,0,0);
      }
    }
    makeForest(detail) {
      const rng = this.rng, trees = [];
      for (let d=-26;d<this.zone.length+66;d+=detail?7:10) {
        for (const side of [-1,1]) {
          trees.push([d+between(rng,-2,2),side*between(rng,this.zone.width+2,this.zone.width+8),between(rng,3.6,8.6)]);
          if (Math.round(d) % 4 < 2) trees.push([d+3,side*between(rng,20,47),between(rng,5.8,11.8)]);
        }
      }
      const green = new T.InstancedMesh(new T.ConeGeometry(1,1,7),mat(this.zone.trees),trees.length*3);
      const cap = new T.InstancedMesh(new T.ConeGeometry(1,1,7),mat(this.zone.snow),trees.length*3);
      const trunks = new T.InstancedMesh(new T.CylinderGeometry(.70,1,1,5),mat(0x584758),trees.length);
      const color = new T.Color();
      trees.forEach(([d,offset,h],i) => {
        const x = this.x(d,offset), y = this.y(d,offset), yaw = rng()*TAU;
        instance(trunks,i,x,y+.48,-d,h*.058,1.3,h*.058,yaw);
        for (let level=0;level<3;level++) {
          const k = i*3+level, radius=h*(.25-level*.048), at = y+h*(.33+.21*level);
          instance(green,k,x,at,-d,radius,h*.51,radius,yaw);
          instance(cap,k,x,at+h*.067,-d,radius*.84,h*.4,radius*.84,yaw);
          green.setColorAt(k,color.setScalar(.68+level*.14+rng()*.16));
        }
      });
      this.root.add(trunks,green,cap);
    }
    makeItems() {
      const {zone,rng,root} = this, gold = mat(0xffcc66), inset = mat(0xfff3bb), flag = mat(zone.flags), dark = mat(0x273b53), rock = mat(zone.rock), snow = mat(zone.snow);
      const cube = new T.BoxGeometry(), stone = new T.DodecahedronGeometry(1), medallion = new T.CylinderGeometry(.31,.31,.095,9);
      const postCount = (Math.floor((zone.length-10)/24)+1)*2;
      const posts = new T.InstancedMesh(cube,dark,postCount);
      const pennants = new T.InstancedMesh(cube,flag,postCount);
      let flagIndex = 0;
      for (let d=10;d<=zone.length;d+=24) {
        for (const side of [-1,1]) {
          const offset = (zone.width+.3) * side, x=this.x(d,offset), y=this.y(d,offset);
          instance(posts,flagIndex,x,y+.72,-d,.09,1.62,.09);
          instance(pennants,flagIndex,x-side*.21,y+1.30,-d,.50,.30,.055,.17);
          flagIndex++;
        }
      }
      root.add(posts,pennants);
      const ramps = new T.InstancedMesh(cube,mat(0xc9fafe),this.ramps.length*12);
      let stripe = 0;
      for (const ramp of this.ramps) {
        for (let i=0;i<12;i++) {
          const d = ramp+9.3+(i%2)*.65, x = (Math.floor(i/2)-2.5)*1.14;
          instance(ramps,stripe++,this.x(d,x),this.y(d,x)+.04,-d,.90,.05,.22);
        }
      }
      root.add(ramps);
      for (let i=0;i<zone.obstacles;i++) {
        const d = 48 + (zone.length-84)*(i+.2)/zone.obstacles + between(rng,-4,4);
        if (this.ramps.some(ramp => d > ramp-11 && d < ramp+37)) continue;
        const x = i%6===4 ? between(rng,-1.2,1.2) : (i%2 ? -1 : 1)*between(rng,2.4,zone.width*.77);
        const size = between(rng,.87,1.43), log = i%4===2, y=this.y(d,x);
        if (log) {
          const body = shape(new T.CylinderGeometry(.38,.43,3.35,8),mat(0x67465d),root,this.x(d,x),y+.38,-d);
          body.rotation.z = Math.PI*.5; body.rotation.y=.27;
          const top = shape(stone,snow,root,this.x(d,x),y+.73,-d,1.68,.22,.33);
          top.rotation.y=.27;
        } else {
          const body = shape(stone,rock,root,this.x(d,x),y+.32*size,-d,size,.71*size,.84*size);
          body.rotation.y = rng()*TAU;
          shape(stone,snow,root,this.x(d,x),y+.81*size,-d,size*.84,size*.31,size*.70);
        }
        this.obstacles.push({d,x,r:log?1.63:size*.91,log});
      }
      const batches = Math.floor(zone.length/67);
      for (let row=0;row<batches;row++) {
        for (let i=0;i<5;i++) {
          const d=23+67*row+i*3, x=Math.sin(row*1.93)*4.2+(i-2)*.18;
          const group = new T.Group();
          group.position.set(this.x(d,x),this.y(d,x)+.78,-d);
          shape(medallion,gold,group,0,0,0).rotation.x=Math.PI/2;
          const engraving = shape(medallion,inset,group,0,0,.053,.68,.18,.68);
          engraving.rotation.x=Math.PI/2;
          root.add(group);
          this.tokens.push({d,x,group,taken:false});
        }
      }
      const gateY = this.y(zone.length), gateX = this.x(zone.length), z=-zone.length;
      for (const side of [-1,1]) shape(cube,flag,root,gateX+side*zone.width*.84,gateY+2.3,z,.43,4.6,.43);
      for (let row=0;row<2;row++) {
        for (let col=0;col<14;col++) {
          shape(cube,(row+col)%2?dark:snow,root,gateX+(col-6.5)*.84,gateY+4.16+row*.36,z,.84,.36,.25);
        }
      }
    }
  }

  function makeRider() {
    const root=new T.Group(), pivot=new T.Group(), actor=new T.Group();
    root.add(pivot); pivot.add(actor);
    const navy=mat(0x152340), white=mat(0xfff1db), yellow=mat(0xffbd3d), pink=mat(0xff6b91), ink=mat(0x11192c), mint=mat(0x79f6cf);
    const hot=mat(0xfa425e), red=mat(0xaa2556), grey=mat(0x293d5d);
    const globe=new T.SphereGeometry(.5,24,16);
    const blob=(color,x,y,z,sx,sy,sz,parent=actor) => shape(globe,color,parent,x,y,z,sx,sy,sz);
    const tube = shape(new T.TorusGeometry(.8,.218,14,44),hot,actor,0,.28,0);
    tube.rotation.x=-Math.PI*.5;
    blob(red,0,.19,0,1.64,.26,1.64);
    blob(ink,0,.32,0,1.29,.17,1.29);
    for(let i=0;i<10;i++) {
      const a=i/10*TAU;
      const seam=blob(i%2?pink:white,Math.sin(a)*.85,.472,Math.cos(a)*.85,.036,.03,.20);
      seam.rotation.y=a;
    }
    blob(navy,0,.88,.04,1.17,1.11,1.12);
    blob(white,0,.83,-.417,.8,.69,.34);
    blob(navy,0,1.44,-.13,1.04,.98,1);
    blob(grey,0,1.27,-.02,.92,.19,.88);
    blob(mint,0,1.18,-.034,.93,.16,.88);
    for(const side of [-1,1]) {
      blob(white,side*.205,1.43,-.54,.50,.55,.24);
      blob(ink,side*.211,1.46,-.65,.116,.16,.065);
      blob(white,side*.211-.014,1.49,-.678,.036,.042,.022);
      blob(pink,side*.324,1.335,-.627,.115,.057,.032);
      blob(yellow,side*.219,.45,-.58,.3,.14,.49).rotation.y=side*.19;
      blob(navy,side*.52,.90,.02,.28,.66,.33).rotation.z=side*.46;
      blob(ink,side*.87,.481,.105,.11,.09,.38);
    }
    blob(yellow,0,1.334,-.72,.34,.134,.3);
    blob(navy,.074,1.94,-.073,.16,.25,.19).rotation.z=-.37;
    const scarf=new T.Group();
    scarf.position.set(.32,1.18,.24);
    actor.add(scarf);
    blob(mint,.14,0,.34,.20,.045,.78,scarf).rotation.y=.34;
    blob(mint,.24,-.06,.23,.15,.035,.61,scarf).rotation.y=.64;
    return {root,pivot,actor,scarf};
  }

  class MountainView {
    constructor(canvas) {
      this.renderer = new T.WebGLRenderer({canvas,antialias:false,powerPreference:"high-performance",alpha:false});
      this.renderer.outputColorSpace = T.SRGBColorSpace;
      this.renderer.toneMapping = T.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.20;
      this.scene = new T.Scene();
      this.camera = new T.PerspectiveCamera(54,1,.08,465);
      this.look = new T.Vector3();
      this.sun = new T.DirectionalLight(0xffeac8,2.15);
      this.sun.position.set(-11,24,-5);
      this.fill = new T.HemisphereLight(0xfff4ff,0x686b95,2.17);
      this.scene.add(this.sun,this.fill);
      this.rider = makeRider();
      this.scene.add(this.rider.root);
      const dark = new T.MeshBasicMaterial({color:0x293a71,transparent:true,opacity:.18,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});
      this.shadow=shape(new T.CircleGeometry(1,28),dark,this.scene,0,0,0);
      this.shadow.rotation.x=-Math.PI/2;
      const rng=seeded(5662), crystals=120, cloud=new T.BufferGeometry();
      const dots=new Float32Array(crystals*3);
      for(let i=0;i<dots.length;i+=3) {
        dots[i]=between(rng,-17,17);
        dots[i+1]=between(rng,-6,9);
        dots[i+2]=between(rng,-37,-2);
      }
      cloud.setAttribute("position",new T.BufferAttribute(dots,3));
      const flakes=new T.PointsMaterial({color:0xf9fcff,size:.068,transparent:true,opacity:.74,depthWrite:false});
      this.particles=new T.Points(cloud,flakes);
      this.camera.add(this.particles); this.scene.add(this.camera);
      this.resize(canvas.clientWidth,canvas.clientHeight);
    }
    resize(w,h) {
      if (!w || !h) return;
      this.aspect=w/h;
      // Cap the pixel count in high-DPI in-app browsers.
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1,1.65,Math.sqrt(1500000/(w*h))));
      this.renderer.setSize(w,h,false);
      this.camera.aspect=w/h;
      this.camera.updateProjectionMatrix();
    }
    load(index) {
      if(this.track) {
        this.scene.remove(this.track.root);
        disposeTree(this.track.root);
      }
      const zone=zones[index];
      this.track=new Track(zone,index,(navigator.hardwareConcurrency || 4)>4);
      this.scene.add(this.track.root);
      this.scene.background=new T.Color(zone.sky);
      this.scene.fog=new T.FogExp2(zone.far,zone.id==="aurora"?.007:.0062);
      this.sun.color.setHex(zone.light);
      this.sun.intensity=zone.id==="aurora"?1.20:1.9;
      this.fill.color.setHex(zone.id==="aurora"?0xc0e2ff:0xf5ebff);
      this.fill.intensity=zone.id==="aurora"?1.6:2.08;
    }
    render(game,dt) {
      const {track,camera,rider,look}=this;
      const d=game.state==="menu"?0:game.distance, x=game.state==="menu"?0:game.x;
      const h=game.state==="menu"?0:game.air, speed=game.state==="menu"?0:game.speed;
      const px=track.x(d,x), py=track.y(d,x);
      rider.root.position.set(px,py+h,-d);
      rider.pivot.rotation.set(.05*Math.sin(game.clock*9) + Math.sin(game.spinAngle)*.28,-game.spinAngle,-game.turnSpeed*.045);
      rider.root.rotation.y=-Math.atan(track.slope(d))-game.turnSpeed*.023;
      rider.scarf.rotation.x=Math.sin(game.clock*(6+speed*.25))*.25;
      rider.scarf.rotation.y=Math.sin(game.clock*7)*.16;
      this.shadow.position.set(px,py+.033,-d);
      this.shadow.scale.set(1.09+h*.15,.78+h*.12,1);
      this.shadow.material.opacity=.19/(1+.43*h);
      this.particles.position.y=((game.clock*.69)%5);
      this.particles.position.z=(game.clock*(1+speed*.25))%15;
      const wide=this.aspect>1.17, a=Math.atan(track.slope(d)), steer=game.turnSpeed;
      let targetX, targetY, targetZ, aimX, aimY, aimZ, fov;
      if(game.state==="menu" || game.state==="finish") {
        const hero=game.state==="menu";
        targetX=px+2.27+Math.sin(game.clock*.84)*.25;
        targetY=py+1.8;
        targetZ=-d-5.50;
        aimX=px+(hero&&wide?1.75:0);
        aimY=py+(wide?1.18:.91);
        aimZ=-d-.05;
        fov=wide?49:53;
      } else {
        const back=wide?7.3:8.1;
        targetX=px-Math.sin(a)*back-steer*.075;
        targetY=py+3.45+h*.64;
        targetZ=-d+Math.cos(a)*back;
        aimX=track.x(d+10,x*.75)+steer*.36;
        aimY=py+.53+h*.67;
        aimZ=-d-11;
        fov=(wide?55:65)+speed*.26;
      }
      const inertia=game.snap?1:1-Math.exp(-dt*11);
      camera.position.x+=(targetX-camera.position.x)*inertia;
      camera.position.y+=(targetY-camera.position.y)*inertia;
      camera.position.z+=(targetZ-camera.position.z)*inertia;
      look.x+=(aimX-look.x)*inertia;look.y+=(aimY-look.y)*inertia;look.z+=(aimZ-look.z)*inertia;
      camera.lookAt(look);
      const nextFov=camera.fov+(fov-camera.fov)*inertia;
      if(Math.abs(camera.fov-nextFov)>.04) {camera.fov=nextFov;camera.updateProjectionMatrix()}
      this.renderer.render(this.scene,camera);
    }
  }

  window.PowderView = { zones, MountainView };
})();