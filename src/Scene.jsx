import React, { Suspense, useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, Environment, Html, OrbitControls, useEnvironment, useGLTF } from "@react-three/drei";
import * as THREE from "three";
import Accessories from "./Accessories";
import WheelFace from "./Wheels";
import { DashNote, Dust, Plate } from "./Show";

const MODEL = "/models/Ford%20Raptor.glb"; // must match the file in public/models

// Measured from the model (model units). The truck faces -Z, tyres touch y = 0.
const SCALE = 1.01;
// real dirt road panorama from Poly Haven (free, CC0)
const TRAIL = "https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/2k/flower_road_2k.hdr";
// where you sit and what you look at (model units)
const SEATS = {
  driver: [[-0.42, 1.66, -0.25], [-0.3, 1.52, -1]],
  passenger: [[0.42, 1.66, -0.25], [0.3, 1.52, -1]],
  back: [[0, 1.72, 0.85], [0, 1.55, -0.5]],
  leanLeft: [[-1.45, 1.85, -0.5], [-0.95, 0.5, -1.85]],
  leanRight: [[1.45, 1.85, -0.5], [0.95, 0.5, -1.85]]
};
function eye(seat, lift) {
  const [from, at] = SEATS[seat].map(([x, y, z]) => new THREE.Vector3(x * SCALE, y * SCALE + lift * 0.6, z * SCALE - 0.05));
  const ahead = at.sub(from).setLength(0.05).add(from);
  return [from.toArray(), ahead.toArray()];
}
const VIEWS = { Front: [0, 2, -8.5], Side: [8.5, 2, 0], Rear: [0, 2.3, 8.5], Wheel: [-3.8, 1.3, -3] };
const WHEELS = [
  { pos: [-0.91, 0.48, -1.83], axle: [-0.91, 0, 0.42] }, // front pair is steered
  { pos: [0.91, 0.48, -1.82], axle: [0.91, 0, -0.42] },
  { pos: [-0.91, 0.48, 1.92], axle: [-1, 0, 0] },
  { pos: [0.89, 0.48, 1.93], axle: [1, 0, 0] }
];

// true if the mesh belongs to a tail or brake light assembly
const isTail = o => !!o && (/taillight|brakelight/i.test(o.name) || isTail(o.parent));

const isWheel = m => /tyrewall|discbrake/i.test(m.name);
const isPolice = (o, m) => /whelen|coban|magnetic_mic/i.test(m.name) || /siren|radar|rambar/i.test(o.name + (o.parent?.name || ""));

// recolours trim, but only for meshes that sit inside the cab
const box = new THREE.Box3();
const CAB = new THREE.Box3(new THREE.Vector3(-1, 0.3, -1.45), new THREE.Vector3(1, 2.0, 1.35));

function trim(o, m, cabin) {
  if (!cabin || !CAB.containsBox(box.setFromObject(o))) return;
  const colour = /leather/i.test(m.name) ? cabin.seat : /stitch|red\./i.test(m.name) ? cabin.stitch : /carpet/i.test(m.name) ? cabin.floor : null;
  if (colour) {
    m.map = null;
    m.color.set(colour);
  }
}

function makePart(scene, wheels, paint, lights, cabin) {
  const copy = scene.clone(true);
  copy.updateMatrixWorld(true);
  copy.traverse(o => {
    if (!o.isMesh) return;
    const m = o.material.clone();
    o.material = m;
    o.visible = isWheel(m) === wheels && !isPolice(o, m);
    o.castShadow = o.receiveShadow = true;
    if (/paint_1/i.test(m.name)) {
      if (paint === "camo") camo(m, o);
      else m.color.set(paint);
    }
    if (/tyrewall/i.test(m.name) && !/paint_2/i.test(m.name)) openTyre(m, o);
    trim(o, m, cabin);
    if (lights && isTail(o)) {
      m.emissive.set("#ff1005"); // the lens itself glows
      m.emissiveMap = m.map;
      m.emissiveIntensity = 3;
    }
  });
  return copy;
}

