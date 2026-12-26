import React, { useMemo } from "react";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";

// Model units: the truck faces -Z. Headlights sit at y 0.98-1.2, |x| 0.72-0.84.
const AMBER = "#ff9d00", WHITE = "#fffbe8";
const black = <meshStandardMaterial color="#101215" metalness={0.75} roughness={0.4} />;

function Box({ p, s, r }) {
  return <mesh position={p} rotation={r} castShadow><boxGeometry args={s} />{black}</mesh>;
}

function Tube({ points, r = 0.04 }) {
  const curve = useMemo(() => {
    const path = new THREE.CurvePath();
    for (let i = 1; i < points.length; i++)
      path.add(new THREE.LineCurve3(new THREE.Vector3(...points[i - 1]), new THREE.Vector3(...points[i])));
    return path;
  }, [points]);
  return <mesh castShadow><tubeGeometry args={[curve, 96, r, 12]} />{black}</mesh>;
}

// a row of square LEDs in a black housing
function LedBar({ p, width, on, color = WHITE, h = 0.09 }) {
  const n = Math.round(width / 0.07);
  return (
    <group position={p}>
      <Box s={[width + 0.04, h, 0.07]} />
      {Array.from({ length: n }, (_, i) => (
        <mesh key={i} position={[-width / 2 + (i + 0.5) * (width / n), 0, -0.04]}>
          <boxGeometry args={[(width / n) * 0.75, h * 0.6, 0.012]} />
          <meshStandardMaterial color="#444" emissive={color} emissiveIntensity={on ? 2.5 : 0} />
        </mesh>
      ))}
    </group>
  );
}

function RoundLamp({ x, on }) {
  return (
    <group position={[x, 0, 0]} rotation={[Math.PI / 2, 0, 0]}>
      <mesh castShadow><cylinderGeometry args={[0.09, 0.07, 0.11, 24]} />{black}</mesh>
      <mesh position={[0, -0.058, 0]}>
        <cylinderGeometry args={[0.07, 0.07, 0.01, 24]} />
        <meshStandardMaterial color="#99a" emissive={WHITE} emissiveIntensity={on ? 2 : 0} metalness={0.6} />
      </mesh>
    </group>
  );
}

// reuses the truck's own treaded tyre and wheel, laid flat in the bed
function Spare() {
  const { scene } = useGLTF("/models/Ford%20Raptor.glb");
  const tyre = useMemo(() => {
    scene.updateMatrixWorld(true);
    const source = scene.getObjectByName("Object_8");
    if (!source) return null;
    const geometry = source.geometry.clone().applyMatrix4(source.matrixWorld).center();
    return { geometry, material: source.material.clone() };
  }, [scene]);
  if (!tyre) return null;
  return <mesh {...tyre} position={[0, 1.3, 2.45]} rotation={[0, 0, Math.PI / 2]} castShadow />;
}

const HOOP = [[-0.55, 0.62, -2.9], [-0.45, 0.93, -2.96], [0.45, 0.93, -2.96], [0.55, 0.62, -2.9]];
const NOSE = [[-1.04, 0.66, -2.55], [-0.75, 0.66, -2.93], [0.75, 0.66, -2.93], [1.04, 0.66, -2.55]];
const ROLL = [[-0.86, 1.3, 2.05], [-0.74, 1.93, 1.45], [0.74, 1.93, 1.45], [0.86, 1.3, 2.05]];
const LEGS = [-1, 1].map(s => [[s * 0.86, 1.3, 1.45], [s * 0.74, 1.93, 1.45]]);

export default function Accessories({ addons, lights }) {
  return (
    <>
      {addons.bumper && (
        <>
          <Box p={[0, 0.54, -2.82]} s={[1.5, 0.22, 0.22]} />
          <Box p={[-0.9, 0.56, -2.68]} s={[0.4, 0.22, 0.2]} r={[0, 0.6, 0]} />
          <Box p={[0.9, 0.56, -2.68]} s={[0.4, 0.22, 0.2]} r={[0, -0.6, 0]} />
          <Box p={[0, 0.38, -2.74]} s={[1.1, 0.05, 0.36]} r={[0.45, 0, 0]} />
          <Tube points={NOSE} />
          <Tube points={HOOP} />
          <LedBar p={[0, 0.78, -2.93]} width={0.82} on={lights} />
        </>
      )}
      {addons.fogs && [-0.82, 0.82].map(x => <LedBar key={x} p={[x, 0.55, -2.88]} width={0.2} color={AMBER} on={lights} />)}
      {addons.grille && <LedBar p={[0, 0.98, -2.76]} width={1.05} h={0.07} on={lights} />}
      {addons.amber && [-0.16, 0, 0.16].map(x => <LedBar key={x} p={[x, 1.17, -2.74]} width={0.07} h={0.03} color={AMBER} on />)}
      {addons.ditch && [-0.9, 0.9].map(x => <LedBar key={x} p={[x, 1.53, -1.45]} width={0.18} color={AMBER} on={lights} />)}
      {addons.lightbar && <LedBar p={[0, 2.03, -0.45]} width={1.35} on={lights} />}
      {addons.lamps && (
        <group position={[0, addons.lightbar ? 2.2 : 2.07, -0.3]}>
          <Box p={[0, -0.09, 0]} s={[1.5, 0.04, 0.06]} />
          {[-0.6, -0.36, -0.12, 0.12, 0.36, 0.6].map(x => <RoundLamp key={x} x={x} on={lights} />)}
        </group>
      )}
      {(addons.lightbar || addons.lamps) && lights && <pointLight position={[0, 2.2, -1]} intensity={8} distance={8} />}
      {addons.rollbar && [ROLL, ...LEGS].map((points, i) => <Tube key={i} points={points} r={0.05} />)}
      {addons.spare && <Spare />}
      {addons.cab && [-0.5, -0.25, 0, 0.25, 0.5].map(x => <LedBar key={x} p={[x, 1.97, -0.55]} width={0.08} h={0.035} color="#b9d4ff" on />)}
      {addons.glow && [-0.6, 0.6].map(x => (
        <group key={x} position={[x, 0.42, 0.05]}>
          <mesh><boxGeometry args={[0.03, 0.02, 2]} /><meshBasicMaterial color="#2cff9a" toneMapped={false} /></mesh>
          <pointLight position={[0, -0.12, 0]} color="#2cff9a" intensity={4} distance={3} />
        </group>
      ))}
    </>
  );
}