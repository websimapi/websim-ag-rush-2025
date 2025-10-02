import * as THREE from 'three';

export function createAI(curve) {
  const obj = new THREE.Group();
  const board = new THREE.Mesh(new THREE.BoxGeometry(2,0.3,5), new THREE.MeshStandardMaterial({ color: 0x3399ff, emissive:0x003366, emissiveIntensity:1.5 }));
  obj.add(board);
  obj.userData.t = 0.02;
  obj.userData.speed = 0.0009;
  obj.userData.energy = 0;

  obj.tick = (dt) => {
    obj.userData.t += obj.userData.speed * dt * (1 + Math.sin(performance.now()*0.001)*0.1);
    if (obj.userData.t > 0.995) obj.userData.t = 0.02;
    const p = curve.getPoint(obj.userData.t);
    const tan = curve.getTangent(obj.userData.t).normalize();
    board.position.copy(p.add(tan.clone().multiplyScalar(0.5)));
    board.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1), tan);
    board.rotation.z = Math.sin(performance.now()*0.005)*0.25; // style wiggle
  };

  return obj;
}