// grey camo wrap painted in the shader, so no texture file is needed
function camo(m, o) {
  m.color.set("#ffffff");
  const rest = { value: o.matrixWorld.clone() };
  m.onBeforeCompile = sh => {
    sh.uniforms.uRest = rest;
    sh.vertexShader = "uniform mat4 uRest;\nvarying vec3 vC;\n" + sh.vertexShader.replace("#include <project_vertex>",
      "#include <project_vertex>\nvC = (uRest * vec4(transformed, 1.0)).xyz;");
    sh.fragmentShader = "varying vec3 vC;\n" + sh.fragmentShader.replace("#include <color_fragment>",
      `#include <color_fragment>
      vec3 q = vC * 4.0;
      float k = sin(q.x * 1.7 + sin(q.z * 2.3)) + sin(q.y * 2.9 + sin(q.x * 1.9)) + sin(q.z * 1.6 + sin(q.y * 3.1));
      diffuseColor.rgb *= k > 0.8 ? vec3(0.45) : k > -0.2 ? vec3(0.22) : k > -1.1 ? vec3(0.09) : vec3(0.03);`);
  };
}

// Cuts the built-in rim out of the tyre mesh so the new one sits inside the tyre
function openTyre(m, o) {
  const test = WHEELS.map(w => {
    const a = new THREE.Vector3(...w.axle).normalize();
    return `d = p - vec3(${w.pos.join(",")}); n = vec3(${a.toArray().map(v => v.toFixed(4))});
      t = dot(d, n); if (length(d - t * n) < 0.295 && abs(t) < 0.27) discard;`;
  }).join("\n");
  const rest = { value: o.matrixWorld.clone() };
  m.onBeforeCompile = sh => {
    sh.uniforms.uRest = rest;
    sh.vertexShader = "uniform mat4 uRest;\nvarying vec3 vW;\n" + sh.vertexShader.replace("#include <project_vertex>",
      "#include <project_vertex>\nvW = (uRest * vec4(transformed, 1.0)).xyz;");
    sh.fragmentShader = "varying vec3 vW;\n" + sh.fragmentShader.replace("#include <clipping_planes_fragment>",
      `#include <clipping_planes_fragment>
      { vec3 p = vW; vec3 d; vec3 n; float t; ${test} }`);
  };
}

// move meshes into pivot groups so doors can swing and tyres can spin
function pivotFor(copy, list, at) {
  const pivot = new THREE.Group();
  pivot.position.set(...at);
  copy.add(pivot);
  pivot.updateMatrixWorld(true);
  list.forEach(o => pivot.attach(o));
  return pivot;
}

function rigDoors(copy) {
  const groups = [[], [], [], []];
  const c = new THREE.Vector3();
  copy.updateMatrixWorld(true);
  copy.traverse(o => {
    if (!o.isMesh) return;
    let p = o, door = false;
    while (p && !door) { door = /^door_|^Object_126_222/.test(p.name); p = p.parent; }
    box.setFromObject(o).getCenter(c);
    const glass = /^glass/i.test(o.material.name) && Math.abs(c.x) > 0.7 && c.z < 1.05;
    if (!door && !glass) return;
    if (glass) o.userData.glass = true;
    groups[(c.x > 0 ? 1 : 0) + (c.z > 0.07 ? 2 : 0)].push(o);
  });
  return groups.map((list, i) => {
    const pivot = pivotFor(copy, list, [i % 2 ? 0.95 : -0.95, 0, i < 2 ? -1.08 : 0.1]);
    const panes = list.filter(o => o.userData.glass).map(o => ({ o, y: o.position.y }));
    return { side: i % 2 ? 1 : -1, pivot, panes };
  });
}

const COLUMN = new THREE.Vector3(0, 0.35, 0.94).normalize();

function rigSteering(copy) {
  const parts = [];
  copy.updateMatrixWorld(true);
  copy.traverse(o => {
    let p = o;
    while (p && !/steeringwheel/i.test(p.name)) p = p.parent;
    if (o.isMesh && p) parts.push(o);
  });
  return pivotFor(copy, parts, [-0.45, 1.42, -0.68]);
}

const straight = w => new THREE.Vector3(Math.sign(w.pos[0]), 0, 0);

