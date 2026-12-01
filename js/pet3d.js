/* The virtual pet in 3D (js/pet.js uses it when WebGL works; otherwise the flat picture stays).
 * Each animal is built from soft rounded shapes, so nothing is downloaded but three.js itself (vendor/).
 * It breathes, blinks, follows the pointer with its head, walks with real steps and turns around,
 * and has a set of moves of its own. Nothing here is sent anywhere. */
import * as THREE from "../vendor/three.module.min.js";

const TAU = Math.PI * 2;
const ease = (x) => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2);
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
// a bump that goes 0 → 1 → 0 between a and b
const hump = (p, a, b) => (p <= a || p >= b ? 0 : Math.sin(((p - a) / (b - a)) * Math.PI));
// 0 before a, 1 after b, eased in between
const step = (p, a, b) => ease(clamp((p - a) / (b - a)));

const LOOK = {
	cat: { body: "#f4a259", belly: "#fde6c8", ear: "pointy", inner: "#f7b7a3", tail: "curl", nose: "#e66b80", whisk: true, muzzle: true },
	dog: { body: "#c8915c", belly: "#f3e1c7", ear: "floppy", earC: "#8b5a2b", tail: "wag", nose: "#2b2b2b", spot: "#a87140", muzzle: true, tongue: true },
	parrot: { body: "#3bb273", belly: "#f6d743", ear: "crest", tail: "feather", beak: "#f08c2e", wing: "#2a8f5a", bird: true },
	rabbit: { body: "#ebe6e1", belly: "#ffffff", ear: "long", inner: "#f6b8c4", tail: "puff", nose: "#e66b80", teeth: true, muzzle: true },
	fox: { body: "#ef7d32", belly: "#ffffff", ear: "pointy", inner: "#3a2a20", tail: "bushy", nose: "#2b2b2b", snout: true, whisk: true },
	panda: { body: "#ffffff", belly: "#ffffff", ear: "round", earC: "#2b2b2b", tail: "none", nose: "#2b2b2b", patch: "#2b2b2b", arms: "#2b2b2b", muzzle: true },
	penguin: { body: "#2f3446", belly: "#ffffff", ear: "none", tail: "none", beak: "#f5a524", feet: "#f5a524", flipper: true, bird: true },
	hamster: { body: "#e8b77f", belly: "#fff3e0", ear: "small", inner: "#f7b7a3", tail: "none", nose: "#e66b80", cheeks: true, whisk: true, muzzle: true },
};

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
const LEN = { pounce: 1.1, stretch: 1.6, spin: 1.1, chase: 1.8, wave: 1.8, roll: 1.6, lookaround: 2.2, turn: 2.2, yawn: 2, flip: 1.1, zoomies: 2.2, beg: 1.8, shake: 1.3, dance: 2.4, flap: 1.6, headbang: 1.6, binky: 1.1, flop: 2, hophop: 1.5, wobble: 1.6, waddle: 2.2, slide: 2.2, hop: 0.6, eat: 1.6, jump: 0.9 };

let blobTex = null;
function blob() {
	if (blobTex) return blobTex;
	const c = document.createElement("canvas");
	c.width = c.height = 64;
	const g = c.getContext("2d"), r = g.createRadialGradient(32, 32, 2, 32, 32, 32);
	r.addColorStop(0, "rgba(0,0,0,.42)"); r.addColorStop(0.6, "rgba(0,0,0,.16)"); r.addColorStop(1, "rgba(0,0,0,0)");
	g.fillStyle = r; g.fillRect(0, 0, 64, 64);
	blobTex = new THREE.CanvasTexture(c);
	return blobTex;
}

/** WebGL is there and works (checked once). */
let okGL = null;
export function supported() {
	if (okGL !== null) return okGL;
	try { const c = document.createElement("canvas"); okGL = !!(c.getContext("webgl2") || c.getContext("webgl")); } catch { okGL = false; }
	return okGL;
}

