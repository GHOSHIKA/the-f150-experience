import React, { useCallback, useEffect, useRef, useState } from "react";
import { Canvas } from "@react-three/fiber";
import * as THREE from "three";
import { useProgress } from "@react-three/drei";
import {
  ArrowLeft, Camera, Check, ChevronRight, Lightbulb,
  Moon, Mountain, RotateCcw, Sparkles, Sun, WandSparkles, X
} from "lucide-react";
import Scene from "./Scene";

const PAINTS = [
  { name: "Antimatter Blue", hex: "#263f55" },
  { name: "Oxford White", hex: "#e7e5dc" },
  { name: "Agate Black", hex: "#171a1c" },
  { name: "Carbonized Grey", hex: "#555b5e" },
  { name: "Rapid Red", hex: "#982f31" },
  { name: "Avalanche", hex: "#b9b9ae" },
  { name: "Terrain Sand", hex: "#93856b" },
  { name: "Code Orange", hex: "#d9561a" },
  { name: "Velocity Blue", hex: "#1456b8" },
  { name: "Army Green", hex: "#4b5335" },
  { name: "Storm Grey", hex: "#9aa0a3" },
  { name: "Arctic Camo", hex: "camo" },
  { name: "Shelter Green", hex: "#5d7468" },
  { name: "Ruby Red", hex: "#7c1420" },
  { name: "Argon Blue", hex: "#2f7fd1" },
  { name: "Marsh Gray", hex: "#77796f" },
  { name: "Midnight Purple", hex: "#35214f" }
];

const RIMS = [
  { name: "Milled Cross", hex: "#0b0c0e", accent: "#dfe3e6", spokes: 16, style: "cross" },
  { name: "Orange Porthole", hex: "#141416", accent: "#f2610f", spokes: 8, style: "holes" },
  { name: "Gold Mesh", hex: "#c8962e", accent: "#e0b14a", spokes: 16, style: "mesh" },
  { name: "Red Blade", hex: "#121315", accent: "#d81f26", spokes: 16, style: "blade" },
  { name: "Stealth Split", hex: "#202326", spokes: 7, split: true },
  { name: "Trail Beadlock", hex: "#17191b", spokes: 8, beadlock: "#101113" },
  { name: "Red Beadlock", hex: "#1b1d20", spokes: 6, split: true, beadlock: "#b3171b" }
];

const CABIN = { seat: "#1c1c1e", stitch: "#b3171b", floor: "#141414", mood: "#ffd9a8" };
const CABIN_OPTIONS = [
  ["seat", "Seat leather", ["#1c1c1e", "#6b3f22", "#c9b08a", "#7a1620", "#1d3557", "#d8d8d4"]],
  ["stitch", "Stitching and accents", ["#b3171b", "#f2610f", "#1456b8", "#d4a017", "#e8e8e8"]],
  ["floor", "Carpet", ["#141414", "#3b2a1e", "#4a4d50", "#4a1018"]],
  ["mood", "Mood lighting", ["#ffd9a8", "#2f7fff", "#ff2a4d", "#2cff9a", "#a64dff"]]
];

const DEFAULT = { paint: PAINTS[0].hex, rim: RIMS[0], lift: 0, lights: true, night: false, addons: {}, cabin: CABIN, name: "" };

function honk() {
  const ctx = new AudioContext();
  const gain = ctx.createGain();
  gain.gain.value = 0.12;
  gain.connect(ctx.destination);
  [349, 440].forEach(f => {
    const o = ctx.createOscillator();
    o.type = "sawtooth";
    o.frequency.value = f;
    o.connect(gain);
    o.start();
    o.stop(ctx.currentTime + 0.7);
  });
  setTimeout(() => ctx.close(), 900);
}