function rigTyres(copy) {
  copy.updateMatrixWorld(true);
  const lists = WHEELS.map(() => []);
  const c = new THREE.Vector3();
  copy.traverse(o => {
    if (!o.isMesh || !o.visible) return;
    box.setFromObject(o).getCenter(c);
    const i = WHEELS.findIndex(w => Math.sign(w.pos[0]) === Math.sign(c.x) && Math.sign(w.pos[2]) === Math.sign(c.z));
    if (i >= 0) lists[i].push(o);
  });
  return WHEELS.map((w, i) => {
    const spin = pivotFor(copy, lists[i], w.pos);
    const axis = new THREE.Vector3(...w.axle).normalize();
    const align = new THREE.Group();
    const steer = new THREE.Group();
    steer.position.copy(spin.position);
    spin.position.set(0, 0, 0);
    align.quaternion.setFromUnitVectors(axis, straight(w));
    align.add(spin);
    steer.add(align);
    copy.add(steer);
    return { w, steer, spin, axis };
  });
}

function Rim({ pos, axle, rim, driving, pose }) {
  const spin = useRef();
  const knuckle = useRef();
  useFrame((_, dt) => {
    knuckle.current.rotation.y = pos[2] < 0 ? pose.current.steer : 0;
    if (driving) spin.current.rotation.z -= Math.sign(pos[0]) * dt * pose.current.speed * 2.1;
  });
  const q = useMemo(() => new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 0, 1), new THREE.Vector3(...axle).normalize()), [axle]);
  // one tapered spoke, bevelled so its edges catch the light
  const spoke = useMemo(() => {
    const w = (rim.split ? 0.13 : 0.3) / rim.spokes;
    const s = new THREE.Shape();
    s.moveTo(-w * 0.8, 0.06); s.lineTo(w * 0.8, 0.06);
    s.lineTo(w * 1.3, 0.285); s.lineTo(-w * 1.3, 0.285);
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.025, bevelSize: 0.006, bevelThickness: 0.008, bevelSegments: 2 });
    const p = g.attributes.position; // dish: hub sits deeper than the lip
    for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + (p.getY(i) - 0.06) * 0.3);
    g.computeVertexNormals();
    return g;
  }, [rim.spokes]);
  const metal = <meshStandardMaterial color={rim.hex} metalness={0.95} roughness={0.22} />;
  const turn = i => [0, 0, (i / 6) * Math.PI * 2];
  return (
    <group position={pos} ref={knuckle}>
      <group quaternion={q}>
      <group ref={spin}>
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.04]}>
        <cylinderGeometry args={[0.296, 0.296, 0.3, 48, 1, true]} />
        <meshStandardMaterial color="#1a1c1e" metalness={0.8} roughness={0.45} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 0, 0.19]}><torusGeometry args={[0.292, 0.017, 16, 64]} />{metal}</mesh>
      {rim.style && <WheelFace rim={rim} />}
      {!rim.style && Array.from({ length: rim.spokes }, (_, i) => (
        <mesh key={i} geometry={spoke} position={[0, 0, 0.1]} rotation={[0, 0, (i / rim.spokes) * Math.PI * 2]} castShadow>{metal}</mesh>
      ))}
      {rim.split && Array.from({ length: rim.spokes }, (_, i) => (
        <mesh key={"s" + i} geometry={spoke} position={[0, 0, 0.1]} rotation={[0, 0, ((i + 0.28) / rim.spokes) * Math.PI * 2]}>{metal}</mesh>
      ))}
      {rim.beadlock && (
        <>
          <mesh position={[0, 0, 0.215]}>
            <torusGeometry args={[0.28, 0.024, 8, 64]} />
            <meshStandardMaterial color={rim.beadlock} metalness={0.8} roughness={0.35} />
          </mesh>
          {Array.from({ length: 20 }, (_, i) => (
            <mesh key={i} position={[0.28 * Math.cos(i * Math.PI / 10), 0.28 * Math.sin(i * Math.PI / 10), 0.24]}>
              <sphereGeometry args={[0.009, 8, 8]} />
              <meshStandardMaterial color="#ccc" metalness={1} roughness={0.3} />
            </mesh>
          ))}
        </>
      )}
      {!rim.style && (
        <group>
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.11]}><cylinderGeometry args={[0.085, 0.1, 0.05, 32]} />{metal}</mesh>
      {Array.from({ length: 6 }, (_, i) => (
        <group key={i} rotation={turn(i)}>
          <mesh position={[0, 0.06, 0.14]}><sphereGeometry args={[0.011, 8, 8]} /><meshStandardMaterial color="#888" metalness={1} roughness={0.3} /></mesh>
        </group>
      ))}
        </group>
      )}
      </group>
      </group>
    </group>
  );
}

