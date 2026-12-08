/* The virtual pet in 3D (js/pet.js uses it when WebGL works; otherwise a still picture stays).
 * Each animal is sculpted here, in the page, from soft shapes that melt into one body (js/pet-sculpt.js),
 * given a skeleton, a coat of fur, real eyes with lids, and then posed bone by bone: it sits, breathes,
 * blinks, follows the pointer, walks with a proper four-legged gait, lies down to sleep, and has moves of its own.
 * Nothing is downloaded but three.js itself (vendor/), and nothing here is sent anywhere. */
import * as THREE from "../vendor/three.module.min.js";
import { sculptKind, lin as linear } from "./pet-sculpt.js";
import { KINDS } from "./pet-kinds.js";

const TAU = Math.PI * 2;
// moves that can be done from where the pet sits; the rest make it stand up first
const SEATED = ["wave", "yawn", "eat", "lookaround", "shake", "headbang", "beg"];
const ease = (x) => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2);
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
// a bump that goes 0 → 1 → 0 between a and b
const hump = (p, a, b) => (p <= a || p >= b ? 0 : Math.sin(((p - a) / (b - a)) * Math.PI));
// 0 before a, 1 after b, eased in between
const step = (p, a, b) => ease(clamp((p - a) / (b - a)));

// The moves each animal knows. "hop", "eat", "yawn" and "walk" are shared and played by Rubi itself.
export const MOVES = {
	cat: ["pounce", "stretch", "spin", "chase", "wave", "roll", "lookaround", "turn", "yawn", "flip"],
	dog: ["zoomies", "flip", "beg", "shake", "spin", "wave", "roll", "chase", "turn", "dance"],
	parrot: ["dance", "flap", "headbang", "spin", "turn", "lookaround", "wave", "flip"],
	rabbit: ["binky", "flop", "hophop", "spin", "lookaround", "beg", "turn", "stretch"],
	fox: ["chase", "pounce", "flip", "zoomies", "spin", "turn", "stretch", "wave"],
	panda: ["roll", "wobble", "dance", "wave", "beg", "yawn", "spin", "flop"],
	penguin: ["waddle", "slide", "flap", "dance", "spin", "turn", "wobble", "lookaround"],
	hamster: ["roll", "zoomies", "beg", "spin", "hophop", "wave", "chase", "yawn"],
};
export const LEN = { pounce: 1.3, stretch: 2.2, spin: 1.2, chase: 2, wave: 2, roll: 1.8, lookaround: 2.6, turn: 2.4, yawn: 2.2, flip: 1.2, zoomies: 2.4, beg: 2.2, shake: 1.4, dance: 2.6, flap: 1.8, headbang: 1.8, binky: 1.2, flop: 2.6, hophop: 1.6, wobble: 1.8, waddle: 2.4, slide: 2.4, hop: 0.7, eat: 1.8, jump: 1 };

/* ---------- shared pieces: the light around the pet, shadow, fur ---------- */
let blobTex = null;
function blob() {
	if (blobTex) return blobTex;
	const c = document.createElement("canvas");
	c.width = c.height = 64;
	const g = c.getContext("2d"), r = g.createRadialGradient(32, 32, 2, 32, 32, 32);
	r.addColorStop(0, "rgba(0,0,0,.45)"); r.addColorStop(0.55, "rgba(0,0,0,.2)"); r.addColorStop(1, "rgba(0,0,0,0)");
	g.fillStyle = r; g.fillRect(0, 0, 64, 64);
	blobTex = new THREE.CanvasTexture(c);
	return blobTex;
}
/** A soft room of light for reflections in the eyes and the sheen on the coat. */
function roomScene() {
	const s = new THREE.Scene();
	const box = (c, pos, size) => { const m = new THREE.Mesh(new THREE.BoxGeometry(...size), new THREE.MeshBasicMaterial({ color: c })); m.position.set(...pos); s.add(m); };
	s.background = new THREE.Color(0x60656e);
	box(0xffffff, [0, 6, 3], [8, 0.2, 4]); // a big window light above and in front
	box(0xfff2dc, [-6, 2, 4], [0.2, 3, 3]);
	box(0xc8dcff, [6, 3, -3], [0.2, 3, 4]);
	box(0x3c3a38, [0, -3, 0], [20, 0.2, 20]);
	return s;
}

/** Fur: the body is drawn several times, each shell a little further out, keeping only the strands. */
function furMaterial(base, { level = 0, len = 0.03, dens = 90, grav = 0.25, color = null } = {}) {
	const m = base.clone();
	if (color) m.color = new THREE.Color(color);
	m.userData.fur = { uLvl: { value: level }, uLen: { value: len }, uDens: { value: dens }, uGrav: { value: grav } };
	m.onBeforeCompile = (sh) => {
		Object.assign(sh.uniforms, m.userData.fur);
		sh.vertexShader = sh.vertexShader
			.replace("#include <common>", "#include <common>\nuniform float uLvl; uniform float uLen; uniform float uGrav;\nvarying vec3 vRest;")
			.replace("#include <skinning_vertex>", "#include <skinning_vertex>\nvRest = position;\ntransformed += normalize(objectNormal) * uLen * uLvl;\ntransformed.y -= uGrav * uLen * uLvl * uLvl;");
		sh.fragmentShader = sh.fragmentShader
			.replace("#include <common>", `#include <common>
uniform float uLvl; uniform float uDens; varying vec3 vRest;
float fh(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float strand(vec3 q) { vec3 c = floor(q); vec3 f = fract(q) - 0.5; vec3 o = vec3(fh(c), fh(c + 11.3), fh(c + 27.1)) - 0.5; return length(f - o * 0.55) / (0.75 + 0.5 * fh(c + 3.7)); }`)
			.replace("#include <clipping_planes_fragment>", `#include <clipping_planes_fragment>
if (uLvl > 0.0) {
	vec3 q = vRest * uDens;
	float d = min(strand(q), strand(q * 1.41 + vec3(5.3, 1.7, 9.1)));
	if (d > 0.6 * (1.0 - uLvl)) discard;
}`)
			.replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb *= mix(0.78, 1.04, sqrt(uLvl));");
	};
	m.customProgramCacheKey = () => "fur";
	return m;
}

