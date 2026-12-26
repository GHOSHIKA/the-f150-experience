import React from "react";
import { Path, Shape } from "three";

// Each spoke group is a list of bars [x1, y1, x2, y2, width], repeated around the wheel.
const pair = (x1, y1, x2, y2, w) => [[x1, y1, x2, y2, w], [-x1, y1, -x2, y2, w]];

const STYLES = {
  // crossed spokes with machined silver lines
  cross: { n: 8, bars: pair(-0.03, 0.08, 0.085, 0.275, 0.02), accent: pair(-0.03, 0.09, 0.085, 0.272, 0.005) },
  // forked mesh spokes
  mesh: { n: 8, bars: [[0, 0.08, 0, 0.17, 0.032], ...pair(0, 0.165, 0.07, 0.278, 0.018), ...pair(0.012, 0.1, 0.045, 0.19, 0.012)] },
  // sharp twin blades with coloured flashes
  blade: { n: 8, bars: [...pair(0.018, 0.08, 0.026, 0.19, 0.018), ...pair(0.026, 0.185, 0.085, 0.272, 0.03)], accent: pair(0.034, 0.195, 0.08, 0.258, 0.009) }
};

function Bar({ b, z, color, metal = 0.9 }) {
  const [x1, y1, x2, y2, w] = b;
  const dx = x2 - x1, dy = y2 - y1;
  return (
    <mesh position={[(x1 + x2) / 2, (y1 + y2) / 2, z]} rotation={[0, 0, Math.atan2(dy, dx)]} castShadow>
      <boxGeometry args={[Math.hypot(dx, dy), w, 0.022]} />
      <meshStandardMaterial color={color} metalness={metal} roughness={0.25} />
    </mesh>
  );
}

const ring = (count, radius, z, size, color) =>
  Array.from({ length: count }, (_, i) => (
    <mesh key={i} position={[radius * Math.cos((i / count) * Math.PI * 2), radius * Math.sin((i / count) * Math.PI * 2), z]}>
      <sphereGeometry args={[size, 8, 8]} />
      <meshStandardMaterial color={color} metalness={0.8} roughness={0.3} />
    </mesh>
  ));

// matte disc with round windows, coloured edges and bolts
function HoleDisc({ rim }) {
  const holes = Array.from({ length: 8 }, (_, i) => {
    const a = (i / 8) * Math.PI * 2;
    return [0.185 * Math.cos(a), 0.185 * Math.sin(a)];
  });
  return (
    <>
      <mesh position={[0, 0, 0.14]}>
        <extrudeGeometry args={[discShape(holes), { depth: 0.03, bevelEnabled: false, curveSegments: 32 }]} />
        <meshStandardMaterial color={rim.hex} metalness={0.6} roughness={0.5} />
      </mesh>
      {holes.map(([x, y], i) => (
        <mesh key={i} position={[x, y, 0.173]}>
          <torusGeometry args={[0.058, 0.006, 8, 32]} />
          <meshStandardMaterial color={rim.accent} metalness={0.5} roughness={0.35} />
        </mesh>
      ))}
      {ring(24, 0.282, 0.215, 0.01, rim.accent)}
    </>
  );
}

function discShape(holes) {
  const shape = new Shape();
  shape.absarc(0, 0, 0.29, 0, Math.PI * 2, false);
  holes.forEach(([x, y]) => {
    const hole = new Path();
    hole.absarc(x, y, 0.058, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  });
  return shape;
}

export default function WheelFace({ rim }) {
  const style = STYLES[rim.style];
  return (
    <>
      {rim.style === "holes" && <HoleDisc rim={rim} />}
      {style && Array.from({ length: style.n }, (_, i) => (
        <group key={i} rotation={[0, 0, (i / style.n) * Math.PI * 2]}>
          {style.bars.map((b, j) => <Bar key={j} b={b} z={0.165 + j * 0.001} color={rim.hex} />)}
          {style.accent?.map((b, j) => <Bar key={"a" + j} b={b} z={0.18} color={rim.accent} metal={0.6} />)}
        </group>
      ))}
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.165]}>
        <cylinderGeometry args={[0.085, 0.1, 0.06, 8]} />
        <meshStandardMaterial color="#0e0f10" metalness={0.8} roughness={0.35} />
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.202]}>
        <cylinderGeometry args={[0.034, 0.034, 0.016, 6]} />
        <meshStandardMaterial color={rim.accent} metalness={0.9} roughness={0.25} />
      </mesh>
      {ring(6, 0.062, 0.197, 0.01, "#999")}
    </>
  );
}