function WheelRing({ pos, axle, pose }) {
  const knuckle = useRef();
  useFrame(() => {
    knuckle.current.rotation.y = pos[2] < 0 ? pose.current.steer : 0;
  });
  const q = useMemo(() => new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 0, 1), new THREE.Vector3(...axle).normalize()), [axle]);
  return (
    <group position={pos} ref={knuckle}>
      <group quaternion={q}>
      <mesh position={[0, 0, 0.225]}>
        <torusGeometry args={[0.318, 0.011, 8, 64]} />
        <meshBasicMaterial color="#cfe4ff" toneMapped={false} />
      </mesh>
      <pointLight position={[0, -0.2, 0.4]} color="#cfe4ff" intensity={2} distance={2.5} />
    </group>
    </group>
  );
}

function TailLight({ x, on, night }) {
  return (
    <group position={[x, 1.06, 3.085]}>
      <pointLight position={[0, 0, 0.2]} color="#ff1a0d" intensity={on ? (night ? 6 : 0.5) : 0} distance={5} />
    </group>
  );
}

// soft pool of light on the ground ahead of the truck
function Beam() {
  const map = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 256;
    const g = c.getContext("2d");
    const r = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    r.addColorStop(0, "rgba(255,240,210,0.55)");
    r.addColorStop(0.5, "rgba(255,240,210,0.22)");
    r.addColorStop(1, "rgba(255,240,210,0)");
    g.fillStyle = r; g.fillRect(0, 0, 256, 256);
    return new THREE.CanvasTexture(c);
  }, []);
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, -6]}>
      <planeGeometry args={[5, 7.5]} />
      <meshBasicMaterial map={map} transparent blending={THREE.AdditiveBlending} depthWrite={false} />
    </mesh>
  );
}

const UP = new THREE.Vector3(0, 1, 0);
const toWorld = (p, pose) => new THREE.Vector3(...p).applyAxisAngle(UP, pose.heading).add(pose.position);

function Driver({ pose, input, pedal, driving, children }) {
  const truck = useRef();
  const { camera, controls } = useThree();
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const p = pose.current;
    const old = p.position.clone();
    const oldHeading = p.heading;
    let wanted = -input.current * 0.6;
    // turn back only while heading further off the photo ground
    if (driving && p.position.length() > 36) {
      const home = Math.atan2(p.position.x, p.position.z);
      const off = Math.atan2(Math.sin(home - p.heading), Math.cos(home - p.heading));
      if (Math.abs(off) > 1.2) wanted = Math.sign(off) * 0.6;
    }
    const target = !driving ? 0 : pedal.current > 0 ? 9 : pedal.current < 0 ? 0 : 3;
    p.speed = driving ? THREE.MathUtils.damp(p.speed, target, pedal.current < 0 ? 3 : 1.2, dt) : 0;
    p.steer = THREE.MathUtils.damp(p.steer, wanted, 6, dt);
    if (driving) {
      p.heading += (p.speed / 3.2) * Math.tan(p.steer) * dt;
      p.position.x -= Math.sin(p.heading) * p.speed * dt;
      p.position.z -= Math.cos(p.heading) * p.speed * dt;
    }
    truck.current.position.copy(p.position);
    truck.current.rotation.y = p.heading;
    if (driving && controls) {
      [camera.position, controls.target].forEach(v => v.sub(old).applyAxisAngle(UP, p.heading - oldHeading).add(p.position));
      controls.update();
    }
  });
  return <group ref={truck}>{children}</group>;
}

