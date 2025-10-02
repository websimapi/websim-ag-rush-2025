import * as THREE from 'three';

export function buildWorld(scene) {
  const group = new THREE.Group();
  scene.add(group);

  // Sky and neon city backdrop
  const sky = new THREE.Color(0x000010);
  scene.background = sky;

  // Holographic billboards
  const addBillboard = (text, pos) => {
    const canvas = document.createElement('canvas'); canvas.width=512; canvas.height=256;
    const ctx = canvas.getContext('2d'); ctx.fillStyle="#001"; ctx.fillRect(0,0,512,256);
    ctx.fillStyle="#00e5ff"; ctx.font="48px Space Mono"; ctx.fillText(text, 40, 140);
    const tex = new THREE.CanvasTexture(canvas); tex.needsUpdate=true;
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent:true, opacity:0.9 });
    const geo = new THREE.PlaneGeometry(40,20);
    const mesh = new THREE.Mesh(geo, mat); mesh.position.copy(pos); mesh.lookAt(0,0,0);
    group.add(mesh);
  };
  addBillboard("AG RUSH // 2025", new THREE.Vector3(0, 50, -100));
  addBillboard("Boost Through // Loops", new THREE.Vector3(100, 60, -50));
  // Start gate
  const sPos = new THREE.Vector3().copy(points[0] ?? new THREE.Vector3());
  const makeStart = () => {
    const pillarGeo = new THREE.BoxGeometry(1,14,1), barGeo = new THREE.BoxGeometry(16,1,1);
    const mat = new THREE.MeshStandardMaterial({ color: 0x111, emissive: 0x222, metalness:0.4 });
    const p1 = new THREE.Mesh(pillarGeo, mat), p2 = new THREE.Mesh(pillarGeo, mat), bar = new THREE.Mesh(barGeo, mat);
    p1.position.copy(sPos).add(new THREE.Vector3(-8,7,0)); p2.position.copy(sPos).add(new THREE.Vector3(8,7,0)); bar.position.copy(sPos).add(new THREE.Vector3(0,14,0));
    const c = document.createElement('canvas'); c.width=256; c.height=64; const cx=c.getContext('2d'); cx.fillStyle="#000"; cx.fillRect(0,0,256,64); cx.fillStyle="#00e5ff"; cx.font="32px Space Mono"; cx.fillText("START", 80,42);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(10,2.5), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent:true }));
    sign.position.copy(sPos).add(new THREE.Vector3(0,11.5,0)); sign.rotation.y = Math.PI;
    group.add(p1,p2,bar,sign);
  }; makeStart();

  // Track path
  const points = [];
  for (let i=0;i<200;i++){
    const t = i/200;
    const x = Math.sin(t*Math.PI*2)*200;
    const z = (t*800) - 400;
    const y = Math.sin(t*Math.PI*4)*20 + (t>0.5? (Math.sin(t*Math.PI*8)*10):0);
    points.push(new THREE.Vector3(x,y,z));
  }
  const curve = new THREE.CatmullRomCurve3(points);
  const tubeGeo = new THREE.TubeGeometry(curve, 800, 6, 12, false);
  const tubeMat = new THREE.MeshStandardMaterial({ color: 0x101020, metalness:0.4, roughness:0.6 });
  const trackMesh = new THREE.Mesh(tubeGeo, tubeMat);
  group.add(trackMesh);

  // Rails (grindable): simple offset bars
  const rails = [];
  const railMat = new THREE.MeshStandardMaterial({ color: 0x00e5ff, emissive: 0x004455, emissiveIntensity: 2 });
  for (let r=0;r<8;r++){
    const t0 = r/8;
    const pos = curve.getPoint(t0);
    const tangent = curve.getTangent(t0).normalize();
    const normal = new THREE.Vector3().randomDirection();
    const offset = normal.cross(tangent).normalize().multiplyScalar(4);
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.5,0.5,60,16), railMat);
    rail.position.copy(pos.clone().add(offset)); rail.rotation.z = Math.random()*Math.PI;
    rails.push(rail); group.add(rail);
  }

  // Loops: torus near certain points
  const loops = [];
  const loopMat = new THREE.MeshStandardMaterial({ color: 0xff2dfc, emissive: 0x440044, emissiveIntensity: 2 });
  for (let l=2;l<6;l++){
    const pos = curve.getPoint(l/6);
    const loop = new THREE.Mesh(new THREE.TorusGeometry(14,1.5,16,64), loopMat);
    loop.position.copy(pos.clone().add(new THREE.Vector3(0,4,0)));
    loops.push(loop); group.add(loop);
  }

  // Energy items (collectibles)
  const items = {};
  const itemGeo = new THREE.SphereGeometry(1.2, 12, 12);
  const itemMat = new THREE.MeshBasicMaterial({ color: 0x00e5ff });
  for (let i=0;i<30;i++){
    const t = i/30;
    const p = curve.getPoint(t);
    const m = new THREE.Mesh(itemGeo, itemMat);
    m.position.copy(p.clone().add(new THREE.Vector3((Math.random()-0.5)*6, 2+Math.random()*4, (Math.random()-0.5)*6)));
    m.userData.id = `item-${i}`;
    group.add(m); items[m.userData.id] = m;
  }

  // Obstacles
  const obstacles = [];
  const obsMat = new THREE.MeshStandardMaterial({ color: 0x222, metalness:0.6, roughness:0.4 });
  for (let o=0;o<20;o++){
    const t = (o+5)/25;
    const p = curve.getPoint(t);
    const m = new THREE.Mesh(new THREE.BoxGeometry(3,3,3), obsMat);
    m.position.copy(p.clone().add(new THREE.Vector3((Math.random()-0.5)*10, Math.random()*4, (Math.random()-0.5)*10)));
    obstacles.push(m); group.add(m);
  }

  // Lighting
  const amb = new THREE.AmbientLight(0x404040, 1.8); group.add(amb);
  const dir = new THREE.DirectionalLight(0xffffff, 0.6); dir.position.set(50,100,50); group.add(dir);

  return { group, curve, trackMesh, rails, loops, items, obstacles };
}

export function nearestOnCurve(curve, pos, samples=200){
  let bestT=0, bestD=Infinity;
  for (let i=0;i<=samples;i++){
    const t=i/samples; const p=curve.getPoint(t);
    const d=p.distanceTo(pos);
    if(d<bestD){ bestD=d; bestT=t; }
  }
  return { t: bestT, point: curve.getPoint(bestT), tangent: curve.getTangent(bestT).normalize() };
}