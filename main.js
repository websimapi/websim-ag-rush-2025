import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { buildWorld, nearestOnCurve } from './track.js';
import { initPose, controls as motionControls, setMirrored, poseEnabled } from './motion.js';
import { initNet, syncPresence, broadcastCollect } from './net.js';
import { createAI } from './ai.js';
import { calibratePose, calibrated } from './motion.js';

/* ...existing code... */
const gameCanvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas: gameCanvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, window.innerWidth/window.innerHeight, 0.1, 2000);
camera.position.set(0, 12, 20);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enablePan = false; controls.enableRotate = false; controls.enableZoom = false;

const { curve, rails, loops, items } = buildWorld(scene);

const player = new THREE.Group();
const board = new THREE.Mesh(new THREE.BoxGeometry(2,0.3,5), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive:0x222222, emissiveIntensity:0.8 }));
player.add(board); scene.add(player);

const opponents = {}; // multiplayer avatars
const aiOpponent = createAI(curve); scene.add(aiOpponent);

let state = {
  t: 0.0, speed: 0.001, boost: 0, grinding: false, airborne: false, energy: 0, lap: 1
};

function toast(msg){
  const wrap = document.getElementById('toasts');
  const el = document.createElement('div'); el.className='toast'; el.textContent = msg;
  wrap.appendChild(el); setTimeout(()=>el.remove(), 2000);
}

function updatePlayer(dt) {
  // Speed from motion
  const steer = motionControls.steer;
  const throttle = (poseEnabled && !calibrated) ? 0 : motionControls.throttle;
  const boosting = (poseEnabled && !calibrated) ? 0 : (motionControls.boost ? 1 : 0);

  state.speed = THREE.MathUtils.clamp(0.0004 + throttle*0.0016 + state.boost*0.0007, 0.0003, 0.0035);
  state.t += state.speed * dt;
  if (state.t >= 0.995) { state.t = 0.01; state.lap++; document.getElementById('lap').textContent = `Lap ${state.lap}/3`; }

  // Simulate steering by biasing curve progress left/right via offset along normal
  const p = curve.getPoint(state.t);
  const tan = curve.getTangent(state.t).normalize();
  const left = new THREE.Vector3(0,1,0).cross(tan).normalize();
  const offset = left.multiplyScalar(steer * 3);
  const pos = p.clone().add(offset);

  // Jump / airborne
  if (motionControls.jump && !state.airborne) {
    state.airborne = true; state.jumpVel = 0.12; toast("Jump!");
  }
  if (state.airborne) {
    pos.y += state.jumpVel * dt * 60;
    state.jumpVel -= 0.009 * dt * 60;
    if (pos.y <= p.y + 1) { state.airborne = false; pos.y = p.y + 1; }
  }

  // Grind on rails if close and arms out
  if (!state.airborne) {
    const grindCandidate = rails.find(r => r.position.distanceTo(pos) < 2.0);
    if (grindCandidate && (motionControls.interactLeft || motionControls.interactRight)) {
      state.grinding = true; state.boost = Math.min(1, state.boost + 0.02);
    } else {
      state.grinding = false; state.boost = Math.max(0, state.boost - 0.01);
    }
  }

  // Loops: add speed when inside loop vicinity and crouched
  const nearLoop = loops.find(l => l.position.distanceTo(pos) < 10);
  if (nearLoop && motionControls.heightNorm < 0.5) state.boost = Math.min(1, state.boost + 0.015);

  // Item collection
  Object.values(items).forEach(it => {
    if (!it) return;
    if (it.position.distanceTo(pos) < 2.2) {
      state.energy += 10; document.getElementById('speed').textContent = Math.round(state.speed*4000);
      broadcastCollect(it.userData.id);
      scene.remove(it); items[it.userData.id] = null;
      toast("+ Energy");
    }
  });

  // Obstacles (simple dodge): reduce speed if intersect
  // Optional: could be added similarly.

  // Orient and position player
  board.position.copy(pos.add(tan.clone().multiplyScalar(0.5)));
  board.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1), tan);
  board.rotation.z = steer * 0.3;
  board.rotation.x = state.airborne ? 0.1 : (state.grinding ? -0.05 : 0);

  // HUD
  document.getElementById('speed').textContent = Math.round(state.speed*4500);
}

function updateOpponents() {
  // AI tick
  aiOpponent.tick(1);

  // Multiplayer presence avatars
  // room.presence used inside sync loop in net.js; here we'd map or spawn meshes
  // Placeholder: omitted for brevity in this snippet.
}

let last = performance.now();
function loop() {
  const now = performance.now();
  const dt = (now - last) / 16.6667; last = now;

  updatePlayer(dt);
  updateOpponents();

  camera.position.lerp(board.position.clone().add(new THREE.Vector3(0, 10, 16)), 0.08);
  camera.lookAt(board.position);

  renderer.render(scene, camera);
  requestAnimationFrame(loop);
}

function onResize() {
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth/window.innerHeight; camera.updateProjectionMatrix();
}
window.addEventListener('resize', onResize);

// UI wiring
document.getElementById('startCam').addEventListener('click', async () => {
  try {
    await initPose(document.getElementById('camera'), document.getElementById('poseCanvas'));
    toast("Camera enabled: move to race!");
  } catch (e) {
    toast("Camera error. Using keyboard fallback.");
    enableKeyboardFallback();
  }
});
document.getElementById('calibrate').addEventListener('click', async () => {
  try {
    if (!poseEnabled) { toast("Enable Camera first"); return; }
    await calibratePose((m)=>toast(m));
    toast("Calibration complete — let's race!");
  } catch(e){ toast("Calibration failed, try again."); }
});
document.getElementById('toggleMirror').addEventListener('click', () => {
  const btn = document.getElementById('toggleMirror');
  const on = btn.textContent.includes('On');
  setMirrored(!on);
  btn.textContent = `Mirror: ${on ? 'Off' : 'On'}`;
});
document.getElementById('toggleMultiplayer').addEventListener('click', async () => {
  if (!window._netInit) { await initNet(); window._netInit = true; toast("Multiplayer connected"); }
  else { toast("Multiplayer already connected"); }
});

// Keyboard fallback
function enableKeyboardFallback() {
  window.addEventListener('keydown', e=>{
    if (e.key==='ArrowLeft') motionControls.steer = -0.6;
    if (e.key==='ArrowRight') motionControls.steer = 0.6;
    if (e.key==='ArrowUp') { motionControls.throttle = 1; motionControls.boost = true; }
    if (e.key===' ') motionControls.jump = true;
  });
  window.addEventListener('keyup', e=>{
    if (e.key==='ArrowLeft' || e.key==='ArrowRight') motionControls.steer = 0;
    if (e.key==='ArrowUp') { motionControls.throttle = 0; motionControls.boost = false; }
    if (e.key===' ') motionControls.jump = false;
  });
}

loop();

// Presence sync loop (multiplayer)
setInterval(()=>{
  if (!window._netInit) return;
  const payload = {
    x: board.position.x, y: board.position.y, z: board.position.z,
    t: state.t, speed: state.speed, energy: state.energy,
    controls: { ...motionControls, keypoints: undefined } // avoid huge payload
  };
  syncPresence(payload);
}, 100);