class Pet3D {
	constructor(host, { kind = "cat", mood = "happy", level = 1, still = false } = {}) {
		this.host = host;
		this.still = still;
		this.canvas = document.createElement("canvas");
		this.canvas.className = "pet-3d";
		this.canvas.setAttribute("aria-hidden", "true");
		host.append(this.canvas);
		this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: true, powerPreference: "low-power" });
		this.renderer.setClearColor(0x000000, 0);
		this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
		this.renderer.toneMappingExposure = 1.15;
		this.scene = new THREE.Scene();
		this.camera = new THREE.PerspectiveCamera(24, 1, 0.1, 50);
		this.camera.position.set(0, 2.1, 10.5);
		this.camera.lookAt(0, 1.35, 0);
		this.scene.add(new THREE.HemisphereLight(0xffffff, 0xd9c7b0, 1.7));
		const key = new THREE.DirectionalLight(0xffffff, 2.1);
		key.position.set(-3, 6, 6);
		this.scene.add(key);
		const rim = new THREE.DirectionalLight(0xbfd4ff, 1.1);
		rim.position.set(4, 3, -5);
		this.scene.add(rim);
		this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.4), new THREE.MeshBasicMaterial({ map: blob(), transparent: true, depthWrite: false }));
		this.shadow.rotation.x = -Math.PI / 2;
		this.shadow.position.y = 0.01;
		this.scene.add(this.shadow);
		this.mats = new Map();
		this.look = { x: 0, y: 0, tx: 0, ty: 0 };
		this.move = null;
		this.walkState = null;
		this.blinkAt = 2;
		this.t = 0;
		this.last = performance.now();
		this.set({ kind, mood, level });
		this.resize();
		this.ro = new ResizeObserver(() => this.resize());
		this.ro.observe(host);
		this.frame = this.frame.bind(this);
		this.raf = requestAnimationFrame(this.frame);
	}
	mat(color, o = {}) {
		const k = color + JSON.stringify(o);
		if (!this.mats.has(k)) this.mats.set(k, new THREE.MeshStandardMaterial({ color, roughness: 0.62, metalness: 0, ...o }));
		return this.mats.get(k);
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
		if (kind === this.kind && mood === this.mood && level === this.level && this.root) return;
		this.kind = kind; this.mood = mood; this.level = level;
		if (this.root) { this.scene.remove(this.root); this.root.traverse((o) => o.geometry?.dispose()); }
		this.build();
		this.draw();
	}

	/* ---------- building the animal ---------- */
	build() {
		const L = LOOK[this.kind] || LOOK.cat, k = this.kind, M = (c, o) => this.mat(c, o);
		const P = (this.p = {});
		const sph = (r, color, pos, scale, parent, seg = 32) => {
			const m = new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.round(seg * 0.75)), typeof color === "string" ? M(color) : color);
			m.position.set(...pos);
			if (scale) m.scale.set(...scale);
			parent.add(m);
			return m;
		};
		const group = (pos, parent) => { const g = new THREE.Group(); g.position.set(...pos); parent.add(g); return g; };
		const root = (this.root = new THREE.Group());
		const pivot = (P.pivot = group([0, 1.05, 0], root)); // turns and flips happen around the middle
		const model = (P.model = group([0, -1.05, 0], pivot));
		this.scene.add(root);
		const dark = "#2b2b2b";

		// body
		const body = (P.body = group([0, 0, 0], model));
		sph(0.74, L.body, [0, 0.86, 0], [1.04, 0.92, 0.96], body);
		if (k === "penguin") sph(0.6, L.belly, [0, 0.84, 0.24], [0.98, 1.05, 0.82], body);
		else sph(0.5, L.belly, [0, 0.8, 0.34], [1, 1.02, 0.7], body);
		if (L.arms) sph(0.42, L.arms, [0, 1.12, 0], [1.75, 0.55, 1.02], body);

		// legs and feet: front paws and back feet swing from their hips
		P.legs = [];
		if (!L.bird) {
			const legC = L.arms || L.body;
			for (const [x, z, front] of [[-0.32, 0.38, 1], [0.32, 0.38, 1], [-0.46, -0.12, 0], [0.46, -0.12, 0]]) {
				const hip = group([x, front ? 0.55 : 0.5, z], body);
				if (!front) sph(0.32, L.body, [0, 0, -0.04], [0.9, 1, 1.1], hip);
				sph(0.17, front ? legC : L.body, [0, -0.32, front ? 0.12 : 0.22], [1, 0.75, 1.35], hip, 20);
				if (front) { const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.28, 6, 14), M(legC)); leg.position.set(0, -0.16, 0.06); hip.add(leg); }
				hip.userData.front = front;
				P.legs.push(hip);
			}
		} else {
			for (const x of [-0.26, 0.26]) {
				const hip = group([x, 0.2, 0.18], body);
				sph(0.17, L.feet || "#d18a3a", [0, -0.14, 0.12], [1.1, 0.4, 1.5], hip, 18);
				P.legs.push(hip);
			}
		}
		// wings or flippers, from the shoulders
		P.wings = [];
		if (L.bird) {
			for (const s of [-1, 1]) {
				const sh = group([s * 0.66, 1.26, 0], body);
				sph(0.3, L.wing || L.body, [s * 0.06, -0.36, -0.02], [0.42, 1.25, 0.9], sh);
				sh.userData.side = s;
				P.wings.push(sh);
			}
		}

		// tail, from its base at the back
		const tail = (P.tail = group([0, 0.42, -0.64], body));
		if (L.tail === "curl" || L.tail === "wag") {
			const pts = L.tail === "curl"
				? [[0, 0, 0], [0.1, 0.1, -0.35], [0.18, 0.5, -0.55], [0.08, 0.95, -0.5], [-0.12, 1.1, -0.3]]
				: [[0, 0, 0], [0, 0.15, -0.25], [0, 0.45, -0.38], [0, 0.72, -0.32]];
			const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
			tail.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 28, L.tail === "curl" ? 0.09 : 0.1, 10), M(L.body)));
			sph(0.1, L.body, pts[pts.length - 1], null, tail, 14);
		} else if (L.tail === "bushy") {
			const t = group([0, 0, 0], tail);
			t.rotation.x = -0.75;
			sph(0.32, L.body, [0, 0.12, -0.5], [0.85, 0.85, 1.7], t);
			sph(0.2, "#ffffff", [0, 0.2, -0.98], [1, 1, 1.1], t, 20);
		} else if (L.tail === "puff") sph(0.2, "#ffffff", [0, 0, 0.02], null, tail, 20);
		else if (L.tail === "feather") {
			for (const [x, c, r] of [[-0.1, "#3a7bd5", 0.25], [0.1, "#e5484d", -0.25]]) {
				const f = sph(0.2, c, [x, -0.25, -0.12], [0.45, 1.8, 0.25], tail, 18);
				f.rotation.set(0.55, 0, r);
			}
		}

		// head
		const head = (P.head = group([0, 1.72, 0.08], model));
		sph(0.68, L.body, [0, 0, 0], [1.06, 0.98, 0.96], head);
		// the white face is a slightly bigger cap that shows only in front
		if (k === "penguin") sph(0.66, "#ffffff", [0, -0.06, 0.09], [0.9, 0.86, 0.96], head);
		if (k === "parrot") sph(0.42, L.belly, [0, -0.12, 0.36], [1, 0.9, 0.55], head);
		if (L.muzzle) sph(0.27, L.belly, [0, -0.2, 0.52], [1.25, 0.82, 0.72], head, 24);
		if (L.snout) { const s = sph(0.26, "#ffffff", [0, -0.2, 0.55], [1.3, 0.75, 0.95], head, 24); s.rotation.x = 0.2; }
		if (L.spot) sph(0.2, L.spot, [0.32, 0.22, 0.48], [1, 0.8, 0.45], head, 20);
		if (L.patch) for (const s of [-1, 1]) { const p = sph(0.17, L.patch, [s * 0.25, 0.04, 0.55], [0.8, 1.12, 0.45], head, 20); p.rotation.z = s * -0.45; }
		if (L.cheeks) for (const s of [-1, 1]) sph(0.22, L.belly, [s * 0.44, -0.2, 0.36], [1, 0.9, 0.85], head, 20);

		// ears
		P.ears = [];
		const ear = (pos, rotZ, build) => { const e = group(pos, head); e.rotation.z = rotZ; build(e); P.ears.push(e); return e; };
		if (L.ear === "pointy") for (const s of [-1, 1]) ear([s * 0.38, 0.5, -0.02], s * -0.32, (e) => {
			const c = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.46, 20), M(L.body)); c.position.y = 0.16; e.add(c);
			const i = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.3, 16), M(L.inner)); i.position.set(0, 0.12, 0.1); i.scale.z = 0.5; e.add(i);
		});
		if (L.ear === "long") for (const s of [-1, 1]) ear([s * 0.22, 0.52, -0.04], s * -0.14, (e) => {
			const c = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.62, 8, 16), M(L.body)); c.position.y = 0.42; c.scale.z = 0.6; e.add(c);
			const i = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.48, 6, 12), M(L.inner)); i.position.set(0, 0.42, 0.06); i.scale.z = 0.35; e.add(i);
		});
		if (L.ear === "round") for (const s of [-1, 1]) ear([s * 0.46, 0.46, -0.06], 0, (e) => sph(0.2, L.earC, [0, 0, 0], [1, 1, 0.7], e, 20));
		if (L.ear === "small") for (const s of [-1, 1]) ear([s * 0.44, 0.44, 0], 0, (e) => { sph(0.17, L.body, [0, 0, 0], [1, 1, 0.55], e, 18); sph(0.1, L.inner, [0, 0, 0.06], [1, 1, 0.4], e, 14); });
		if (L.ear === "floppy") for (const s of [-1, 1]) ear([s * 0.56, 0.3, -0.04], s * 0.28, (e) => sph(0.24, L.earC, [0, -0.3, 0], [0.62, 1.45, 0.38], e, 20));
		if (L.ear === "crest") for (const [x, c, r] of [[-0.06, "#e5484d", -0.25], [0.1, "#f5a524", 0.3]]) ear([x, 0.58, -0.05], r, (e) => { const f = sph(0.12, c, [0, 0.18, 0], [0.55, 1.8, 0.45], e, 16); f.rotation.x = -0.3; });

		// eyes, which blink and close in sleep
		P.eyes = [];
		const eyeC = "#1f1a17", glint = "#ffffff";
		const shiny = (c) => this.mat(c, { roughness: 0.18 });
		for (const s of [-1, 1]) {
			const e = group([s * 0.25, 0.04, 0.6], head);
			const big = this.mood === "happy" ? 1.08 : 1;
			sph(0.105 * big, shiny(eyeC), [0, 0, 0], [1, 1.12, 0.55], e, 20);
			sph(L.patch ? 0.042 : 0.034, glint, [0.035, 0.045, 0.05], null, e, 10);
			if (this.mood === "sad") { const b = new THREE.Mesh(new THREE.CapsuleGeometry(0.025, 0.14, 4, 8), M(L.patch ? dark : "#5b4636")); b.position.set(0, 0.17, 0.02); b.rotation.z = Math.PI / 2 + s * 0.35; e.add(b); }
			P.eyes.push(e);
		}
		// blush
		if (this.mood === "happy" || this.mood === "sleep") for (const s of [-1, 1]) sph(0.1, this.mat("#ff7b9c", { transparent: true, opacity: 0.5 }), [s * 0.43, -0.16, 0.5], [1, 0.7, 0.4], head, 14);
		// nose, mouth or beak
		if (L.beak) {
			if (k === "parrot") {
				const b = sph(0.15, L.beak, [0, -0.15, 0.62], [0.9, 1.2, 1], head, 20);
				b.rotation.x = 0.4;
				sph(0.08, "#c46a1c", [0, -0.3, 0.6], [1, 0.8, 1], head, 14);
			} else {
				const b = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.24, 16), M(L.beak));
				b.position.set(0, -0.12, 0.66); b.rotation.x = Math.PI / 2; head.add(b);
			}
			P.mouth = null;
		} else {
			sph(0.065, this.mat(L.nose, { roughness: 0.25 }), [0, -0.1, 0.72], [1.3, 0.9, 0.8], head, 14);
			const happy = this.mood === "happy", sad = this.mood === "sad", sleep = this.mood === "sleep";
			const m = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.017, 6, 16, Math.PI), M(dark));
			m.position.set(0, sad ? -0.3 : -0.2, 0.68);
			m.rotation.z = sad ? 0 : Math.PI;
			if (sleep) m.scale.set(0.6, 0.4, 1);
			if (happy) m.scale.set(1.1, 1.2, 1);
			head.add(m);
			P.mouth = m;
			// an open mouth for yawns and eating
			P.open = sph(0.08, "#6b2a32", [0, -0.27, 0.66], [1, 0.1, 0.5], head, 14);
			if (L.tongue && happy) sph(0.06, "#ff7b9c", [0, -0.3, 0.69], [1, 1.2, 0.5], head, 12);
			if (L.teeth) { const tt = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.02), M("#ffffff")); tt.position.set(0, -0.27, 0.7); head.add(tt); }
		}
		if (L.whisk) for (const s of [-1, 1]) for (const r of [-0.12, 0.12]) {
			const w = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.38, 4), this.mat("#5a463a", { transparent: true, opacity: 0.55 }));
			w.position.set(s * 0.5, -0.17, 0.52); w.rotation.z = Math.PI / 2 + s * r; head.add(w);
		}

		// accessories that come with levels
		const a = { scarf: this.level >= 3, hat: this.level >= 5 && this.level < 10, glasses: this.level >= 7, crown: this.level >= 10 };
		if (a.scarf) {
			const s = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.11, 12, 32), M("#e5484d"));
			s.position.set(0, 1.24, 0.02); s.rotation.x = Math.PI / 2 - 0.12; s.scale.set(1.05, 1, 1); model.add(s);
			const end = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.42, 0.08), M("#c43a3f"));
			end.position.set(0.28, 1.0, 0.5); end.rotation.z = 0.2; model.add(end);
			P.scarfEnd = end;
		}
		if (a.hat) {
			const h = group([0, 0.62, 0], head);
			const c = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.62, 24), M("#7c5cff")); c.position.y = 0.28; h.add(c);
			const band = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.04, 8, 24), M("#f5b301")); band.rotation.x = Math.PI / 2; band.position.y = 0.04; h.add(band);
			sph(0.08, "#f5b301", [0, 0.62, 0], null, h, 12);
			h.rotation.z = -0.12;
		}
		if (a.glasses && this.mood !== "sleep") {
			for (const s of [-1, 1]) { const g = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.022, 8, 24), M(dark)); g.position.set(s * 0.25, 0.04, 0.68); head.add(g); }
			const br = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.2, 6), M(dark)); br.rotation.z = Math.PI / 2; br.position.set(0, 0.06, 0.72); head.add(br);
		}
		if (a.crown) {
			const gold = this.mat("#f5b301", { metalness: 0.65, roughness: 0.3 });
			const cr = group([0, 0.6, -0.02], head);
			const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.27, 0.16, 24, 1, true), gold); ring.material.side = THREE.DoubleSide; cr.add(ring);
			for (let i = 0; i < 5; i++) { const ang = (i / 5) * TAU, sp = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.2, 10), gold); sp.position.set(Math.sin(ang) * 0.28, 0.17, Math.cos(ang) * 0.28); cr.add(sp); }
			sph(0.05, "#e5484d", [0, 0.02, 0.3], null, cr, 10);
		}
		// lying down to sleep
		this.sleepPose = this.mood === "sleep";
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
		this.pose();
		this.draw();
	}
	draw() { this.renderer.render(this.scene, this.camera); }

	pose() {
		const P = this.p, t = this.t, L = LOOK[this.kind] || LOOK.cat;
		const root = this.root, pivot = P.pivot, head = P.head, body = P.body;
		// rest pose
		root.position.set(0, 0, 0); root.rotation.set(0, 0, 0); root.scale.set(1, 1, 1);
		pivot.rotation.set(0, 0, 0); pivot.position.set(0, 1.05, 0);
		body.rotation.set(0, 0, 0); body.scale.set(1, 1, 1); body.position.set(0, 0, 0);
		head.rotation.set(0, 0, 0); head.position.set(0, 1.72, 0.08);
		P.legs.forEach((l) => l.rotation.set(0, 0, 0));
		P.wings.forEach((w) => w.rotation.set(0, 0, w.userData.side * 0.08));
		P.ears.forEach((e) => (e.rotation.x = 0));
		P.tail.rotation.set(0, 0, 0);
		if (P.open) P.open.scale.y = 0.1;
		if (P.mouth) P.mouth.visible = true;
		let eyeOpen = 1;

		// breathing, a little sway of the tail, blinking
		const sleep = this.sleepPose;
		const br = Math.sin(t * (sleep ? 1.3 : 2.2));
		body.scale.set(1 + br * 0.012, 1 + br * 0.022, 1 + br * 0.012);
		head.position.y += br * 0.02;
		const wagFast = this.kind === "dog" && this.mood === "happy";
		P.tail.rotation.z = Math.sin(t * (wagFast ? 9 : 1.8)) * (wagFast ? 0.45 : 0.22);
		P.tail.rotation.y = Math.sin(t * 1.3) * 0.1;
		P.ears.forEach((e, i) => (e.rotation.x = Math.max(0, Math.sin(t * 0.7 + i * 0.6) - 0.96) * 6));
		if (L.bird) P.wings.forEach((w) => (w.rotation.z = w.userData.side * (0.08 + Math.max(0, Math.sin(t * 0.9) - 0.9) * 3)));
		if (!sleep && t > this.blinkAt) { if (t > this.blinkAt + 0.14) this.blinkAt = t + 2.5 + Math.random() * 3; else eyeOpen = 0.1; }

		// the head follows the pointer
		const lk = this.look;
		lk.x += (lk.tx - lk.x) * 0.12; lk.y += (lk.ty - lk.y) * 0.12;
		if (!sleep) { head.rotation.y = lk.x * 0.55; head.rotation.x = lk.y * 0.3; head.rotation.z = -lk.x * 0.08; }

		if (sleep && !this.move) {
			// curled up: lower, head resting, eyes shut
			pivot.position.y = 0.95;
			body.scale.y *= 0.9;
			head.position.set(0, 1.5, 0.2); head.rotation.set(0.32, 0.15, 0.18);
			P.legs.forEach((l) => (l.rotation.x = l.userData.front ? -0.9 : 0));
			eyeOpen = 0.08;
		}

		// walking: steps, a bob, and turning to face the way it goes
		const w = this.walkState;
		if (w) {
			const p = (t - w.t0) / w.dur;
			if (p >= 1) this.walkState = null;
			else {
				const side = (w.dir > 0 ? 1 : -1) * Math.PI / 2;
				// face the way out, turn round at the far end, face the way back, then face the front again
				const yaw = p < 0.42 ? side * step(p, 0, 0.05) : p < 0.92 ? side - 2 * side * step(p, 0.42, 0.5) : -side * (1 - step(p, 0.92, 1));
				root.rotation.y = yaw;
				const moving = p < 0.42 || (p > 0.5 && p < 0.92);
				const ph = t * 11;
				if (moving) this.gait(ph, 0.65);
				pivot.position.y += moving ? Math.abs(Math.sin(ph)) * 0.07 : 0;
				head.rotation.y *= 0.3;
			}
		}

		// a move
		const m = this.move;
		if (m) {
			const p = (t - m.t0) / m.dur;
			if (p >= 1) this.move = null;
			else eyeOpen = Math.min(eyeOpen, this.play(m.name, p, t) ?? 1);
		}
		P.eyes.forEach((e) => (e.scale.y = sleep && !m ? 0.08 : eyeOpen));
		if (P.mouth && sleep && !m) P.mouth.visible = true;

		// the shadow shrinks when the pet is up in the air
		const lift = Math.max(0, root.position.y + pivot.position.y - 1.05);
		const s = 1 / (1 + lift * 0.6);
		this.shadow.scale.set(s * (this.sleepPose ? 1.15 : 1), s, 1);
		this.shadow.position.x = root.position.x;
		this.shadow.material.opacity = s;
	}
	/** Legs (and wings) moving like steps; speed is in the phase, size is how far they swing. */
	gait(ph, size) {
		const P = this.p;
		P.legs.forEach((l, i) => (l.rotation.x = Math.sin(ph + (i % 2 ? Math.PI : 0) + (i > 1 ? Math.PI : 0)) * size));
		if (LOOK[this.kind]?.bird) { P.body.rotation.z = Math.sin(ph) * 0.12; P.wings.forEach((w) => (w.rotation.z = w.userData.side * (0.25 + Math.sin(ph * 2) * 0.1))); }
		P.tail.rotation.z += Math.sin(ph * 2) * 0.2;
	}
	/** One frame of a move at progress p (0–1). May return how open the eyes are. */
	play(name, p, t) {
		const P = this.p, root = this.root, pivot = P.pivot, head = P.head, body = P.body, L = LOOK[this.kind] || LOOK.cat;
		const jump = (a, b, h) => (pivot.position.y += hump(p, a, b) * h);
		const squash = (a, b, k) => { const x = hump(p, a, b) * k; body.scale.y *= 1 - x; body.scale.x *= 1 + x * 0.7; body.scale.z *= 1 + x * 0.7; pivot.position.y -= x * 0.6; };
		const paw = (i, x) => P.legs[i] && (P.legs[i].rotation.x = x);
		const wings = (z) => P.wings.forEach((w) => (w.rotation.z = w.userData.side * z));
		switch (name) {
			case "hop": squash(0, 0.25, 0.12); jump(0.2, 0.9, 0.45); squash(0.85, 1, 0.08); P.ears.forEach((e) => (e.rotation.x = -hump(p, 0.2, 0.9) * 0.5)); return;
			case "jump": squash(0, 0.2, 0.15); jump(0.18, 0.88, 0.9); squash(0.86, 1, 0.1); return;
			case "flip": squash(0, 0.2, 0.15); jump(0.18, 0.88, 1.2); pivot.rotation.x = -TAU * step(p, 0.22, 0.82); squash(0.86, 1, 0.12); return;
			case "spin": jump(0.1, 0.85, 0.5); root.rotation.y = TAU * step(p, 0.12, 0.82); return;
			case "turn": { // shows its back, wiggles the tail, turns back
				root.rotation.y = Math.PI * (step(p, 0, 0.25) - step(p, 0.72, 1));
				P.tail.rotation.z = Math.sin(t * 16) * 0.6 * hump(p, 0.2, 0.75);
				body.rotation.z = Math.sin(t * 16) * 0.08 * hump(p, 0.25, 0.7);
				head.rotation.y = 0.6 * hump(p, 0.35, 0.65);
				return;
			}
			case "roll": { const r = step(p, 0.1, 0.85); root.position.x = Math.sin(r * Math.PI) * 0.9; pivot.rotation.z = -TAU * r; squash(0.86, 1, 0.08); return; }
			case "chase": { root.rotation.y = TAU * 2 * step(p, 0.05, 0.9); this.gait(t * 16, 0.7); pivot.position.y += Math.abs(Math.sin(t * 16)) * 0.06; return; }
			case "zoomies": {
				// runs left and right, always facing where it runs
				const end = 1 - step(p, 0.9, 1), dir = Math.cos(p * TAU * 2) > 0 ? 1 : -1;
				root.position.x = Math.sin(p * TAU * 2) * 0.9 * end;
				root.rotation.y = dir * Math.PI / 2 * step(p, 0, 0.05) * end;
				this.gait(t * 20, 0.85);
				pivot.position.y += Math.abs(Math.sin(t * 20)) * 0.08;
				P.ears.forEach((e) => (e.rotation.x = -0.5));
				return;
			}
			case "pounce": {
				squash(0, 0.35, 0.22); body.rotation.x = 0.3 * hump(p, 0, 0.4);
				jump(0.35, 0.8, 0.6); root.position.z = Math.sin(clamp((p - 0.35) / 0.45) * Math.PI / 2) * 0.9 * (1 - step(p, 0.8, 1));
				P.tail.rotation.z = Math.sin(t * 22) * 0.4 * hump(p, 0, 0.35);
				paw(0, -1.1 * hump(p, 0.35, 0.8)); paw(1, -1.1 * hump(p, 0.35, 0.8));
				return;
			}
			case "stretch": {
				const s = hump(p, 0.05, 0.85);
				body.rotation.x = 0.4 * s; pivot.position.y -= 0.12 * s;
				paw(0, -0.9 * s); paw(1, -0.9 * s);
				head.rotation.x = -0.35 * hump(p, 0.3, 0.8); body.scale.z *= 1 + 0.15 * s;
				if (P.open) P.open.scale.y = 0.1 + 0.9 * hump(p, 0.35, 0.75);
				return 1 - 0.85 * hump(p, 0.35, 0.75);
			}
			case "beg": {
				const s = step(p, 0, 0.2) * (1 - step(p, 0.85, 1));
				body.rotation.x = -0.35 * s; pivot.position.y += 0.2 * s;
				paw(0, -1.5 * s + Math.sin(t * 10) * 0.25 * s); paw(1, -1.5 * s - Math.sin(t * 10) * 0.25 * s);
				head.rotation.z = Math.sin(t * 5) * 0.15 * s; head.rotation.x = -0.15 * s;
				P.tail.rotation.z = Math.sin(t * 14) * 0.5 * s;
				return;
			}
			case "wave": {
				const s = step(p, 0, 0.15) * (1 - step(p, 0.85, 1));
				if (L.bird) { P.wings[1].rotation.z = 0.08 + s * (2.2 + Math.sin(t * 14) * 0.5); }
				else { paw(1, -2.4 * s); P.legs[1].rotation.z = Math.sin(t * 12) * 0.5 * s; }
				head.rotation.z = -0.18 * s; body.rotation.z = -0.06 * s;
				return;
			}
			case "lookaround": head.rotation.y = Math.sin(p * TAU) * 0.9; head.rotation.x = -0.15 * hump(p, 0, 1); P.ears.forEach((e) => (e.rotation.x = 0.25 * Math.abs(Math.sin(p * TAU)))); return;
			case "yawn": {
				const s = hump(p, 0.1, 0.8);
				head.rotation.x = -0.4 * s; body.scale.y *= 1 + 0.06 * s;
				if (P.open) P.open.scale.y = 0.1 + 1.3 * s;
				if (P.mouth) P.mouth.visible = s < 0.2;
				paw(0, -0.5 * s); paw(1, -0.5 * s);
				return 1 - 0.92 * s;
			}
			case "eat": {
				head.rotation.x = 0.35 + Math.sin(t * 12) * 0.12 * hump(p, 0, 1);
				if (P.open) P.open.scale.y = 0.1 + Math.max(0, Math.sin(t * 12)) * 0.8 * hump(p, 0, 1);
				return 0.6;
			}
			case "shake": {
				const s = hump(p, 0, 1);
				body.rotation.y = Math.sin(t * 34) * 0.35 * s; head.rotation.y = Math.sin(t * 34 + 0.6) * 0.5 * s;
				P.ears.forEach((e, i) => (e.rotation.z += Math.sin(t * 34 + i) * 0.6 * s));
				return 1 - 0.85 * s;
			}
			case "dance": {
				const b = Math.sin(p * TAU * 4);
				pivot.rotation.z = b * 0.22; pivot.position.y += Math.abs(b) * 0.15;
				root.rotation.y = Math.sin(p * TAU * 2) * 0.5;
				if (L.bird) wings(0.6 + Math.abs(b) * 1.4); else { paw(0, -1.4 - b * 0.4); paw(1, -1.4 + b * 0.4); }
				head.rotation.z = -b * 0.2;
				if (p > 0.8) root.rotation.y += TAU * step(p, 0.8, 1);
				return;
			}
			case "flap": { wings(0.4 + Math.abs(Math.sin(t * 26)) * 1.6); jump(0.05, 0.95, 0.8); body.rotation.z = Math.sin(t * 6) * 0.06; P.tail.rotation.x = 0.3 * hump(p, 0, 1); return; }
			case "headbang": { head.rotation.x = Math.max(0, Math.sin(t * 14)) * 0.55 * hump(p, 0, 1); body.rotation.x = Math.max(0, Math.sin(t * 14)) * 0.08; P.ears.forEach((e) => (e.rotation.x = Math.sin(t * 14) * 0.6)); return 0.4; }
			case "binky": { squash(0, 0.2, 0.15); jump(0.18, 0.85, 0.85); root.rotation.y = 0.7 * hump(p, 0.2, 0.85); pivot.rotation.z = 0.5 * Math.sin(clamp((p - 0.2) / 0.65) * TAU); P.ears.forEach((e, i) => (e.rotation.z += (i ? -1 : 1) * 0.5 * hump(p, 0.25, 0.8))); return; }
			case "flop": { const s = step(p, 0.05, 0.3) * (1 - step(p, 0.75, 0.95)); pivot.rotation.z = -1.45 * s; pivot.position.y -= 0.32 * s; P.legs.forEach((l) => (l.rotation.x = -0.4 * s)); return 1 - 0.9 * hump(p, 0.3, 0.75); }
			case "hophop": { const k = (p * 3) % 1; pivot.position.y += Math.sin(k * Math.PI) * 0.45; body.scale.y *= 1 - hump(k, 0.85, 1) * 0.1; root.position.x = Math.sin(p * TAU) * 0.4; P.ears.forEach((e) => (e.rotation.x = -Math.sin(k * Math.PI) * 0.4)); return; }
			case "wobble": { pivot.rotation.z = Math.sin(p * TAU * 3) * 0.28 * (1 - p); head.rotation.z = -Math.sin(p * TAU * 3) * 0.15; return; }
			case "waddle": { pivot.rotation.z = Math.sin(t * 10) * 0.2; root.position.x = Math.sin(p * TAU) * 0.55; root.rotation.y = Math.cos(p * TAU) * 0.6; this.gait(t * 10, 0.5); wings(0.35 + Math.abs(Math.sin(t * 10)) * 0.4); return; }
			case "slide": {
				const s = step(p, 0, 0.18) * (1 - step(p, 0.82, 1));
				pivot.rotation.x = 1.35 * s; pivot.position.y -= 0.5 * s;
				root.rotation.y = Math.PI / 2 * s * (p < 0.5 ? 1 : -1);
				root.position.x = Math.sin(clamp((p - 0.15) / 0.7) * TAU) * 0.9;
				wings(0.4 * s + 0.08);
				return;
			}
		}
	}
	dispose() {
		cancelAnimationFrame(this.raf);
		this.ro.disconnect();
		this.root?.traverse((o) => o.geometry?.dispose());
		this.mats.forEach((m) => m.dispose());
		this.renderer.dispose();
		this.canvas.remove();
	}
}

/** Make a 3D pet in `host`. Returns null when WebGL does not work here. */
export function mount(host, opts) {
	if (!supported()) return null;
	try { return new Pet3D(host, opts); } catch { okGL = false; return null; }
}
window.Pet3D = { mount, supported, MOVES, LEN };