/** An eye: an iris painted on the front of a glossy ball, a little light caught in it. */
function eyeTexture(iris, pupil, scl) {
	const S = 256, c = document.createElement("canvas");
	c.width = c.height = S;
	const g = c.getContext("2d");
	g.fillStyle = scl; g.fillRect(0, 0, S, S);
	const R = S * 0.42, cx = S / 2;
	const gr = g.createRadialGradient(cx, cx, R * 0.15, cx, cx, R);
	gr.addColorStop(0, iris[0]); gr.addColorStop(0.55, iris[1]); gr.addColorStop(0.92, iris[2] || iris[1]); gr.addColorStop(1, "#140d08");
	g.fillStyle = gr; g.beginPath(); g.arc(cx, cx, R, 0, TAU); g.fill();
	// fine lines in the iris
	g.globalAlpha = 0.22;
	for (let i = 0; i < 90; i++) {
		const a = (i / 90) * TAU + Math.random() * 0.05, r0 = R * (0.3 + Math.random() * 0.15), r1 = R * (0.75 + Math.random() * 0.22);
		g.strokeStyle = Math.random() < 0.5 ? "#000" : "#fff";
		g.lineWidth = 1 + Math.random();
		g.beginPath(); g.moveTo(cx + Math.cos(a) * r0, cx + Math.sin(a) * r0); g.lineTo(cx + Math.cos(a) * r1, cx + Math.sin(a) * r1); g.stroke();
	}
	g.globalAlpha = 1;
	g.fillStyle = "#050404";
	g.beginPath();
	if (pupil === "slit") g.ellipse(cx, cx, R * 0.16, R * 0.62, 0, 0, TAU);
	else if (pupil === "wide") g.ellipse(cx, cx, R * 0.62, R * 0.4, 0, 0, TAU);
	else g.arc(cx, cx, R * (pupil === "big" ? 0.7 : 0.42), 0, TAU);
	g.fill();
	const t = new THREE.CanvasTexture(c);
	t.colorSpace = THREE.SRGBColorSpace;
	return t;
}
function eyeGeometry(r) {
	const geo = new THREE.SphereGeometry(r, 36, 24);
	const p = geo.attributes.position, uv = geo.attributes.uv;
	for (let i = 0; i < p.count; i++) {
		const x = p.getX(i) / r, y = p.getY(i) / r, z = p.getZ(i) / r;
		if (z > 0) uv.setXY(i, 0.5 + x * 0.5, 0.5 + y * 0.5); else uv.setXY(i, 0.02, 0.02);
	}
	return geo;
}

/* ---------- building an animal once per kind (kept for the next time) ---------- */
const built = new Map();
function geometryOf(m, skinned) {
	const g = new THREE.BufferGeometry();
	g.setAttribute("position", new THREE.BufferAttribute(m.position, 3));
	g.setAttribute("normal", new THREE.BufferAttribute(m.normal, 3));
	g.setAttribute("color", new THREE.BufferAttribute(m.color, 3));
	if (skinned) {
		g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(m.skinIndex, 4));
		g.setAttribute("skinWeight", new THREE.BufferAttribute(m.skinWeight, 4));
	}
	g.setIndex(new THREE.BufferAttribute(m.index, 1));
	g.computeBoundingSphere();
	return g;
}
// The sculpting takes most of a second, so it runs in a worker; if workers fail, here instead.
let worker = null, jobs = 0;
const waiting = new Map();
function sculptAway(kind) {
	if (worker === null) {
		try {
			worker = new Worker(new URL("./pet-worker.js", import.meta.url), { type: "module" });
			worker.onmessage = ({ data }) => { const w = waiting.get(data.id); waiting.delete(data.id); if (w) data.error ? w.no(new Error(data.error)) : w.ok(data); };
			worker.onerror = (e) => { e.preventDefault?.(); worker = false; for (const w of waiting.values()) w.no(new Error("worker")); waiting.clear(); };
		} catch { worker = false; }
	}
	if (!worker) return Promise.reject(new Error("no worker"));
	const id = ++jobs;
	return new Promise((ok, no) => { waiting.set(id, { ok, no }); worker.postMessage({ id, kind }); });
}
function buildKind(kind) {
	if (built.has(kind)) return built.get(kind);
	const p = sculptAway(kind)
		.catch(() => sculptKind(KINDS[kind](linear)))
		.then(({ body, parts }) => ({ body: geometryOf(body, true), parts: parts.map((m) => geometryOf(m, false)) }));
	built.set(kind, p);
	p.catch(() => built.delete(kind));
	return p;
}

/** WebGL is there and works (checked once). */
let okGL = null;
export function supported() {
	if (okGL !== null) return okGL;
	try { const c = document.createElement("canvas"); okGL = !!(c.getContext("webgl2") || c.getContext("webgl")); } catch { okGL = false; }
	return okGL;
}