function CameraViews({ view, inside, lift, pose, zoom, onZoom }) {
  const { camera, controls, gl } = useThree();

  // inside the cab, scrolling zooms in on details
  useEffect(() => {
    if (!inside) return;
    const scroll = e => { e.preventDefault(); onZoom(e.deltaY); };
    gl.domElement.addEventListener("wheel", scroll, { passive: false });
    return () => gl.domElement.removeEventListener("wheel", scroll);
  }, [inside, gl, onZoom]);

  useEffect(() => {
    camera.fov = inside ? zoom : 37;
    camera.updateProjectionMatrix();
  }, [zoom, inside, camera]);
  const wasInside = useRef(false);
  const placed = useRef(false);
  const look = (from, at) => {
    camera.position.copy(toWorld(from, pose.current));
    controls.target.copy(toWorld(at, pose.current));
    controls.update();
  };

  useEffect(() => {
    if (!controls) return;
    camera.fov = inside ? zoom : 37;
    camera.near = inside ? 0.02 : 0.1;
    camera.updateProjectionMatrix();
    if (inside) {
      look(...eye(inside, lift));
    } else if (wasInside.current || !placed.current) {
      look(VIEWS[view?.name] || [5.8, 3.2, -5.8], [0, 1.15, 0]);
    }
    wasInside.current = !!inside;
    placed.current = true;
  }, [inside, lift, controls]);

  useEffect(() => {
    if (view && controls && !inside) look(VIEWS[view.name], [0, 1.15, 0]);
  }, [view]);

  return null;
}

function Headlight({ x, on, night }) {
  const target = useMemo(() => new THREE.Object3D(), []);
  return (
    <>
      <primitive object={target} position={[x * 1.6, 0, -9]} />
      <spotLight
        position={[x, 1.09, -2.5]}
        target={target}
        color="#fff3dc"
        intensity={on ? (night ? 120 : 20) : 0}
        angle={0.5}
        penumbra={0.6}
        distance={30}
        decay={2}
      />
      {on && (
        <mesh position={[x, 1.09, -2.45]} scale={[1, 1.6, 0.3]}>
          <sphereGeometry args={[0.055, 16, 16]} />
          <meshBasicMaterial color="#fffaf0" toneMapped={false} />
        </mesh>
      )}
    </>
  );
}

function Truck({ config, show }) {
  const { scene } = useGLTF(MODEL);
  const body = useMemo(() => makePart(scene, false, config.paint, config.lights, config.cabin), [scene, config.paint, config.lights, config.cabin]);
  const wheels = useMemo(() => makePart(scene, true, config.paint), [scene, config.paint]);

  const doors = useMemo(() => rigDoors(body), [body]);
  const tyres = useMemo(() => rigTyres(wheels), [wheels]);
  const shaker = useRef();
  const helm = useMemo(() => rigSteering(body), [body]);

  useFrame(({ clock }, dt) => {
    doors.forEach(d => {
      d.pivot.rotation.y = THREE.MathUtils.damp(d.pivot.rotation.y, show.doors ? d.side * 1.1 : 0, 4, dt);
      const down = show.windows || show.inside?.startsWith("lean");
      d.panes.forEach(p => {
        p.o.position.y = THREE.MathUtils.damp(p.o.position.y, down ? p.y - 0.5 : p.y, 3, dt);
        p.o.visible = p.y - p.o.position.y < 0.45;
      });
    });
    helm.quaternion.setFromAxisAngle(COLUMN, show.pose.current.steer * 2.5);
    tyres.forEach(t => {
      t.steer.rotation.y = t.w.pos[2] < 0 ? show.pose.current.steer : 0;
      if (show.driving) t.spin.rotateOnAxis(t.axis, -Math.sign(t.w.pos[0]) * dt * show.pose.current.speed * 2.1);
    });
    const amount = show.driving ? 0.0015 : show.engine ? 0.0006 : 0;
    shaker.current.position.y = Math.sin(clock.elapsedTime * (show.driving ? 11 : 28)) * amount;
  });

  return (
    <group scale={SCALE} position={[0, 0, -0.05]}>
      {/* wheels stay on the ground */}
      <primitive object={wheels} />
      {WHEELS.map((w, i) => <Rim key={i} pos={w.pos} axle={straight(w).toArray()} rim={config.rim} driving={show.driving} pose={show.pose} />)}
      {config.addons.rings && WHEELS.map((w, i) => <WheelRing key={"r" + i} pos={w.pos} axle={straight(w).toArray()} pose={show.pose} />)}

      {/* only the body moves with the suspension */}
      <group position={[0, config.lift * 0.6, 0]}>
        <group ref={shaker}>
        <primitive object={body} />
        <Plate name={config.name} position={[0, 0.62, config.addons.bumper ? -3.06 : -2.86]} turn={Math.PI} />
        <Plate name={config.name} position={[0, 0.78, 3.19]} />
        {show.inside && !show.inside.startsWith("lean") && (
          <>
            <DashNote onOpen={show.onNote} />
          </>
        )}
        <Accessories addons={config.addons} lights={config.lights} />
        {/* cabin mood light */}
        <pointLight position={[0, 1.75, -0.35]} color={config.cabin.mood} intensity={1.2} distance={2.2} />
        <Headlight x={-0.77} on={config.lights} night={config.night} />
        <Headlight x={0.79} on={config.lights} night={config.night} />
        <TailLight x={-0.875} on={config.lights} night={config.night} />
        <TailLight x={0.875} on={config.lights} night={config.night} />
        </group>
      </group>
    </group>
  );
}