// Uses your recordings (public/sounds/idle.m4a and rev.mp3) when present,
// otherwise a synthesised engine.
function makeEngine() {
  const ctx = new AudioContext();
  const out = ctx.createDynamicsCompressor();
  out.connect(ctx.destination);
  const load = url => fetch(url)
    .then(r => r.arrayBuffer())
    .then(data => ctx.decodeAudioData(data))
    .catch(() => null);
  const play = (buffer, loop, volume) => {
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = buffer;
    source.loop = loop;
    gain.gain.value = volume;
    source.connect(gain);
    gain.connect(out);
    source.start();
    return { source, gain };
  };

  // synth: low harmonics, distorted, pulsing like cylinders firing
  const synth = ctx.createGain();
  const filter = ctx.createBiquadFilter();
  const drive = ctx.createWaveShaper();
  const pulse = ctx.createGain();
  drive.curve = Float32Array.from({ length: 1024 }, (_, i) => Math.tanh((i / 512 - 1) * 5));
  filter.frequency.value = 420;
  synth.gain.value = 0.22;
  drive.connect(filter);
  filter.connect(pulse);
  pulse.connect(synth);
  synth.connect(out);
  const tones = [[34, "sawtooth"], [51, "sawtooth"], [68.5, "square"], [102, "sawtooth"]].map(([f, type]) => {
    const o = ctx.createOscillator();
    o.type = type; o.frequency.value = f; o.connect(drive); o.start();
    return [o, f];
  });
  const firing = ctx.createOscillator();
  const depth = ctx.createGain();
  firing.frequency.value = 26;
  depth.gain.value = 0.45;
  firing.connect(depth);
  depth.connect(pulse.gain);
  firing.start();

  let idle = null, rev = null, playing = null, stopped = false;
  load("/sounds/idle.m4a").then(buffer => {
    if (!buffer || stopped) return;
    synth.gain.value = 0;
    idle = play(buffer, true, 0.8);
  });
  load("/sounds/rev.mp3").then(buffer => { rev = buffer; });

  const pitch = (x, time) => {
    const t = ctx.currentTime;
    tones.forEach(([o, f]) => o.frequency.setTargetAtTime(f * x, t, time));
    firing.frequency.setTargetAtTime(26 * x, t, time);
    filter.frequency.setTargetAtTime(420 * x * x, t, time);
    idle?.source.playbackRate.setTargetAtTime(1 + (x - 1) * 0.5, t, time);
  };
  return {
    pitch,
    rev(base) {
      if (rev) {
        playing?.source.stop();
        playing = play(rev, false, 1);
        return;
      }
      pitch(3.4, 0.12);
      setTimeout(() => pitch(base, 0.45), 650);
    },
    stop() { stopped = true; ctx.close(); }
  };
}

function takePhoto(name) {
  const a = document.createElement("a");
  const shot = document.querySelector(".viewer-wrap canvas");
  const poster = document.createElement("canvas");
  poster.width = shot.width;
  poster.height = shot.height + shot.width * 0.16;
  const g = poster.getContext("2d");
  g.fillStyle = "#101711";
  g.fillRect(0, 0, poster.width, poster.height);
  g.drawImage(shot, 0, 0);
  g.fillStyle = "#e8eddf";
  g.textAlign = "center";
  g.font = `bold ${shot.width * 0.065}px sans-serif`;
  g.fillText((name || "MY RAPTOR").toUpperCase(), poster.width / 2, shot.height + shot.width * 0.09);
  g.font = `${shot.width * 0.025}px sans-serif`;
  g.fillText("F-150 RAPTOR, BUILT MY WAY", poster.width / 2, shot.height + shot.width * 0.135);
  a.href = poster.toDataURL("image/png");
  a.download = "my-raptor.png";
  a.click();
}

const ADDONS = [
  ["bumper", "Off-road bumper with LED bar"],
  ["fogs", "Amber fog pods"],
  ["grille", "Grille light bar"],
  ["amber", "Raptor marker lights"],
  ["ditch", "Ditch lights"],
  ["lightbar", "Roof light bar"],
  ["lamps", "Roof spotlights"],
  ["rollbar", "Bed roll bar"],
  ["spare", "Spare wheel"],
  ["glow", "Underglow"],
  ["rings", "Wheel ring lights"],
  ["cab", "Cab marker lights"]
];

