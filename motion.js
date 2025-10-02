export let poseEnabled = false;
export const controls = {
  steer: 0, throttle: 0, boost: false, jump: false,
  interactLeft: false, interactRight: false, trick: 0,
  heightNorm: 1, // 0 crouched -> 1 tall
  keypoints: null
};

export let calibrated = false;
let calib = { torsoTall: 200, torsoCrouch: 100, shoulderTiltNeutral: 0 };

let detector, videoEl, canvasEl, ctx, mirrored = true;
let lastHipY = null, lastJumpAt = 0;

export function setMirrored(on) { mirrored = on; }

export async function initPose(video, overlayCanvas) {
  videoEl = video; canvasEl = overlayCanvas; ctx = canvasEl.getContext('2d');
  const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false });
  videoEl.srcObject = stream; await videoEl.play();
  resizeCanvas();
  const { createDetector, SupportedModels } = await import("@tensorflow-models/pose-detection");
  await import("@tensorflow/tfjs-core"); await import("@tensorflow/tfjs-backend-webgl"); await import("@tensorflow/tfjs-converter");
  const tf = await import("@tensorflow/tfjs-core");
  await tf.setBackend('webgl'); await tf.ready();
  detector = await createDetector(SupportedModels.MoveNet, { modelType: 'lightning' });
  poseEnabled = true;
  requestAnimationFrame(loop);
}

function resizeCanvas() {
  canvasEl.width = videoEl.videoWidth;
  canvasEl.height = videoEl.videoHeight;
}

function drawKeypoints(kps) {
  ctx.clearRect(0,0,canvasEl.width,canvasEl.height);
  ctx.strokeStyle = "rgba(0,229,255,0.6)";
  ctx.fillStyle = "rgba(255,45,252,0.9)";
  kps.forEach(k => {
    const x = mirrored ? canvasEl.width - k.x : k.x;
    const y = k.y;
    ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI*2); ctx.fill();
  });
}

function norm(v,a,b){ return Math.max(0, Math.min(1, (v - a) / (b - a))); }

async function loop() {
  if (!poseEnabled) return;
  try {
    const poses = await detector.estimatePoses(videoEl, { flipHorizontal: mirrored });
    if (poses[0]) {
      const kps = poses[0].keypoints;
      controls.keypoints = kps;
      // Simplified landmarks
      const lShoulder = kps.find(k=>k.name==="left_shoulder");
      const rShoulder = kps.find(k=>k.name==="right_shoulder");
      const lHip = kps.find(k=>k.name==="left_hip");
      const rHip = kps.find(k=>k.name==="right_hip");
      const lKnee = kps.find(k=>k.name==="left_knee");
      const rKnee = kps.find(k=>k.name==="right_knee");
      const lWrist = kps.find(k=>k.name==="left_wrist");
      const rWrist = kps.find(k=>k.name==="right_wrist");
      const nose = kps.find(k=>k.name==="nose");

      // Height normalization (stand vs crouch)
      const torsoLen = Math.hypot(lShoulder.x - lHip.x, lShoulder.y - lHip.y);
      const tTall = calib.torsoTall, tCrouch = calib.torsoCrouch;
      controls.heightNorm = norm(torsoLen, tCrouch, tTall);
      controls.throttle = norm(1 - controls.heightNorm, 0.1, 0.9); // bend down -> throttle

      // Steering via shoulder tilt (subtract neutral)
      const rawTilt = (lShoulder.y - rShoulder.y) / 120;
      const tilt = rawTilt - (calib.shoulderTiltNeutral || 0);
      controls.steer = Math.max(-1, Math.min(1, tilt));

      // Boost if knees are significantly bent (crouch)
      const kneeDepth = ((lKnee.y - lHip.y) + (rKnee.y - rHip.y)) / 2;
      controls.boost = kneeDepth > 90 && controls.throttle > 0.3;

      // Jump detect via hip upward velocity spike
      const hipY = (lHip.y + rHip.y) / 2;
      if (lastHipY != null) {
        const vy = lastHipY - hipY; // lower y means up
        const now = performance.now();
        controls.jump = vy > 12 && (now - lastJumpAt) > 600;
        if (controls.jump) lastJumpAt = now;
      }
      lastHipY = hipY;

      // Interaction: arms out/raised
      controls.interactLeft = lWrist && (Math.abs(lWrist.x - lShoulder.x) > 80 || (lWrist.y < nose.y));
      controls.interactRight = rWrist && (Math.abs(rWrist.x - rShoulder.x) > 80 || (rWrist.y < nose.y));

      // Trick intensity: arms high and wide
      const armSpan = Math.abs(lWrist.x - rWrist.x);
      controls.trick = norm(armSpan, 200, 400);

      drawKeypoints(kps);
    }
  } catch(e){ /* fail silently to keep FPS */ }
  requestAnimationFrame(loop);
}

export async function calibratePose(feedback = ()=>{}) {
  if (!poseEnabled) throw new Error("Pose not enabled");
  calibrated = false; feedback("Stand tall...");
  const tallSamples = [], tiltSamples = [];
  await new Promise(res=>{
    const end = performance.now() + 1200;
    const id = setInterval(()=>{
      if (controls.keypoints) {
        const lS = controls.keypoints.find(k=>k.name==="left_shoulder");
        const rS = controls.keypoints.find(k=>k.name==="right_shoulder");
        const lH = controls.keypoints.find(k=>k.name==="left_hip");
        const rH = controls.keypoints.find(k=>k.name==="right_hip");
        if (lS&&rS&&lH&&rH) {
          tallSamples.push(Math.hypot(lS.x-lH.x, lS.y-lH.y));
          tiltSamples.push((lS.y - rS.y)/120);
        }
      }
      if (performance.now()>end){ clearInterval(id); res(); }
    }, 50);
  });
  feedback("Crouch low...");
  const crouchSamples = [];
  await new Promise(res=>{
    const end = performance.now() + 1200;
    const id = setInterval(()=>{
      if (controls.keypoints) {
        const lS = controls.keypoints.find(k=>k.name==="left_shoulder");
        const lH = controls.keypoints.find(k=>k.name==="left_hip");
        if (lS&&lH) crouchSamples.push(Math.hypot(lS.x-lH.x, lS.y-lH.y));
      }
      if (performance.now()>end){ clearInterval(id); res(); }
    }, 50);
  });
  if (tallSamples.length && crouchSamples.length) {
    calib.torsoTall = tallSamples.sort((a,b)=>a-b)[Math.floor(tallSamples.length*0.8)];
    calib.torsoCrouch = crouchSamples.sort((a,b)=>a-b)[Math.floor(crouchSamples.length*0.2)];
    calib.shoulderTiltNeutral = tiltSamples.reduce((a,b)=>a+b,0)/Math.max(1,tiltSamples.length);
    calibrated = true;
  } else {
    throw new Error("Not enough samples");
  }
}