useGLTF.preload(MODEL);
useEnvironment.preload({ files: TRAIL });

export default function Scene({ config, cinematic, view, inside, doors, engine, driving, onNote, input, pedal, windows, zoom, onZoom }) {
  const pose = useRef({ position: new THREE.Vector3(), heading: 0, steer: 0, speed: 0 });
  const night = config.night;
  return (
    <>
      <Suspense fallback={null}>
        {/* real photo panorama, projected so the ground sits under the tyres */}
        <Environment
          key={night ? "n" : "d"}
          {...(night ? { preset: "night" } : { files: TRAIL })}
          background
          ground={{ height: 7, radius: 60, scale: 90 }}
        />
      </Suspense>
      <Suspense fallback={<Html center>Loading truck…</Html>}>
        <Driver pose={pose} input={input} pedal={pedal} driving={driving}>
          <Truck config={config} show={{ windows, doors, engine, driving, inside, onNote, pose }} />
              {night && config.lights && <Beam />}
          {driving && <Dust />}
          <ContactShadows position={[0, 0.012, 0]} opacity={0.75} scale={12} blur={1.8} far={2} />
        </Driver>
      </Suspense>

      <directionalLight
        position={[7, 12, 6]}
        intensity={night ? 0.15 : 1.6}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-18}
        shadow-camera-right={18}
        shadow-camera-top={18}
        shadow-camera-bottom={-18}
        shadow-bias={-0.0003}
      />

      {/* invisible floor that only catches shadows and headlight beams */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]} receiveShadow>
        <planeGeometry args={[90, 90]} />
        <shadowMaterial transparent opacity={0.3} />
      </mesh>
      {night && <directionalLight position={[-6, 5, -7]} intensity={1.1} color="#9fb8e0" />}
      {night && <hemisphereLight args={["#8ea4c8", "#1a1610", 0.5]} />}
      {!night && <directionalLight position={[-6, 4, -6]} intensity={0.9} />}
      <CameraViews view={view} inside={inside} lift={config.lift} pose={pose} zoom={zoom} onZoom={onZoom} />

      <OrbitControls
        makeDefault
        enableDamping
        autoRotate={cinematic && !inside}
        enableZoom={!inside}
        enablePan={!inside}
        rotateSpeed={inside ? -0.4 : 1}
        autoRotateSpeed={0.7}
        minDistance={inside ? 0.01 : 4}
        maxDistance={inside ? 0.1 : 13}
        minPolarAngle={inside ? 0.7 : 0.35}
        maxPolarAngle={inside ? 2.3 : Math.PI / 2.1}
      />
    </>
  );
}