// inspired by real builds
const on = (...keys) => Object.fromEntries(keys.map(k => [k, true]));
const BUILDS = [
  ["Black Ops", "#171a1c", "Milled Cross", 0.2, on("bumper", "amber", "lightbar")],
  ["Camo Crawler", "camo", "Trail Beadlock", 0.24, on("bumper", "amber", "lamps", "rollbar", "spare")],
  ["Mud Storm", "#9aa0a3", "Red Blade", 0.14, on("grille", "amber", "fogs", "ditch", "glow")],
  ["Winter White", "#e7e5dc", "Orange Porthole", 0.08, on("amber", "fogs", "ditch")],
  ["Night Show", "#35214f", "Gold Mesh", 0.24, on("rings", "cab", "glow", "lightbar")]
];

const TABS = ["paint", "wheels", "stance", "addons", "cabin", "extras"];

/* Welcome screen */
function Welcome({ onEnter }) {
  const { active } = useProgress();
  return (
    <div className="welcome">
      <div className="welcome-top">
        <span className="brand-mark">F<span>•</span>150</span>
        <span className="edition">A ONE-OF-ONE EXPERIENCE</span>
      </div>
      <div className="welcome-content">
        <p className="eyebrow">BUILT FOR THE OPEN ROAD</p>
        <h1>THE F-150<br /><em>EXPERIENCE.</em></h1>
        <p className="welcome-copy">
          The open trail is calling. Take a closer look, make it yours, and explore every detail.
        </p>
        <button className="primary-cta" onClick={onEnter}>
          ENTER THE EXPERIENCE <ChevronRight size={17} />
        </button>
        <p className="dedication-preview">A little something from a special person.</p>
        <p className="dedication-preview" aria-live="polite">
          {active ? "Getting your truck ready…" : "Your truck is ready."}
        </p>
      </div>
      <div className="welcome-bottom">
        <span>OFF-ROAD PLAYGROUND</span>
        <span>2024–2026 F-150 INSPIRED</span>
      </div>
    </div>
  );
}

function Modal({ title, children, onClose }) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <button className="icon-btn close" onClick={onClose}><X /></button>
        <p className="eyebrow">A LITTLE SURPRISE</p>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

/* Shared build link */
function readSharedBuild() {
  try {
    const encoded = new URLSearchParams(window.location.search).get("build");
    if (!encoded) return DEFAULT;
    const parsed = JSON.parse(decodeURIComponent(escape(atob(encoded))));
    return {
      paint: PAINTS.some(p => p.hex === parsed.paint) ? parsed.paint : DEFAULT.paint,
      rim: RIMS.find(r => r.name === parsed.rim) || DEFAULT.rim,
      lift: Number.isFinite(parsed.lift) ? Math.min(0.24, Math.max(-0.08, parsed.lift)) : DEFAULT.lift,
      lights: typeof parsed.lights === "boolean" ? parsed.lights : DEFAULT.lights,
      addons: Object.fromEntries(ADDONS.map(([key]) => [key, parsed.addons?.[key] === true])),
      cabin: Object.fromEntries(CABIN_OPTIONS.map(([key, , list]) => [key, list.includes(parsed.cabin?.[key]) ? parsed.cabin[key] : CABIN[key]])),
      name: typeof parsed.name === "string" ? parsed.name.slice(0, 12) : "",
      night: typeof parsed.night === "boolean" ? parsed.night : DEFAULT.night
    };
  } catch {
    return DEFAULT;
  }
}