class Pet3D {
	constructor(host, { kind = "cat", mood = "happy", level = 1, still = false, face = 1 } = {}) {
		this.host = host;
		this.still = still;
		this.face = face;
		this.canvas = document.createElement("canvas");
		this.canvas.className = "pet-3d";
		this.canvas.setAttribute("aria-hidden", "true");
		host.append(this.canvas);
		const R = (this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: true, powerPreference: "low-power", preserveDrawingBuffer: !!still }));
		R.setClearColor(0x000000, 0);
		R.toneMapping = THREE.ACESFilmicToneMapping;
		R.toneMappingExposure = 1.05;
		this.scene = new THREE.Scene();
		const pm = new THREE.PMREMGenerator(R);
		this.env = pm.fromScene(roomScene(), 0.04).texture;
		pm.dispose();
		this.scene.environment = this.env;
		this.scene.environmentIntensity = 0.55;
		this.camera = new THREE.PerspectiveCamera(22, 1, 0.1, 50);
		this.scene.add(new THREE.HemisphereLight(0xfff8f0, 0x8a7a68, 1.1));
		const key = new THREE.DirectionalLight(0xfff4e6, 2.4);
		key.position.set(-2.5, 5, 4);
		this.scene.add(key);
		const rim = new THREE.DirectionalLight(0xcfe0ff, 1.6);
		rim.position.set(3, 3, -4);
		this.scene.add(rim);
		this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: blob(), transparent: true, depthWrite: false }));
		this.shadow.rotation.x = -Math.PI / 2;
		this.shadow.position.y = 0.002;
		this.scene.add(this.shadow);
		this.look = { x: 0, y: 0, tx: 0, ty: 0 };
		this.post = {};
		this.move = null;
		this.walkState = null;
		this.blinkAt = 1.5;
		this.t = 0;
		this.last = performance.now();
		this.kind = KINDS[kind] ? kind : "cat"; this.mood = mood; this.level = level;
		this.build();
		this.resize();
		this.ro = new ResizeObserver(() => this.resize());
		this.ro.observe(host);
		this.frame = this.frame.bind(this);
		this.raf = requestAnimationFrame(this.frame);
	}
	resize() {
		const r = this.canvas.getBoundingClientRect();
		if (!r.width) return;
		this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
		this.renderer.setSize(r.width, r.height, false);
		this.camera.aspect = r.width / r.height;
		this.camera.updateProjectionMatrix();
		this.draw();
	}
	/** Change the animal, its mood or level (rebuilds only when something changed). */
	set({ kind = this.kind, mood = this.mood, level = this.level } = {}) {
		if (kind === this.kind && mood === this.mood && level === this.level && this.def) return;
		const sameBody = kind === this.kind && this.def;
		this.kind = KINDS[kind] ? kind : "cat"; this.mood = mood; this.level = level;
		if (!sameBody) return this.build();
		if (!this.root) return;
		this.dress();
		this.pose();
		this.draw();
	}
	/** Resolves once the body is built and drawn. */
	get ready() { return this._ready; }
	/** Which way the pet faces when it rests: 1 to the right of the screen, -1 to the left. */
	setFace(f) { this.face = f >= 0 ? 1 : -1; this.wake(); }

	/* ---------- the body ---------- */
	build() {
		// what it looks like and how it poses is quick to make; the sculpted body comes a moment later
		const kind = this.kind, token = (this.token = {});
		this.def = KINDS[kind](linear);
		this.names = this.def.bones.map((b) => b[0]);
		this._ready = buildKind(kind).then((K) => {
			if (this.token !== token || this.gone) return;
			this.assemble(K);
			this.dress();
			this.pose();
			this.draw();
		});
		this._ready.catch((e) => console.warn("pet", e));
		return this._ready;
	}
	assemble(K) {
		if (this.root) { this.scene.remove(this.root); this.disposeMats(); }
		const def = this.def;
		K = { ...K, names: this.names, parts: K.parts.map((geo, i) => ({ ...def.parts[i], geo })) };
		this.mats = [];
		const root = (this.root = new THREE.Group());
		const scale = def.scale || 1;
		root.scale.setScalar(scale);
		this.scene.add(root);
		// the skeleton: bones at their places, all turned to nothing at rest
		const bones = (this.bones = {});
		const world = {};
		for (const [name, at, parent] of def.bones) {
			const b = new THREE.Bone();
			b.name = name;
			world[name] = at;
			const pw = parent ? world[parent] : [0, 0, 0];
			b.position.set(at[0] - pw[0], at[1] - pw[1], at[2] - pw[2]);
			b.userData.rest = b.position.clone();
			(parent ? bones[parent] : root).add(b);
			bones[name] = b;
		}
		this.world = world;
		const skeleton = new THREE.Skeleton(K.names.map((n) => bones[n]));
		root.updateMatrixWorld(true);
		const fur = def.fur || { len: 0.03, dens: 90, shells: 10 };
		const baseMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: fur.rough ?? 0.88, metalness: 0 });
		this.mats.push(baseMat);
		const shells = window.PET_SHELLS ?? fur.shells ?? 10;
		const addSkinned = (lvl) => {
			const m = furMaterial(baseMat, { level: lvl, len: fur.len, dens: fur.dens, grav: fur.grav ?? 0.3 });
			this.mats.push(m);
			const mesh = new THREE.SkinnedMesh(K.body, m);
			mesh.frustumCulled = false;
			root.add(mesh);
			mesh.bind(skeleton);
			return mesh;
		};
		addSkinned(0);
		for (let i = 1; i <= shells; i++) addSkinned(i / shells);
		// the parts that move as one piece with a bone: ears, jaw, nose
		for (const p of K.parts) {
			const bone = bones[p.bone], at = world[p.bone];
			const holder = new THREE.Group();
			holder.position.set(-at[0], -at[1], -at[2]);
			bone.add(holder);
			const pf = p.fur === false ? null : { ...fur, ...(p.fur || {}) };
			const pm = p.mat ? new THREE.MeshPhysicalMaterial({ vertexColors: true, ...p.mat }) : baseMat;
			if (p.mat) this.mats.push(pm);
			const m0 = pf ? furMaterial(pm, { level: 0, len: pf.len, dens: pf.dens, grav: 0 }) : pm;
			if (pf) this.mats.push(m0);
			holder.add(new THREE.Mesh(p.geo, m0));
			if (pf) for (let i = 1; i <= (pf.shells ?? shells); i++) {
				const m = furMaterial(pm, { level: i / (pf.shells ?? shells), len: pf.len, dens: pf.dens, grav: 0 });
				this.mats.push(m);
				holder.add(new THREE.Mesh(p.geo, m));
			}
			if (p.name) this[p.name] = holder;
		}
		// eyes with lids
		const E = def.eye;
		this.eyes = [];
		const eyeMat = new THREE.MeshPhysicalMaterial({ map: eyeTexture(E.iris, E.pupil, E.sclera || "#2a1d14"), roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.02 });
		const glint = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 });
		const lidMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(E.lid), roughness: 0.9 });
		this.mats.push(eyeMat, glint, lidMat);
		const eg = eyeGeometry(E.r);
		const upper = new THREE.SphereGeometry(E.r * 1.06, 28, 10, 0, TAU, 0, Math.PI / 2);
		const lower = new THREE.SphereGeometry(E.r * 1.04, 28, 10, 0, TAU, Math.PI / 2, Math.PI / 2);
				for (const s of [-1, 1]) {
			const holder = new THREE.Group();
			const at = world[E.bone || "head"];
			holder.position.set(s * E.at[0] - at[0], E.at[1] - at[1], E.at[2] - at[2]);
			holder.rotation.set(E.tilt?.[0] || 0, s * (E.out ?? 0.35), s * (E.tilt?.[2] || 0));
			bones[E.bone || "head"].add(holder);
			const ball = new THREE.Mesh(eg, eyeMat);
			holder.add(ball);
			const gl = new THREE.Mesh(new THREE.SphereGeometry(E.r * 0.13, 10, 8), glint);
			gl.position.set(E.r * 0.32 * -s * 0.6 + E.r * 0.15, E.r * 0.38, E.r * 0.93);
			gl.scale.z = 0.4;
			ball.add(gl);
			const up = new THREE.Mesh(upper, lidMat), lo = new THREE.Mesh(lower, lidMat);
			holder.add(up, lo);
			this.eyes.push({ holder, ball, up, lo, side: s });
		}
		// whiskers
		if (def.whiskers) {
			const W = def.whiskers, mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(W.color || "#f4efe8"), transparent: true, opacity: 0.75 });
			this.mats.push(mat);
			const at = world.head;
			for (const s of [-1, 1]) for (let i = 0; i < (W.n || 4); i++) {
				const a = (i - ((W.n || 4) - 1) / 2) * 0.16;
				const o = new THREE.Vector3(s * W.at[0] - at[0], W.at[1] - at[1] + a * 0.03, W.at[2] - at[2]);
				const d = new THREE.Vector3(s * Math.cos(a) * W.len, Math.sin(a) * W.len * 0.6 - 0.02, -W.len * 0.25);
				const mid = o.clone().addScaledVector(d, 0.5); mid.y += 0.015;
				const curve = new THREE.QuadraticBezierCurve3(o, mid, o.clone().add(d).add(new THREE.Vector3(0, -0.03, 0)));
				bones.head.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 8, W.r || 0.0016, 4), mat));
			}
		}
		this.accRoot = null;
		this.post = { [def.rest || "stand"]: 1 };
	}
	/** Mood shows in the eyes and in the ears and tail (see pose); levels bring things to wear. */
	dress() {
		if (!this.root) return;
		const def = this.def, bones = this.bones, world = this.world;
		if (this.accRoot) { this.accRoot.forEach((o) => o.removeFromParent()); }
		this.accRoot = [];
		const A = def.acc || {}, lv = this.level;
		const a = { scarf: lv >= 3, hat: lv >= 5 && lv < 10, glasses: lv >= 7, crown: lv >= 10 };
		const M = (c, o = {}) => { const m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, ...o }); this.mats.push(m); return m; };
		const put = (boneName, obj, at) => { const w = world[boneName]; obj.position.set(at[0] - w[0], at[1] - w[1], at[2] - w[2]); bones[boneName].add(obj); this.accRoot.push(obj); return obj; };
		if (a.scarf && A.neck) {
			const g = new THREE.Group();
			const N = A.neck;
			const ring = new THREE.Mesh(new THREE.TorusGeometry(N.r, N.r * 0.22, 14, 40), M("#c8323a", { roughness: 0.95 }));
			ring.rotation.x = Math.PI / 2 + (N.tilt || 0);
			g.add(ring);
			const end = new THREE.Mesh(new THREE.BoxGeometry(N.r * 0.45, N.r * 1.1, N.r * 0.14), M("#a8262e", { roughness: 0.95 }));
			end.position.set(N.r * 0.45, -N.r * 0.55, N.r * 0.85); end.rotation.set(0.25, 0, 0.25);
			g.add(end);
			put(N.bone || "neck", g, N.at);
		}
		const H = A.head;
		if (H && a.hat) {
			const g = new THREE.Group();
			const c = new THREE.Mesh(new THREE.ConeGeometry(H.r * 0.8, H.r * 1.7, 28), M("#6d4fe0"));
			c.position.y = H.r * 0.85; g.add(c);
			const band = new THREE.Mesh(new THREE.TorusGeometry(H.r * 0.76, H.r * 0.09, 8, 28), M("#f0b31a", { metalness: 0.3 }));
			band.rotation.x = Math.PI / 2; band.position.y = H.r * 0.08; g.add(band);
			const pom = new THREE.Mesh(new THREE.SphereGeometry(H.r * 0.17, 14, 10), M("#f0b31a"));
			pom.position.y = H.r * 1.72; g.add(pom);
			g.rotation.set(-0.15, 0, -0.18);
			put("head", g, H.top);
		}
		if (H && a.crown) {
			const g = new THREE.Group(), gold = M("#e8b020", { metalness: 0.85, roughness: 0.28 });
			const ring = new THREE.Mesh(new THREE.CylinderGeometry(H.r * 0.72, H.r * 0.66, H.r * 0.36, 28, 1, true), gold);
			ring.material.side = THREE.DoubleSide; g.add(ring);
			for (let i = 0; i < 6; i++) { const ang = (i / 6) * TAU, sp = new THREE.Mesh(new THREE.ConeGeometry(H.r * 0.13, H.r * 0.42, 10), gold); sp.position.set(Math.sin(ang) * H.r * 0.7, H.r * 0.36, Math.cos(ang) * H.r * 0.7); g.add(sp); }
			const gem = new THREE.Mesh(new THREE.SphereGeometry(H.r * 0.1, 12, 8), M("#d42c4a", { roughness: 0.15, metalness: 0.2 }));
			gem.position.set(0, 0.02, H.r * 0.72); g.add(gem);
			g.rotation.set(-0.12, 0, 0.12);
			put("head", g, H.top);
		}
		if (H && a.glasses && this.mood !== "sleep" && def.eye) {
			const g = new THREE.Group(), E = def.eye, dark = M("#1a1a1a", { roughness: 0.4 });
			for (const s of [-1, 1]) {
				const ring = new THREE.Mesh(new THREE.TorusGeometry(E.r * 1.55, E.r * 0.16, 8, 30), dark);
				ring.position.set(s * E.at[0], E.at[1], E.at[2] + E.r * 0.9);
				ring.rotation.y = s * (E.out ?? 0.35) * 0.6;
				g.add(ring);
			}
			const br = new THREE.Mesh(new THREE.CylinderGeometry(E.r * 0.12, E.r * 0.12, E.at[0] * 2 - E.r * 2.6, 6), dark);
			br.rotation.z = Math.PI / 2; br.position.set(0, E.at[1] + E.r * 0.3, E.at[2] + E.r * 1.1); g.add(br);
			const at = world.head;
			g.position.set(-at[0], -at[1], -at[2]);
			bones.head.add(g); this.accRoot.push(g);
		}
	}

	/* ---------- moving ---------- */
	/** Play a move by name (or a random one of this animal's). Returns its name. */
	trick(name) {
		const list = MOVES[this.kind] || MOVES.cat;
		name = name && LEN[name] ? name : list[Math.floor(Math.random() * list.length)];
		this.move = { name, t0: this.t, dur: LEN[name] };
		this.walkState = null;
		this.wake();
		return name;
	}
	/** Walk for `secs`: toward dir (1 right, -1 left) first, then turn and come back (the page moves the box). */
	walk(dir, secs = 7) { this.walkState = { dir, t0: this.t, dur: secs }; this.move = null; this.wake(); }
	stopWalk() { this.walkState = null; }
	/** Where the pointer is, from -1 to 1 around the pet. */
	lookAt(x, y) { this.look.tx = clamp(x, -1, 1); this.look.ty = clamp(y, -1, 1); this.wake(); }
	wake() { this.idleUntil = this.t + 3; }

	frame(now) {
		this.raf = requestAnimationFrame(this.frame);
		if (document.hidden || !this.canvas.isConnected || !this.canvas.getClientRects().length) return;
		const dt = Math.min(0.05, (now - this.last) / 1000);
		// when nothing is happening, 30 frames a second is plenty
		if (!this.move && !this.walkState && this.t > (this.idleUntil || 0) && now - this.last < 30) return;
		this.last = now;
		this.t += this.still ? 0 : dt;
		this.dt = dt;
		this.pose();
		this.draw();
	}
	draw() {
		const d = this.def, s = d.scale || 1, v = this.viewFix || d.view || { y: 0.62, h: 1.75 };
		// frame the animal: it stands on the floor near the bottom of the picture
		const dist = (v.h * s) / (2 * Math.tan((this.camera.fov * Math.PI) / 360));
		this.camera.position.set(0, v.y * s + dist * 0.2, dist);
		this.camera.lookAt(0, v.y * s, 0);
		this.renderer.render(this.scene, this.camera);
	}

	/** Blend the resting postures (stand, sit, lie…) toward the one wanted now. */
	blendPost(want, rate) {
		const P = this.post;
		if (!(want in P)) P[want] = 0;
		let sum = 0;
		for (const k in P) { P[k] += ((k === want ? 1 : 0) - P[k]) * rate; if (P[k] < 0.002 && k !== want) delete P[k]; else sum += P[k]; }
		for (const k in P) P[k] /= sum || 1;
	}
	pose() {
		if (!this.root) return;
		const def = this.def, t = this.t, B = this.bones, quad = def.type !== "bird";
		const R = {}; // bone → [x, y, z] turns, added up
		const add = (n, x = 0, y = 0, z = 0) => { if (!B[n]) return; const r = (R[n] ||= [0, 0, 0]); r[0] += x; r[1] += y; r[2] += z; };
		const addPose = (p, w) => { if (!p || !w) return; for (const k in p) if (Array.isArray(p[k])) add(k, p[k][0] * w, p[k][1] * w, p[k][2] * w); };
		let lift = 0, shiftZ = 0, yaw = 0, rootX = 0, roll = 0, pitch = 0;
		const sleep = this.mood === "sleep", sad = this.mood === "sad", happy = this.mood === "happy";
		const w = this.walkState, m = this.move;
		const moving = !!w;
		// which posture: walking needs standing; sleep lies down; otherwise the animal's own resting pose
		const want = moving || (m && !SEATED.includes(m.name)) ? "stand" : sleep && !m ? "lie" : def.rest || "stand";
		this.blendPost(want, this.still ? 1 : clamp((this.dt || 0.016) * 4.5));
		// postures are made for an animal facing right; facing left, the tail curls the other way
		const fl = this.face < 0 && this.yawFix == null;
		for (const k in this.post) {
			const p = def.poses?.[k]; if (!p) continue;
			const w = this.post[k];
			for (const n in p) if (Array.isArray(p[n])) { const v = p[n], f = fl && n.startsWith("tail") ? -1 : 1; add(n, v[0] * w, v[1] * w * f, v[2] * w * f); }
			lift += (p.y || 0) * w; shiftZ += (p.z || 0) * w;
		}
		const lie = this.post.lie || 0;
		if (this.extraPose) addPose(this.extraPose, 1);

		// breathing, slow and soft
		const br = Math.sin(t * (sleep ? 1.4 : 2.3));
		add("chest", br * 0.012); add("spine", -br * 0.008);
		if (B.chest) B.chest.scale.set(1 + br * 0.012, 1 + br * 0.018, 1);
		// the tail: a slow sway, quicker when happy (dogs wag)
		const tails = def.tail || [];
		const wag = def.wag && happy && !sleep;
		tails.forEach((n, i) => {
			const ph = t * (wag ? 10 : 1.6) - i * 0.6;
			add(n, 0, Math.sin(ph) * (wag ? 0.28 : 0.1) * (1 + i * 0.2), 0);
			if (def.tailMood) addPose({ [n]: def.tailMood[sad ? "sad" : happy ? "happy" : "ok"]?.[i] || [0, 0, 0] }, this.post.stand || 0);
		});
		// ears: a twitch now and then, back when sad
		(def.ears || []).forEach((n, i) => {
			const tw = Math.max(0, Math.sin(t * 0.8 + i * 1.7) - 0.97) * 14;
			add(n, -tw * 0.25, 0, (i ? 1 : -1) * tw * 0.12);
			if (sad && def.earSad) addPose({ [n]: [def.earSad[0], def.earSad[1] * (i ? 1 : -1), def.earSad[2] * (i ? 1 : -1)] }, 1);
		});
		if (sad) { add("neck", 0.18); add("head", 0.12); }

		// facing: at rest it turns a little to one side, and turns its head to us and to the pointer
		const lk = this.look, k = this.still ? 1 : 0.1;
		lk.x += (lk.tx - lk.x) * k; lk.y += (lk.ty - lk.y) * k;
		const rest = this.yawFix ?? (def.restYaw ?? 0.55) * this.face * (1 - lie * 0.3);
		yaw = rest;
		if (!sleep) {
			const hy = clamp(-rest * 0.85 + lk.x * 0.7, -1.1, 1.1);
			add("neck", lk.y * 0.15, hy * 0.45, 0); add("head", lk.y * 0.3, hy * 0.55, -hy * 0.12);
		} else add("head", 0, -rest * 0.3, 0);

		// blinking (and sleepy lids)
		let open = sleep ? 0 : sad ? 0.55 : 1;
		if (!sleep && t > this.blinkAt) { if (t > this.blinkAt + 0.16) this.blinkAt = t + 2.2 + Math.random() * 3.5; else open = 0; }

		// walking: a real four-beat walk (back left, front left, back right, front right)
		if (w) {
			const p = (t - w.t0) / w.dur;
			if (p >= 1) this.walkState = null;
			else {
				const side = (w.dir > 0 ? 1 : -1) * Math.PI / 2;
				yaw = p < 0.42 ? rest + (side - rest) * step(p, 0, 0.06) : p < 0.92 ? side - 2 * side * step(p, 0.42, 0.52) : -side + (rest + side) * step(p, 0.92, 1);
				const going = p < 0.43 || (p > 0.51 && p < 0.93);
				const amt = going ? 1 : 0.15;
				if (def.hopper) {
					// rabbits hop: push off with the long back feet, reach with the front
					const ph = (t * 1.6) % 1, up = Math.sin(clamp(ph / 0.6) * Math.PI) * amt;
					lift += up * 0.09;
					add("hips", -0.15 * up); add("hl0", 0.7 * up); add("hr0", 0.7 * up); add("hl1", -0.5 * up); add("hr1", -0.5 * up);
					add("fl0", -0.7 * up); add("fr0", -0.7 * up);
					(def.ears || []).forEach((n) => add(n, 0.25 * up));
				} else {
					this.gait(add, t * (def.stride || 7), amt);
					lift += Math.abs(Math.sin(t * (def.stride || 7) * 2)) * 0.012 * amt;
				}
				R.neck && (R.neck[1] *= 0.3); R.head && (R.head[1] *= 0.3);
			}
		}
		// a move
		if (m) {
			const p = (t - m.t0) / m.dur;
			if (p >= 1) this.move = null;
			else {
				const r = this.play(m.name, p, t, add, quad) || {};
				lift += r.lift || 0; yaw += r.yaw || 0; rootX += r.x || 0; roll += r.roll || 0; pitch += r.pitch || 0; shiftZ += r.z || 0;
				if (r.open != null) open = Math.min(open, r.open);
				if (r.mouth != null) this.mouthOpen = r.mouth;
			}
		}
		if (!m) this.mouthOpen = def.pant && happy && !sleep ? 0.28 + Math.sin(t * 9) * 0.06 : 0;

		// apply: reset every bone, then turn it
		for (const n in B) { const b = B[n]; b.rotation.set(0, 0, 0); b.position.copy(b.userData.rest); }
		for (const n in R) { const r = R[n]; B[n].rotation.set(r[0], r[1], r[2], "YXZ"); }
		if (B.jaw) B.jaw.rotation.x += (this.mouthOpen || 0) * (def.jawOpen || 0.45);
		const root = this.root, s = def.scale || 1, hips = B.hips;
		root.rotation.set(0, yaw, 0);
		root.position.set(rootX, 0, 0);
		hips.position.y += lift; hips.position.z += shiftZ;
		if (pitch) {
			// flips turn about the middle of the body, not about the hips
			const w = this.world, c = w.chest || w.head, h0 = w.hips;
			const cy = (c[1] - h0[1]) / 2, cz = (c[2] - h0[2]) / 2, co = Math.cos(pitch), si = Math.sin(pitch);
			hips.position.y += cy - (cy * co - cz * si); hips.position.z += cz - (cy * si + cz * co);
		}
		hips.rotation.x += pitch; hips.rotation.z += roll;
		// eyelids: open is 1, shut is 0
		for (const e of this.eyes) {
			e.up.rotation.x = -1.0 + (1 - open) * 2.5;
			e.lo.rotation.x = 0.9 - (1 - open) * 0.7;
			e.up.visible = e.lo.visible = open < 0.97;
		}
		// shadow under the body
		const hy = Math.max(0, lift + (def.poses?.[want]?.y || 0) * 0);
		const sz = (def.shadow || 1.1) * s;
		const sh = 1 / (1 + Math.max(0, hy) * 2);
		this.shadow.scale.set(sz * (1 + lie * 0.25) * sh * (0.7 + 0.3 * Math.abs(Math.sin(yaw))), sz * 0.8 * sh * (0.7 + 0.3 * Math.abs(Math.cos(yaw))), 1);
		this.shadow.position.set(rootX, 0.002, 0);
		this.shadow.material.opacity = 0.9 * sh;
	}
	/** Legs moving in steps: ph is the phase (it sets the speed), amt how big the steps are. */
	gait(add, ph, amt = 1) {
		const def = this.def, G = def.gait || {};
		if (def.type === "bird") {
			const s = Math.sin(ph);
			add("legL", s * 0.5 * amt); add("legR", -s * 0.5 * amt);
			add("hips", 0, 0, s * 0.1 * amt);
			add("wingL", 0, 0, -0.15 * amt); add("wingR", 0, 0, 0.15 * amt);
			return;
		}
		// four-beat walk: phases 0, .25, .5, .75 of a stride
		const legs = [["hl", 0], ["fl", 0.25], ["hr", 0.5], ["fr", 0.75]];
		for (const [l, off] of legs) {
			const a = ph + off * TAU, s = Math.sin(a), up = Math.max(0, Math.cos(a)); // up: the foot is off the ground
			const front = l[0] === "f";
			const sw = (G.swing || 0.38) * amt;
			add(l + "0", -s * sw);
			add(l + "1", front ? -up * 0.65 * amt : up * 0.7 * amt);
			add(l + "2", front ? up * 0.9 * amt : -up * 0.6 * amt);
		}
		add("spine", 0, Math.sin(ph) * 0.05 * amt, 0);
		add("chest", 0, -Math.sin(ph) * 0.06 * amt, Math.sin(ph) * 0.03 * amt);
		add("head", Math.sin(ph * 2) * 0.03 * amt, 0, 0);
	}
	/** One frame of a move at progress p (0–1). Returns turns of the whole body and how open the eyes are. */
	play(name, p, t, add, quad) {
		const def = this.def;
		const r = {};
		const crouch = (a, b, k) => { const x = hump(p, a, b) * k; r.lift = (r.lift || 0) - x * 0.12; add("hl0", -x * 0.5); add("hl1", x * 1.0); add("hl2", -x * 0.6); add("fl0", -x * 0.3); add("fr0", -x * 0.3); add("fl1", x * 0.5); add("fr1", x * 0.5); add("hr0", -x * 0.5); add("hr1", x * 1.0); add("hr2", -x * 0.6); };
		const jump = (a, b, h) => { r.lift = (r.lift || 0) + hump(p, a, b) * h; };
		const tuck = (a, b) => { const x = hump(p, a, b); for (const l of ["fl", "fr"]) { add(l + "0", -x * 0.6); add(l + "1", x * 0.9); } for (const l of ["hl", "hr"]) { add(l + "0", x * 0.5); add(l + "1", x * 0.6); } };
		const frontPaw = (side, lift) => { const l = side > 0 ? "fr" : "fl"; add(l + "0", -lift * 1.6); add(l + "1", lift * 0.4); add(l + "2", lift * 0.5); };
		const wings = (z) => { add("wingL", 0, 0, -z); add("wingR", 0, 0, z); };
		const tailSwish = (amp, sp) => (def.tail || []).forEach((n, i) => add(n, 0, Math.sin(t * sp - i * 0.7) * amp, 0));
		switch (name) {
			case "hop": crouch(0, 0.3, 0.6); jump(0.22, 0.9, 0.15); tuck(0.3, 0.85); return r;
			case "jump": crouch(0, 0.25, 0.8); jump(0.2, 0.88, 0.2); tuck(0.25, 0.85); return r;
			case "flip": crouch(0, 0.22, 0.9); jump(0.18, 0.9, 0.26); tuck(0.25, 0.85); r.pitch = -TAU * step(p, 0.24, 0.84); return r;
			case "spin": crouch(0, 0.15, 0.5); jump(0.1, 0.85, 0.12); tuck(0.15, 0.8); r.yaw = TAU * step(p, 0.12, 0.85); return r;
			case "turn": { // shows its back, swishes the tail, looks back over the shoulder
				r.yaw = Math.PI * (step(p, 0, 0.25) - step(p, 0.72, 1));
				tailSwish(0.5 * hump(p, 0.2, 0.75), 12);
				add("neck", 0, 0.7 * hump(p, 0.3, 0.7), 0); add("head", 0, 0.6 * hump(p, 0.35, 0.68), 0);
				return r;
			}
			case "roll": {
				const k = step(p, 0.1, 0.85);
				crouch(0, 0.12, 0.5);
				r.roll = -TAU * k; r.x = Math.sin(k * Math.PI) * 0.25; r.lift = (r.lift || 0) + hump(p, 0.1, 0.85) * 0.12; tuck(0.1, 0.85);
				return r;
			}
			case "chase": { r.yaw = TAU * 2 * step(p, 0.05, 0.92); this.gait(add, t * 16, 1); r.lift = Math.abs(Math.sin(t * 16)) * 0.02; add("neck", 0, -0.6, 0); add("head", 0, -0.4, 0); tailSwish(0.4, 14); return r; }
			case "zoomies": {
				const end = 1 - step(p, 0.88, 1), dir = Math.cos(p * TAU * 2) > 0 ? 1 : -1;
				r.x = Math.sin(p * TAU * 2) * 0.55 * end;
				r.yaw = (dir * Math.PI / 2 - (def.restYaw ?? 0.55) * this.face) * step(p, 0, 0.06) * end;
				this.gait(add, t * 20, 1.2);
				r.lift = Math.abs(Math.sin(t * 20)) * 0.04;
				(def.ears || []).forEach((n) => add(n, 0.5, 0, 0));
				return r;
			}
			case "pounce": {
				crouch(0, 0.4, 1.1);
				add("spine", -0.1 * hump(p, 0, 0.4)); add("neck", 0.3 * hump(p, 0, 0.4));
				tailSwish(0.5 * hump(p, 0, 0.4), 20);
				jump(0.38, 0.82, 0.32); r.z = Math.sin(clamp((p - 0.38) / 0.44) * Math.PI / 2) * 0.35 * (1 - step(p, 0.82, 1));
				const x = hump(p, 0.38, 0.82); add("fl0", -1.1 * x); add("fr0", -1.1 * x); add("hl0", 0.6 * x); add("hr0", 0.6 * x);
				return r;
			}
			case "stretch": {
				const s = hump(p, 0.05, 0.85);
				if (quad) {
					// the play bow: front down, back up, front paws forward
					add("hips", 0.35 * s); add("fl0", -1.0 * s); add("fr0", -1.0 * s); add("fl1", 0.2 * s); add("fr1", 0.2 * s);
					add("hl0", -0.35 * s); add("hr0", -0.35 * s); r.lift = -0.06 * s; add("neck", -0.4 * s); add("head", -0.3 * hump(p, 0.3, 0.8));
				} else { wings(0.8 * s); add("neck", -0.4 * s); }
				r.mouth = hump(p, 0.35, 0.75);
				r.open = 1 - 0.9 * hump(p, 0.35, 0.75);
				return r;
			}
			case "beg": {
				const s = step(p, 0, 0.2) * (1 - step(p, 0.85, 1));
				if (quad) {
					// up on the haunches, front paws tucked up to the chest
					const sitting = (this.post.sit || 0) > 0.5;
					add("hips", (sitting ? -0.3 : -0.9) * s); r.lift = (sitting ? -0.05 : -0.02) * s;
					if (!sitting) { add("hl0", 0.95 * s); add("hr0", 0.95 * s); add("hl1", 0.4 * s); add("hr1", 0.4 * s); add("hl2", -0.5 * s); add("hr2", -0.5 * s); }
										add("fl0", -0.6 * s + Math.sin(t * 9) * 0.2 * s); add("fr0", -0.6 * s - Math.sin(t * 9) * 0.2 * s); add("fl1", 1.5 * s); add("fr1", 1.5 * s);
					add("neck", 0.3 * s); add("head", 0.1 * s, 0, Math.sin(t * 4) * 0.18 * s);
				} else { wings(0.5 * s); add("head", 0, 0, Math.sin(t * 4) * 0.3 * s); }
				tailSwish(0.3 * s, 12);
				return r;
			}
			case "wave": {
				const s = step(p, 0, 0.15) * (1 - step(p, 0.85, 1));
				if (!quad) { add("wingR", 0, 0, s * (1.5 + Math.sin(t * 14) * 0.5)); }
				else { frontPaw(1, s); add("fr1", -Math.sin(t * 11) * 0.5 * s); add("chest", 0, 0, -0.08 * s); }
				add("head", 0, 0, -0.18 * s);
				return r;
			}
			case "lookaround": add("neck", 0, Math.sin(p * TAU) * 0.6, 0); add("head", -0.1 * hump(p, 0, 1), Math.sin(p * TAU) * 0.5, 0); (def.ears || []).forEach((n) => add(n, -0.3 * Math.abs(Math.sin(p * TAU)))); return r;
			case "yawn": {
				const s = hump(p, 0.1, 0.8);
				add("neck", -0.3 * s); add("head", -0.35 * s);
				r.mouth = s; r.open = 1 - 0.95 * s;
				return r;
			}
			case "eat": {
				const e = hump(p, 0, 1);
				add("neck", 0.55 * e); add("head", 0.35 * e + Math.sin(t * 12) * 0.06 * e);
				r.mouth = Math.max(0, Math.sin(t * 12)) * 0.6 * e;
				r.open = 0.75;
				return r;
			}
			case "shake": {
				const s = hump(p, 0, 1);
				add("chest", 0, 0, Math.sin(t * 36) * 0.25 * s); add("spine", 0, 0, -Math.sin(t * 36) * 0.15 * s);
				add("head", 0, 0, Math.sin(t * 36 + 0.6) * 0.45 * s);
				(def.ears || []).forEach((n, i) => add(n, 0, 0, Math.sin(t * 36 + i) * 0.6 * s));
				r.open = 1 - 0.8 * s;
				return r;
			}
			case "dance": {
				const b = Math.sin(p * TAU * 4);
				r.roll = b * 0.12; r.lift = Math.abs(b) * 0.06;
				r.yaw = Math.sin(p * TAU * 2) * 0.5 + (p > 0.8 ? TAU * step(p, 0.8, 1) : 0);
				if (!quad) wings(0.4 + Math.abs(b) * 1.1); else { add("hips", -0.5 * hump(p, 0, 1)); frontPaw(-1, 0.5 + b * 0.3); frontPaw(1, 0.5 - b * 0.3); }
				add("head", 0, 0, -b * 0.2);
				tailSwish(0.4, 10);
				return r;
			}
			case "flap": { wings(0.3 + Math.abs(Math.sin(t * 24)) * 1.4); jump(0.05, 0.95, 0.15); add("tail0", 0.3 * hump(p, 0, 1)); return r; }
			case "headbang": { const h = Math.max(0, Math.sin(t * 13)) * hump(p, 0, 1); add("neck", 0.5 * h); add("head", 0.4 * h); if (!quad) wings(0.3 * h); return { open: 0.4 }; }
			case "binky": { crouch(0, 0.2, 0.6); jump(0.18, 0.85, 0.2); tuck(0.2, 0.85); r.yaw = 0.8 * hump(p, 0.2, 0.85); r.roll = 0.45 * Math.sin(clamp((p - 0.2) / 0.65) * TAU); add("hips", 0, 0.6 * hump(p, 0.3, 0.8), 0); return r; }
			case "flop": { const s = step(p, 0.05, 0.3) * (1 - step(p, 0.75, 0.95)); r.roll = -1.4 * s; r.lift = -0.05 * s; tuck(0.05, 0.95); return { ...r, open: 1 - 0.9 * hump(p, 0.3, 0.75) }; }
			case "hophop": { const kk = (p * 3) % 1; r.lift = Math.sin(kk * Math.PI) * 0.12; tuck(0, 1); r.x = Math.sin(p * TAU) * 0.3; (def.ears || []).forEach((n) => add(n, 0.3 * Math.sin(kk * Math.PI))); return r; }
			case "wobble": { r.roll = Math.sin(p * TAU * 3) * 0.25 * (1 - p); add("head", 0, 0, -Math.sin(p * TAU * 3) * 0.15); return r; }
			case "waddle": { r.roll = Math.sin(t * 10) * 0.16; r.x = Math.sin(p * TAU) * 0.35; r.yaw = Math.cos(p * TAU) * 0.6; this.gait(add, t * 10, 1); wings(0.3 + Math.abs(Math.sin(t * 10)) * 0.3); return r; }
			case "slide": {
				const s = step(p, 0, 0.18) * (1 - step(p, 0.82, 1));
				r.pitch = 1.3 * s; r.lift = 0.1 * s; r.z = -0.1 * s;
				r.yaw = (Math.PI / 2) * s * (p < 0.5 ? 1 : -1) - (def.restYaw ?? 0.55) * this.face * s;
				r.x = Math.sin(clamp((p - 0.15) / 0.7) * TAU) * 0.5;
				wings(0.5 * s); add("neck", -0.8 * s); add("head", -0.4 * s);
				return r;
			}
		}
		return r;
	}
	// the sculpted geometry is shared by every pet of the same kind and stays cached; materials are per pet
	disposeMats() { this.mats?.forEach((m) => { m.map?.dispose(); m.dispose(); }); }
	dispose() {
		this.gone = true;
		cancelAnimationFrame(this.raf);
		this.ro.disconnect();
		this.disposeMats();
		this.env?.dispose();
		this.renderer.dispose();
		this.canvas.remove();
	}
}

/** Make a 3D pet in `host`. Returns null when WebGL does not work here. */
export function mount(host, opts) {
	if (!supported()) return null;
	try { return new Pet3D(host, opts); } catch (e) { console.warn(e); okGL = false; return null; }
}
window.Pet3D = { mount, supported, MOVES, LEN };
