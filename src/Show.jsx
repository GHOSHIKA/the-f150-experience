import React, { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

function useCanvas(w, h, draw, deps) {
  return useMemo(() => {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    draw(c.getContext("2d"));
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, deps);
}

export function Plate({ name, position, turn = 0 }) {
  const map = useCanvas(512, 128, g => {
    g.fillStyle = "#f4f1e6"; g.fillRect(0, 0, 512, 128);
    g.fillStyle = "#141414"; g.textAlign = "center"; g.textBaseline = "middle";
    g.font = "bold 76px sans-serif";
    g.fillText((name || "RAPTOR").toUpperCase(), 256, 68, 480);
  }, [name]);
  return (
    <mesh position={position} rotation={[0, turn, 0]}>
      <planeGeometry args={[0.52, 0.13]} />
      <meshBasicMaterial map={map} />
    </mesh>
  );
}

// the note sits on the truck's own centre screen
export function DashNote({ onOpen }) {
  const map = useCanvas(512, 296, g => {
    g.fillStyle = "#07100c"; g.fillRect(0, 0, 512, 296);
    g.strokeStyle = "#3b5a46"; g.lineWidth = 8; g.strokeRect(4, 4, 504, 288);
    g.fillStyle = "#e8eddf"; g.textAlign = "center";
    g.font = "bold 60px sans-serif"; g.fillText("1 new note", 256, 112);
    g.font = "36px sans-serif"; g.fillText("From a special person", 256, 180);
    g.fillStyle = "#c4d0a9"; g.font = "bold 32px sans-serif"; g.fillText("Tap to open", 256, 252);
  }, []);
  return (
    <mesh position={[0, 1.42, -0.828]} rotation={[0, -0.2, 0]} onClick={onOpen}>
      <planeGeometry args={[0.2, 0.116]} />
      <meshBasicMaterial map={map} toneMapped={false} />
    </mesh>
  );
}

// dust kicked up behind the rear wheels
export function Dust() {
  const points = useRef();
  const start = useMemo(() => Float32Array.from({ length: 900 }, (_, i) =>
    i % 3 === 0 ? (Math.random() < 0.5 ? -0.9 : 0.9) + (Math.random() - 0.5) * 0.7
      : i % 3 === 1 ? Math.random() * 0.8 : 2.4 + Math.random() * 5), []);
  useFrame((_, dt) => {
    const p = points.current.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const z = p.getZ(i) + dt * 5;
      p.setZ(i, z > 7.5 ? 2.4 : z);
    }
    p.needsUpdate = true;
  });
  return (
    <points ref={points} frustumCulled={false}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[start, 3]} count={300} array={start} itemSize={3} />
      </bufferGeometry>
      <pointsMaterial color="#c7ad8a" size={0.12} transparent opacity={0.45} depthWrite={false} />
    </points>
  );
}