export default function App() {
  const [entered, setEntered] = useState(false);
  const [config, setConfig] = useState(readSharedBuild);
  const [tab, setTab] = useState("paint");
  const [cinematic, setCinematic] = useState(false);
  const [modal, setModal] = useState("");
  const [saved, setSaved] = useState(false);
  const [view, setView] = useState(null);
  const [inside, setInside] = useState(null);
  const [doors, setDoors] = useState(false);
  const [engine, setEngine] = useState(false);
  const [driving, setDriving] = useState(false);
  const [reveal, setReveal] = useState(true); // short fade-in the first time
  const sound = useRef(null);
  const [windows, setWindows] = useState(false);
  const [zoom, setZoom] = useState(75);
  const onZoom = useCallback(delta => setZoom(z => Math.min(90, Math.max(30, z + delta * 0.04))), []);
  const input = useRef(0); // steering: -1 left, 1 right
  const pedal = useRef(0); // 1 accelerate, -1 brake
  const [foot, setFoot] = useState(0);
  const controlsRef = useRef({});
  const [wheel, setWheel] = useState(0);
  const steer = value => { input.current = value; setWheel(value); };

  useEffect(() => {
    const key = e => {
      if (e.target.tagName === "INPUT" && e.target.type !== "range") return;
      const k = e.key.toLowerCase();
      const gas = k === "arrowup" || k === "w" ? 1 : k === "arrowdown" || k === "s" ? -1 : 0;
      if (gas) {
        e.preventDefault();
        controlsRef.current.press?.(e.type === "keydown" ? gas : 0);
        return;
      }
      const dir = k === "arrowleft" || k === "a" ? -1 : k === "arrowright" || k === "d" ? 1 : 0;
      if (!dir) return;
      e.preventDefault();
      steer(e.type === "keydown" ? dir : 0);
    };
    window.addEventListener("keydown", key);
    window.addEventListener("keyup", key);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("keyup", key);
    };
  }, []);
  const { active: loading } = useProgress();

  useEffect(() => {
    if (!entered || !reveal || loading) return;
    const timer = setTimeout(() => setReveal(false), 2500);
    return () => clearTimeout(timer);
  }, [entered, reveal, loading]);

  useEffect(() => () => sound.current?.stop(), []);

  const toggleEngine = () => {
    if (engine) {
      sound.current?.stop();
      sound.current = null;
      setDriving(false);
    } else {
      sound.current = makeEngine();
      sound.current.rev(1);
      update("lights", true);
    }
    setEngine(!engine);
  };

  const press = value => {
    if (value === pedal.current) return;
    // start driving first, because that resets the pedals
    if (value > 0 && !driving) toggleDrive();
    pedal.current = value;
    setFoot(value);
    if (value > 0) {
      sound.current?.rev(2.8);
      sound.current?.pitch(2.8, 0.7);
    } else if (driving) {
      sound.current?.pitch(value < 0 ? 1 : 1.8, 0.5);
    }
  };
  controlsRef.current.press = press; // so the keyboard always calls the latest one

  const toggleDrive = () => {
    pedal.current = 0;
    setFoot(0);
    if (!engine) toggleEngine();
    setDoors(false);
    sound.current?.pitch(driving ? 1 : 1.8, 0.6);
    setDriving(!driving);
  };
  const [dedication] = useState(
    "Some things are better experienced than explained. I hope this brings a little joy to your day."
  );

  const update = (key, value) => {
    setConfig(c => ({ ...c, [key]: value }));
    setSaved(false);
  };

  const restore = () => {
    setConfig(DEFAULT);
    setSaved(false);
  };

  const saveBuild = () => {
    const payload = { ...config, rim: config.rim.name };
    const url = new URL(window.location.href);
    url.searchParams.set("build", btoa(unescape(encodeURIComponent(JSON.stringify(payload)))));
    if (navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(url.toString())
        .then(() => setSaved(true))
        .catch(() => setModal("share"));
    } else {
      setModal("share");
    }
  };

  const toggleOrbit = () => setCinematic(v => !v);
  const closeModal = () => setModal("");

  if (!entered) {
    return <Welcome onEnter={() => setEntered(true)} />;
  }

  return (
    <main className="app-shell">
      <style>{`.tabs{grid-template-columns:repeat(3,1fr)!important}
        .action-bar{position:absolute;z-index:2;left:12px;bottom:52px;display:flex;flex-wrap:wrap;gap:6px}
        .action-bar button{background:#cbd7b5;color:#1a251b;border:0;padding:9px 13px;font-size:11px;font-weight:700}
        .reveal{position:absolute;inset:0;z-index:1;pointer-events:none;background:#000;color:#e8eddf;display:flex;align-items:center;justify-content:center;font-size:20px}
        .reveal.fade{animation:lift 2.5s ease-in forwards}
        @keyframes lift{0%,30%{opacity:1}100%{opacity:0}}
        .cab-bar{position:absolute;z-index:2;left:12px;top:44px;display:flex;flex-direction:column;align-items:flex-start;gap:5px}
        .cab-bar button,.cab-bar label{background:#101810cc;color:#fff;border:1px solid #ffffff55;padding:5px 9px;font-size:10px}
        .cab-bar button.active{background:#cbd7b5;color:#1a251b}
        .cab-bar label{display:flex;align-items:center;gap:6px}
        .cab-bar input{width:80px}
        .pedals{position:absolute;z-index:2;right:12px;bottom:130px;display:flex;flex-direction:column;gap:8px}
        .steering{position:absolute;z-index:2;right:12px;bottom:72px;display:flex;gap:8px}
        .pedals button,.steering button{background:#101810cc;border:1px solid #ffffff88;color:#fff;font-size:13px;padding:14px 18px;touch-action:none;user-select:none;-webkit-user-select:none}
        .pedals button.held,.steering button.held{background:#cbd7b5;color:#1a251b}
        .hero-strip{display:none}
        .garage-layout{padding-top:12px}
        @media(min-width:901px){.garage-layout{height:calc(100vh - 85px)}.viewer-wrap{height:100%}.customizer{overflow-y:auto;min-height:0}}
        @media(max-width:900px){.viewer-wrap{position:sticky;top:0;z-index:5;height:55vh;min-height:320px}}
        .view-bar{position:absolute;z-index:2;right:12px;top:12px;max-width:60%;justify-content:flex-end;display:flex;flex-wrap:wrap;gap:6px}
        .view-bar button{background:#101810aa;color:#fff;border:1px solid #ffffff55;padding:5px 9px;font-size:10px}`}</style>
      <header className="app-header">
        <button className="back-link" onClick={() => setEntered(false)}>
          <ArrowLeft size={16} /> THE F-150 EXPERIENCE
        </button>
        <div className="header-actions">
          <button className="icon-btn" title="Day / night" onClick={() => update("night", !config.night)}>
            {config.night ? <Sun /> : <Moon />}
          </button>
          <button className="icon-btn" title="Cinematic orbit" onClick={toggleOrbit}><Camera /></button>
          <button className="icon-btn" title="Surprises" onClick={() => setModal("dedication")}>
            <Sparkles />
          </button>
        </div>
      </header>

      <section className="hero-strip">
        <div>
          <p className="eyebrow">YOUR OFF-ROAD PLAYGROUND</p>
          <h1>Make the trail <em>yours.</em></h1>
        </div>
        <p>Explore the truck. Change the details. Find your favourite setup.</p>
      </section>

      <section className="garage-layout">
        <div className="viewer-wrap">
          <div className="scene-tag">
            <span className="live-dot" />
            LIVE VEHICLE VIEW
            <span className="tag-divider">/</span>
            {config.night ? "AFTER DARK" : "WILDERNESS TRAIL"}
          </div>

          <Canvas
            shadows
            dpr={[1, 1.7]}
            // The truck faces -Z, so start from its front corner.
            camera={{ position: [5.8, 3.2, -5.8], fov: 37, near: 0.1, far: 200 }}
            gl={{ antialias: true,
              preserveDrawingBuffer: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.15 }}
          >
            <Scene config={config} cinematic={cinematic} view={view} inside={inside}
              doors={doors} engine={engine} driving={driving} onNote={() => setModal("dedication")} input={input} pedal={pedal}
              windows={windows} zoom={zoom} onZoom={onZoom} />
          </Canvas>

          {reveal && (
            <div className={loading ? "reveal" : "reveal fade"}>
              {loading ? "Getting your truck ready…" : "Meet your Raptor"}
            </div>
          )}
          <div className="action-bar">
            <button onClick={toggleEngine}>{engine ? "Stop engine" : "Start engine"}</button>
            {engine && <button onClick={() => sound.current?.rev(driving ? 1.8 : 1)}>Rev</button>}
            <button onClick={toggleDrive}>{driving ? "Stop" : "Drive"}</button>
            {!driving && <button onClick={() => setDoors(!doors)}>{doors ? "Close doors" : "Open doors"}</button>}
          </div>
          <div className="pedals">
            {[[1, "▲ Gas"], [-1, "▼ Brake"]].map(([value, label]) => (
              <button
                key={value}
                className={foot === value ? "held" : ""}
                onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); press(value); }}
                onPointerUp={() => press(0)}
                onPointerCancel={() => press(0)}
                onContextMenu={e => e.preventDefault()}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="steering">
            {[[-1, "◀ Left"], [1, "Right ▶"]].map(([dir, label]) => (
              <button
                key={dir}
                className={wheel === dir ? "held" : ""}
                onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); steer(dir); }}
                onPointerUp={() => steer(0)}
                onPointerCancel={() => steer(0)}
                onContextMenu={e => e.preventDefault()}
              >
                {label}
              </button>
            ))}
          </div>
          {inside && (
            <div className="cab-bar">
              {[["driver", "Driver"], ["passenger", "Passenger"], ["back", "Back"], ["leanLeft", "Lean out left"], ["leanRight", "Lean out right"]].map(([key, label]) => (
                <button key={key} className={inside === key ? "active" : ""} onClick={() => { setInside(key); setZoom(75); }}>{label}</button>
              ))}
              <button onClick={() => setWindows(!windows)}>{windows ? "Windows up" : "Windows down"}</button>
              <button onClick={() => setInside(null)}>Step out</button>
              <label>Zoom
                <input type="range" min="30" max="90" value={120 - zoom} onChange={e => setZoom(120 - Number(e.target.value))} />
              </label>
            </div>
          )}
          <div className="view-bar">
            {["Front", "Side", "Rear", "Wheel"].map(name => (
              <button key={name} onClick={() => { setCinematic(false); setInside(null); setView({ name }); }}>{name}</button>
            ))}
            <button onClick={() => setInside("driver")}>Driver seat</button>
            <button onClick={() => setInside("back")}>Back seat</button>
            <button onClick={honk}>Horn</button>
            <button onClick={() => takePhoto(config.name)}>Save photo</button>
          </div>

          <div className="viewer-bottom">
            <span>DRAG TO ORBIT</span>
            <span>SCROLL TO ZOOM</span>
            <button onClick={toggleOrbit}>
              {cinematic ? "STOP ORBIT" : "CINEMATIC ORBIT"} <RotateCcw size={13} />
            </button>
          </div>
        </div>

        <aside className="customizer">
          <div className="customizer-head">
            <div>
              <p className="eyebrow">CONFIGURATION STUDIO</p>
              <h2>Your build</h2>
            </div>
            <button className="reset" onClick={restore}><RotateCcw size={14} /> RESET</button>
          </div>

          <div className="tabs">
            {TABS.map(t => (
              <button key={t} className={tab === t ? "active" : ""} onClick={() => setTab(t)}>
                {t.toUpperCase()}
              </button>
            ))}
          </div>

          {tab === "paint" && (
            <div className="control-content">
              <h3>Choose your finish</h3>
              <p className="muted">A fresh coat changes the whole character.</p>
              <div className="paint-grid">
                {PAINTS.map(p => (
                  <button
                    key={p.hex}
                    className={`paint-choice ${config.paint === p.hex ? "chosen" : ""}`}
                    onClick={() => update("paint", p.hex)}
                  >
                    <span style={{ background: p.hex === "camo" ? "repeating-linear-gradient(45deg,#777 0 5px,#333 5px 10px,#aaa 10px 14px)" : p.hex }} />
                    {p.name}
                    {config.paint === p.hex && <Check size={14} />}
                  </button>
                ))}
              </div>
            </div>
          )}

          {tab === "wheels" && (
            <div className="control-content">
              <h3>Pick your wheels</h3>
              <p className="muted">Choose a finish and spoke pattern.</p>
              <div className="rim-list">
                {RIMS.map(r => (
                  <button
                    key={r.name}
                    className={`rim-choice ${config.rim.name === r.name ? "chosen" : ""}`}
                    onClick={() => update("rim", r)}
                  >
                    <span className="rim-preview" style={{ "--rim": r.hex }}>
                      {Array.from({ length: r.spokes }).map((_, i) => (
                        <i key={i} style={{ transform: `rotate(${i * 360 / r.spokes}deg)` }} />
                      ))}
                    </span>
                    <span>
                      <b>{r.name}</b>
                      <small>{r.style ? "Custom forged look" : `${r.spokes}-spoke alloy design`}</small>
                    </span>
                    {config.rim.name === r.name && <Check size={15} />}
                  </button>
                ))}
              </div>
            </div>
          )}

          {tab === "stance" && (
            <div className="control-content">
              <h3>Set the stance</h3>
              <p className="muted">Experiment with the ride height.</p>
              <div className="slider-label">
                <span>LOWERED</span>
                <b>{config.lift === 0 ? "FACTORY" : config.lift > 0 ? "LIFTED" : "LOWERED"}</b>
                <span>LIFTED</span>
              </div>
              <input
                className="range"
                type="range"
                min="-0.08"
                max="0.24"
                step="0.01"
                value={config.lift}
                onChange={e => update("lift", Number(e.target.value))}
              />
              <button className="subtle-button" onClick={() => update("lift", 0)}>
                Return to factory height
              </button>
            </div>
          )}

          {tab === "addons" && (
            <div className="control-content">
              <h3>Dream builds</h3>
              <p className="muted">One tap, then tweak it your way.</p>
              <div className="paint-grid">
                {BUILDS.map(([name, paint, rimName, lift, addons]) => (
                  <button
                    key={name}
                    className="paint-choice"
                    onClick={() => {
                      setConfig(c => ({ ...c, paint, rim: RIMS.find(r => r.name === rimName), lift, addons, lights: true }));
                      setSaved(false);
                    }}
                  >
                    {name}
                  </button>
                ))}
              </div>
              <h3 style={{ marginTop: 18 }}>Gear it up</h3>
              <p className="muted">Bolt on some trail hardware.</p>
              {ADDONS.map(([key, label]) => (
                <button
                  key={key}
                  className="setting-row"
                  onClick={() => update("addons", { ...config.addons, [key]: !config.addons[key] })}
                >
                  <span>{label}</span>
                  <b>{config.addons[key] ? "ON" : "OFF"}</b>
                </button>
              ))}
            </div>
          )}

          {tab === "cabin" && (
            <div className="control-content">
              <h3>Step inside</h3>
              <p className="muted">Sit down, drag to look around, and make it yours.</p>
              <button className="subtle-button" style={{ marginTop: 0 }} onClick={() => setInside(inside ? null : "driver")}>
                {inside ? "Step back out" : "Sit in the driver seat"}
              </button>
              {CABIN_OPTIONS.map(([key, label, list]) => (
                <div key={key}>
                  <p className="muted" style={{ margin: "14px 0 6px" }}>{label}</p>
                  {list.map(colour => (
                    <button
                      key={colour}
                      aria-label={`${label} ${colour}`}
                      onClick={() => update("cabin", { ...config.cabin, [key]: colour })}
                      style={{ width: 28, height: 28, marginRight: 7, borderRadius: "50%", background: colour,
                        border: config.cabin[key] === colour ? "3px solid #c4d0a9" : "1px solid #ffffff55" }}
                    />
                  ))}
                </div>
              ))}
            </div>
          )}

          {tab === "extras" && (
            <div className="control-content">
              <h3>Name your truck</h3>
              <p className="muted">It goes on the number plates and your saved poster.</p>
              <input
                value={config.name}
                maxLength={12}
                placeholder="Type a name"
                onChange={e => update("name", e.target.value)}
                style={{ width: "100%", padding: 11, marginBottom: 18, background: "#222e24", color: "#fff", border: "1px solid #ffffff40" }}
              />
              <h3>Set the scene</h3>
              <p className="muted">A couple of finishing touches.</p>
              <button className="setting-row" onClick={() => update("lights", !config.lights)}>
                <span><Lightbulb size={17} /> Headlights</span>
                <b>{config.lights ? "ON" : "OFF"}</b>
              </button>
              <button className="setting-row" onClick={() => update("night", !config.night)}>
                <span>
                  {config.night ? <Sun size={17} /> : <Moon size={17} />}
                  {config.night ? "Daytime" : "Night drive"}
                </span>
                <b>{config.night ? "NIGHT" : "DAY"}</b>
              </button>
              <button className="setting-row" onClick={toggleOrbit}>
                <span><Camera size={17} /> Camera orbit</span>
                <b>{cinematic ? "ON" : "OFF"}</b>
              </button>
            </div>
          )}

          <div className="customizer-footer">
            <button className="save-button" onClick={saveBuild}>
              <Check size={16} />
              {saved ? "BUILD LINK COPIED" : "SHARE THIS BUILD"}
            </button>
            <p>Share a link to this setup. Your friend can open it and explore.</p>
          </div>
        </aside>
      </section>

      <section className="discovery-row">
        <button onClick={() => setModal("dedication")}>
          <Sparkles />
          <span><b>A note for you</b><small>There's a personal message waiting.</small></span>
          <ChevronRight />
        </button>
        <button onClick={() => setModal("secret")}>
          <Mountain />
          <span><b>Trail-side secret</b><small>Something tucked away for explorers.</small></span>
          <ChevronRight />
        </button>
        <button onClick={() => setModal("share")}>
          <WandSparkles />
          <span><b>Share the experience</b><small>Send this little adventure to someone.</small></span>
          <ChevronRight />
        </button>
      </section>

      {modal === "dedication" && (
        <Modal title="Made for you." onClose={closeModal}>
          <p className="dedication-text">{dedication}</p>
          <p className="muted">From a special person.</p>
          <button className="primary-cta compact" onClick={closeModal}>
            BACK TO THE TRUCK <ChevronRight size={16} />
          </button>
        </Modal>
      )}

      {modal === "secret" && (
        <Modal title="You found the trail marker." onClose={closeModal}>
          <div className="secret-mark">
            <Mountain size={42} />
            <span>KEEP EXPLORING</span>
          </div>
          <p className="dedication-text">
            The best part isn't always the destination. Sometimes it's having something fun to explore.
          </p>
          <button
            className="primary-cta compact"
            onClick={() => {
              closeModal();
              setCinematic(true);
            }}
          >
            TAKE A CLOSER LOOK <ChevronRight size={16} />
          </button>
        </Modal>
      )}

      {modal === "share" && (
        <Modal title="Make it theirs, too." onClose={closeModal}>
          <p className="muted">
            Your project can be shared as a public website after deployment. You can also share a
            link to a particular vehicle setup once the site is online.
          </p>
          <button className="primary-cta compact" onClick={closeModal}>
            GOT IT <Check size={16} />
          </button>
        </Modal>
      )}

    </main>
  );
}