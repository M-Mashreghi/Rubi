/* What each pet is made of: its skeleton, the soft shapes of its body (they melt into one surface),
 * its coat and markings, its eyes, and how it sits, lies and stands. Sizes are in metres-ish; the animal
 * stands on the floor (y = 0) looking toward +z. Each kind is a function so nothing is built until needed. */
import { cone, egg, leaf, fbm, noise, smoothstep } from "./pet-sculpt.js";

const mixc = (c, to, a) => { if (a <= 0) return; a = Math.min(1, a); c[0] += (to[0] - c[0]) * a; c[1] += (to[1] - c[1]) * a; c[2] += (to[2] - c[2]) * a; };
const mul = (c, k) => { c[0] *= k; c[1] *= k; c[2] *= k; };
const both = (f) => [f(-1, "l"), f(1, "r")].flat();

/* ---------- four-legged animals share one skeleton ---------- */
function quadBones(S) {
	const b = [
		["root", [0, 0, 0]],
		["hips", S.hips, "root"],
		["spine", S.spine, "hips"],
		["chest", S.chest, "spine"],
		["neck", S.neck, "chest"],
		["head", S.head, "neck"],
		["jaw", S.jaw, "head"],
	];
	for (const [s, l] of [[-1, "l"], [1, "r"]]) {
		const m = (p) => [p[0] * s, p[1], p[2]];
		b.push(["ear" + l.toUpperCase(), m(S.ear), "head"]);
		b.push(["f" + l + "0", m(S.f[0]), "chest"], ["f" + l + "1", m(S.f[1]), "f" + l + "0"], ["f" + l + "2", m(S.f[2]), "f" + l + "1"]);
		b.push(["h" + l + "0", m(S.h[0]), "hips"], ["h" + l + "1", m(S.h[1]), "h" + l + "0"], ["h" + l + "2", m(S.h[2]), "h" + l + "1"]);
	}
	S.tail.forEach((p, i) => b.push(["tail" + i, p, i ? "tail" + (i - 1) : "hips"]));
	return b;
}
/** Legs: upper, lower and foot for each of the four, melted into the body. */
function quadLegs(S, col, o = {}) {
	const R = o.r || {};
	return both((s, l) => {
		const m = (p) => [p[0] * s, p[1], p[2]];
		const F = S.f.map(m), H = S.h.map(m), pf = m(S.paw.f), ph = m(S.paw.h);
		return [
			egg(m(o.shoulder || [S.f[0][0] * 0.95, S.f[0][1] - 0.03, S.f[0][2] - 0.02]), R.shoulder || [0.07, 0.12, 0.09], { bone: "f" + l + "0", col, k: 0.06 }),
			cone(F[0], F[1], R.f0 || 0.07, R.f1 || 0.05, { bone: "f" + l + "0", col, k: 0.05 }),
			cone(F[1], F[2], R.f1 || 0.05, R.f2 || 0.036, { bone: "f" + l + "1", col, k: 0.03 }),
			egg(pf, R.pf || [0.045, 0.034, 0.055], { bone: "f" + l + "2", col, k: 0.03 }),
			egg(m(o.thigh || [S.h[0][0] * 0.95, S.h[0][1] - 0.1, S.h[0][2] + 0.03]), R.thigh || [0.08, 0.15, 0.13], { bone: "h" + l + "0", col, k: 0.07 }),
			cone(H[1], H[2], R.h1 || 0.055, R.h2 || 0.034, { bone: "h" + l + "1", col, k: 0.04 }),
			cone(H[2], [ph[0], ph[1] + 0.01, ph[2] - 0.02], R.h2 || 0.034, R.h3 || 0.034, { bone: "h" + l + "2", col, k: 0.03 }),
			egg(ph, R.ph || [0.045, 0.033, 0.06], { bone: "h" + l + "2", col, k: 0.03 }),
		];
	});
}
function tailShapes(S, col, r0, r1, o = {}) {
	const out = [];
	for (let i = 0; i < S.tail.length; i++) {
		const a = S.tail[i], b = S.tail[i + 1] || S.tailTip;
		const ra = r0 + (r1 - r0) * (i / S.tail.length), rb = r0 + (r1 - r0) * ((i + 1) / S.tail.length);
		out.push(cone(a, b, ra, rb, { bone: "tail" + i, col, k: o.k ?? 0.03 }));
	}
	out.push(egg(S.tailTip, [r1, r1, r1 * 1.2], { bone: "tail" + (S.tail.length - 1), col, k: 0.02 }));
	return out;
}

/* ---------- the cat: an orange tabby with white socks and bib ---------- */
function cat(lin) {
	const coat = lin("#d4843f"), dark = lin("#8f4a1c"), white = lin("#f1e9de"), pink = lin("#e7a0a0");
	const H = [0, 0.89, 0.45], hs = 1.15;
	const h = (x, y, z) => [H[0] + x * hs, H[1] + y * hs, H[2] + z * hs], r = (...v) => v.map((x) => x * hs);
	const S = {
		hips: [0, 0.6, -0.36], spine: [0, 0.63, -0.05], chest: [0, 0.62, 0.24], neck: [0, 0.72, 0.34], head: H, jaw: h(0, -0.06, 0.03),
		ear: h(0.085, 0.085, -0.02),
		f: [[0.095, 0.58, 0.28], [0.09, 0.32, 0.27], [0.088, 0.075, 0.29]],
		h: [[0.105, 0.58, -0.38], [0.11, 0.33, -0.27], [0.1, 0.13, -0.45]],
		paw: { f: [0.088, 0.034, 0.32], h: [0.1, 0.032, -0.4] },
		tail: [[0, 0.62, -0.54], [0, 0.54, -0.68], [0, 0.4, -0.78], [0, 0.27, -0.88], [0, 0.2, -1.01]], tailTip: [0, 0.22, -1.13],
	};
	const body = [
		egg([0, 0.6, -0.3], [0.16, 0.17, 0.19], { bone: "hips", col: coat, k: 0.1 }),
		egg([0, 0.575, -0.04], [0.15, 0.16, 0.22], { bone: "spine", col: coat, k: 0.1 }),
		egg([0, 0.6, 0.2], [0.14, 0.18, 0.16], { bone: "chest", col: coat, k: 0.1 }),
		cone([0, 0.66, 0.26], h(0, -0.02, -0.04), 0.105, 0.1, { bone: "neck", col: coat, k: 0.08 }),
		// head: skull, cheeks, the whisker pads and the bridge of the nose
		egg(h(0, 0.01, -0.01), r(0.14, 0.125, 0.135), { bone: "head", col: coat, k: 0.06 }),
		...both((s) => [egg(h(s * 0.07, -0.035, 0.05), r(0.08, 0.07, 0.075), { bone: "head", col: coat, k: 0.05 })]),
		...both((s) => [egg(h(s * 0.028, -0.05, 0.125), r(0.04, 0.032, 0.036), { bone: "head", col: white, k: 0.025 })]),
		egg(h(0, -0.01, 0.1), r(0.04, 0.035, 0.05), { bone: "head", col: coat, k: 0.04 }),
		...both((s) => [egg(h(s * 0.058, 0.008, 0.106), r(0.036, 0.03, 0.03), { cut: true, k: 0.012 })]),
		...quadLegs(S, coat),
		...tailShapes(S, coat, 0.046, 0.034),
	];
	const paint = (p, n, c) => {
		const [x, y, z] = p;
		const head = y > H[1] - 0.12 && z > H[2] - 0.12;
		// tabby stripes: across the back and sides, rings on legs and tail, lines on the forehead
		let st = 0;
		if (!head) {
			const legs = y < 0.42 && Math.abs(x) > 0.05;
			const v = legs ? y * 34 : z < -0.55 ? z * 30 + y * 6 : z * 26 + Math.abs(x) * 2;
			st = smoothstep(0.35, 0.75, Math.sin(v * Math.PI + fbm(x * 8, y * 8, z * 8) * 4) * 0.5 + 0.5);
			st *= smoothstep(0.42, 0.55, y + (legs ? 0.5 : 0)) * (n[1] > -0.35 ? 1 : 0.2);
		} else if (y > H[1] + 0.04) st = smoothstep(0.55, 0.85, Math.sin(x * 90) * 0.5 + 0.5) * smoothstep(H[1] + 0.04, H[1] + 0.1, y) * (z > H[2] - 0.04 ? 1 : 0.4);
		mixc(c, dark, st * 0.75);
		// white: muzzle and chin, the bib down the chest, belly, socks
		let w = 0;
		if (head) w = smoothstep(H[1] - 0.025, H[1] - 0.06, y) * smoothstep(H[2] + 0.06, H[2] + 0.11, z) * smoothstep(0.09, 0.045, Math.abs(x));
		w = Math.max(w, smoothstep(0.6, 0.66, z + (0.75 - y) * 0.35) * smoothstep(0.1, 0.05, Math.abs(x)) * (y < H[1] - 0.08 && y > 0.3 ? 1 : 0) * (z > 0.15 ? 1 : 0));
		w = Math.max(w, smoothstep(-0.2, -0.6, n[1]) * (y < 0.6 && z > -0.45 && z < 0.3 ? 1 : 0));
		w = Math.max(w, smoothstep(0.11, 0.07, y));
		mixc(c, white, w);
		mul(c, 0.88 + fbm(x * 14, y * 14, z * 14) * 0.24);
	};
	const earPaint = (p, n, c) => { mixc(c, dark, 0.35); if (n[2] > 0.2) mixc(c, pink, smoothstep(0.2, 0.7, n[2]) * smoothstep(S.ear[1] - 0.01, S.ear[1] + 0.03, p[1]) * 0.85); };
	return {
		type: "quad", bones: quadBones(S), body, paint,
		parts: [
			...both((s, l) => [{ bone: "ear" + l.toUpperCase(), shapes: [leaf(h(s * 0.072, 0.075, -0.025), { w: 0.085, h: 0.135, t: 0.016, cup: 0.7, round: 0.1, rot: [0.1, s * -0.2, s * 0.28] }, { col: coat })], paint: earPaint, fur: { len: 0.01, shells: 6 } }]),
			{ bone: "jaw", shapes: [egg(h(0, -0.088, 0.1), r(0.042, 0.022, 0.045), { col: white })], paint: null, fur: { len: 0.008, shells: 5 } },
			{ bone: "head", shapes: [egg(h(0, -0.075, 0.085), r(0.05, 0.026, 0.05), { col: lin("#5a1f24") })], fur: false, mat: { roughness: 0.5 } },
			{ bone: "head", shapes: [egg(h(0, -0.025, 0.168), r(0.02, 0.014, 0.012), { col: lin("#d8857f"), rot: [-0.4, 0, 0] }), ...both((s) => [egg(h(s * 0.008, -0.031, 0.179), r(0.005, 0.0035, 0.004), { cut: true })])], fur: false, cell: 0.0025, mat: { roughness: 0.4, clearcoat: 0.3 } },
		],
		fur: { len: 0.012, dens: 300, shells: 7, grav: 0.4 },
		eye: { at: h(0.058, 0.008, 0.1), r: 0.031 * hs, out: 0.42, iris: ["#e8e48a", "#b9b034", "#7e7a1e"], pupil: "slit", lid: "#b9763b", sclera: "#cfc49a" },
		whiskers: { at: h(0.034, -0.055, 0.145), len: 0.17, n: 4 },
		ears: ["earL", "earR"], earSad: [0.5, 0, 0.5],
		tail: ["tail0", "tail1", "tail2", "tail3", "tail4"],
		tailMood: {
			happy: [[-0.9, 0, 0], [-0.5, 0, 0], [-0.3, 0, 0], [0.2, 0, 0], [0.5, 0, 0]],
			ok: [[-0.3, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]],
			sad: [[0.2, 0, 0], [0.1, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]],
		},
		rest: "sit",
		poses: {
			sit: SIT,
			lie: {
				y: -0.43, z: 0,
				spine: [0, 0.08, 0], chest: [0, 0.1, 0], neck: [0.35, 0.15, 0], head: [0.2, 0.15, 0.15],
				fl0: [0.7, 0, 0], fr0: [0.7, 0, 0], fl1: [1.0, 0, 0], fr1: [1.0, 0, 0], fl2: [0, 0, 0], fr2: [0, 0, 0],
				hl0: [-1.15, 0, -0.25], hr0: [-1.15, 0, 0.25], hl1: [2.4, 0, 0], hr1: [2.4, 0, 0], hl2: [-1.2, 0, 0], hr2: [-1.2, 0, 0],
				tail0: [1.3, -0.4, 0], tail1: [0.15, -0.6, 0], tail2: [0, -0.6, 0], tail3: [0, -0.6, 0], tail4: [0, -0.5, 0],
			},
		},
		acc: { neck: { at: [0, 0.74, 0.37], r: 0.115, tilt: -0.75 }, head: { top: h(0, 0.12, -0.02), r: 0.11 } },
		view: { y: 0.62, h: 1.7 },
		shadow: 1.1,
	};
}

/* ---------- the builder the other four-legged pets share ---------- */
const SIT = {
	y: -0.33, z: 0.02,
	hips: [-0.62, 0, 0], spine: [-0.05, 0, 0], chest: [0.1, 0, 0], neck: [0.2, 0, 0], head: [0.32, 0, 0],
	fl0: [0.55, 0, -0.03], fr0: [0.55, 0, 0.03], fl1: [0.02, 0, 0], fr1: [0.02, 0, 0], fl2: [-0.05, 0, 0], fr2: [-0.05, 0, 0],
	hl0: [-1.15, 0, -0.3], hr0: [-1.15, 0, 0.3], hl1: [2.4, 0, 0], hr1: [2.4, 0, 0], hl2: [-1.15, 0, 0], hr2: [-1.15, 0, 0],
	tail0: [1.25, 0, 0.3], tail1: [0.3, 0.6, 0], tail2: [0.25, 0.6, 0], tail3: [0.2, 0.6, 0], tail4: [0.1, 0.5, 0],
};
const LIE = {
	y: -0.43, z: 0,
	spine: [0, 0.08, 0], chest: [0, 0.1, 0], neck: [0.35, 0.15, 0], head: [0.2, 0.15, 0.15],
	fl0: [0.7, 0, 0], fr0: [0.7, 0, 0], fl1: [1.0, 0, 0], fr1: [1.0, 0, 0], fl2: [0, 0, 0], fr2: [0, 0, 0],
	hl0: [-1.15, 0, -0.25], hr0: [-1.15, 0, 0.25], hl1: [2.4, 0, 0], hr1: [2.4, 0, 0], hl2: [-1.2, 0, 0], hr2: [-1.2, 0, 0],
	tail0: [1.3, -0.4, 0], tail1: [0.15, -0.6, 0], tail2: [0, -0.6, 0], tail3: [0, -0.6, 0], tail4: [0, -0.5, 0],
};
const scaleY = (P, k) => ({ ...P, y: P.y * k });
const over = (P, o) => { const r = { ...P }; for (const n in o) r[n] = o[n]; return r; };

function mammal(o) {
	const { S, coat } = o;
	const T = o.torso;
	const body = [
		egg(T.hips[0], T.hips[1], { bone: "hips", col: coat, k: T.k ?? 0.1 }),
		egg(T.belly[0], T.belly[1], { bone: "spine", col: coat, k: T.k ?? 0.1 }),
		egg(T.chest[0], T.chest[1], { bone: "chest", col: coat, k: T.k ?? 0.1 }),
		cone(T.neck[0], T.neck[1], T.neck[2], T.neck[3], { bone: "neck", col: coat, k: 0.08 }),
		...o.head,
		...quadLegs(S, coat, o.legs || {}),
		...(o.tailShapes || tailShapes(S, coat, ...(o.tailR || [0.045, 0.034]))),
		...(o.extra || []),
	];
	return { type: "quad", bones: quadBones(S), body, ears: ["earL", "earR"], tail: S.tail.map((_, i) => "tail" + i), ...o.rest_ };
}

/* ---------- the dog: a golden, friendly mutt with soft ears ---------- */
function dog(lin) {
	const coat = lin("#c38a4a"), light = lin("#efd9b4"), dark = lin("#8a5a2c"), black = lin("#1b1716");
	const H = [0, 0.91, 0.55], hs = 1.12;
	const h = (x, y, z) => [H[0] + x * hs, H[1] + y * hs, H[2] + z * hs], r = (...v) => v.map((x) => x * hs);
	const S = {
		hips: [0, 0.66, -0.42], spine: [0, 0.69, -0.06], chest: [0, 0.68, 0.3], neck: [0, 0.78, 0.42], head: H, jaw: h(0, -0.06, 0.02),
		ear: h(0.12, 0.09, -0.03),
		f: [[0.12, 0.64, 0.34], [0.115, 0.36, 0.33], [0.11, 0.09, 0.35]],
		h: [[0.13, 0.64, -0.44], [0.135, 0.38, -0.3], [0.125, 0.15, -0.52]],
		paw: { f: [0.11, 0.04, 0.39], h: [0.125, 0.04, -0.47] },
		tail: [[0, 0.7, -0.62], [0, 0.66, -0.76], [0, 0.57, -0.88], [0, 0.46, -0.96], [0, 0.36, -1.02]], tailTip: [0, 0.29, -1.07],
	};
	const head = [
		egg(h(0, 0.025, -0.02), r(0.13, 0.12, 0.13), { bone: "head", col: coat, k: 0.06 }),
		...both((s) => [egg(h(s * 0.065, -0.035, 0.035), r(0.08, 0.075, 0.08), { bone: "head", col: coat, k: 0.05 })]),
		egg(h(0, 0.045, 0.07), r(0.075, 0.05, 0.06), { bone: "head", col: coat, k: 0.05 }),
		cone(h(0, -0.03, 0.07), h(0, -0.04, 0.235), 0.075 * hs, 0.055 * hs, { bone: "head", col: light, k: 0.05 }),
		...both((s) => [egg(h(s * 0.032, -0.058, 0.2), r(0.042, 0.036, 0.055), { bone: "head", col: light, k: 0.03 })]),
		...both((s) => [egg(h(s * 0.062, 0.03, 0.1), r(0.034, 0.028, 0.03), { cut: true, k: 0.012 })]),
	];
	const paint = (p, n, c) => {
		const [x, y, z] = p;
		const inHead = y > H[1] - 0.15 && z > H[2] - 0.12;
		// darker along the back and on the top of the head, lighter underneath, on the chest, muzzle and feet
		mixc(c, dark, smoothstep(0.35, 0.85, n[1]) * smoothstep(0.62, 0.75, y) * (inHead ? 0.4 : 0.55));
		let l = smoothstep(-0.1, -0.6, n[1]) * (y < 0.72 ? 1 : 0);
		l = Math.max(l, smoothstep(0.42, 0.5, z) * smoothstep(0.12, 0.06, Math.abs(x)) * (y < 0.86 && !inHead ? 1 : 0));
		if (inHead) l = Math.max(l, smoothstep(H[2] + 0.09, H[2] + 0.15, z) * smoothstep(H[1], H[1] - 0.04, y) * 0.9);
		l = Math.max(l, smoothstep(0.14, 0.08, y) * 0.8);
		mixc(c, light, l);
		mul(c, 0.9 + fbm(x * 10, y * 10, z * 10) * 0.2);
	};
	const d = mammal({
		S, coat, head,
		torso: { hips: [[0, 0.66, -0.36], [0.19, 0.2, 0.24]], belly: [[0, 0.63, -0.04], [0.19, 0.2, 0.28]], chest: [[0, 0.66, 0.26], [0.19, 0.24, 0.21]], neck: [[0, 0.74, 0.32], h(0, -0.03, -0.06), 0.15, 0.13] },
		legs: { r: { shoulder: [0.08, 0.13, 0.1], f0: 0.075, f1: 0.055, f2: 0.042, pf: [0.05, 0.038, 0.065], thigh: [0.09, 0.16, 0.14], h1: 0.06, h2: 0.04, h3: 0.04, ph: [0.05, 0.036, 0.065] } },
		tailR: [0.05, 0.03],
	});
	return {
		...d, paint, wag: true, pant: true,
		parts: [
			...both((s, l) => [{ bone: "ear" + l.toUpperCase(), shapes: [leaf(h(s * 0.115, 0.085, -0.03), { w: 0.06, h: 0.17, t: 0.016, cup: 0.15, round: 1.5, rot: [0.1, s * 1.45, -s * 2.65] }, { col: dark })], paint: (p, n, c) => mul(c, 0.85 + fbm(p[0] * 20, p[1] * 20, p[2] * 20) * 0.3), fur: { len: 0.016, shells: 7 } }]),
			{ bone: "jaw", shapes: [cone(h(0, -0.085, 0.06), h(0, -0.088, 0.2), 0.045 * hs, 0.036 * hs, { col: light })], paint: null, fur: { len: 0.01, shells: 5 } },
			{ bone: "jaw", shapes: [egg(h(0, -0.07, 0.17), r(0.03, 0.008, 0.055), { col: lin("#e0707a") })], fur: false, mat: { roughness: 0.35 } },
			{ bone: "head", shapes: [cone(h(0, -0.07, 0.07), h(0, -0.07, 0.2), 0.045, 0.035, { col: lin("#4a1a1e") })], fur: false, mat: { roughness: 0.5 } },
			{ bone: "head", shapes: [egg(h(0, -0.024, 0.292), r(0.04, 0.03, 0.028), { col: black }), ...both((s) => [egg(h(s * 0.015, -0.032, 0.316), r(0.009, 0.007, 0.009), { cut: true })])], fur: false, cell: 0.003, mat: { roughness: 0.55, clearcoat: 0.15, envMapIntensity: 0.25 } },
		],
		fur: { len: 0.017, dens: 220, shells: 8, grav: 0.5 },
		eye: { at: h(0.062, 0.03, 0.1), r: 0.028 * hs, out: 0.3, iris: ["#8a5428", "#5a3214", "#2e1a0a"], pupil: "round", lid: "#7a4e26", sclera: "#3a2618" },
		earSad: [0.3, 0, -0.3],
		tailMood: {
			happy: [[-0.7, 0, 0], [-0.4, 0, 0], [-0.3, 0, 0], [-0.2, 0, 0], [0, 0, 0]],
			ok: [[-0.3, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]],
			sad: [[0.4, 0, 0], [0.2, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]],
		},
		rest: "sit",
		poses: { sit: over(SIT, { y: -0.36, head: [0.25, 0, 0] }), lie: over(LIE, { y: -0.47 }) },
		acc: { neck: { at: [0, 0.8, 0.44], r: 0.15, tilt: -0.7 }, head: { top: h(0, 0.14, -0.02), r: 0.12 } },
		view: { y: 0.66, h: 1.85 }, shadow: 1.25, stride: 6.5,
	};
}

/* ---------- the fox: red coat, black socks, white chest and tail tip ---------- */
function fox(lin) {
	const coat = lin("#cf5e1d"), white = lin("#f3ede3"), black = lin("#211915"), cream = lin("#ead8c0");
	const H = [0, 0.9, 0.52], hs = 1.0;
	const h = (x, y, z) => [H[0] + x * hs, H[1] + y * hs, H[2] + z * hs], r = (...v) => v.map((x) => x * hs);
	const S = {
		hips: [0, 0.6, -0.38], spine: [0, 0.62, -0.05], chest: [0, 0.62, 0.26], neck: [0, 0.72, 0.38], head: H, jaw: h(0, -0.05, 0.03),
		ear: h(0.07, 0.085, -0.03),
		f: [[0.09, 0.58, 0.3], [0.085, 0.32, 0.29], [0.082, 0.075, 0.31]],
		h: [[0.1, 0.58, -0.4], [0.105, 0.34, -0.28], [0.095, 0.13, -0.47]],
		paw: { f: [0.082, 0.032, 0.34], h: [0.095, 0.03, -0.42] },
		tail: [[0, 0.6, -0.56], [0, 0.52, -0.72], [0, 0.43, -0.86], [0, 0.36, -1.0], [0, 0.32, -1.14]], tailTip: [0, 0.31, -1.26],
	};
	const head = [
		egg(h(0, 0.015, -0.02), r(0.115, 0.1, 0.115), { bone: "head", col: coat, k: 0.06 }),
		...both((s) => [egg(h(s * 0.07, -0.035, 0.01), r(0.085, 0.065, 0.075), { bone: "head", col: coat, k: 0.05 })]),
		cone(h(0, -0.015, 0.05), h(0, -0.042, 0.205), 0.06 * hs, 0.026 * hs, { bone: "head", col: coat, k: 0.045 }),
		...both((s) => [egg(h(s * 0.05, 0.022, 0.08), r(0.03, 0.025, 0.026), { cut: true, k: 0.012 })]),
	];
	// the brush: fuller in the middle, with a white tip
	const tail = [];
	for (let i = 0; i < S.tail.length; i++) {
		const a = S.tail[i], b = S.tail[i + 1] || S.tailTip, ra = [0.05, 0.085, 0.1, 0.1, 0.085][i], rb = [0.085, 0.1, 0.1, 0.085, 0.06][i];
		tail.push(cone(a, b, ra, rb, { bone: "tail" + i, col: coat, k: 0.05 }));
	}
	tail.push(egg(S.tailTip, [0.06, 0.06, 0.08], { bone: "tail4", col: white, k: 0.04 }));
	const paint = (p, n, c) => {
		const [x, y, z] = p;
		const inHead = y > H[1] - 0.12 && z > H[2] - 0.12;
		let w = 0;
		if (inHead) w = smoothstep(H[1] - 0.025, H[1] - 0.05, y) * smoothstep(H[2] - 0.02, H[2] + 0.04, z) + smoothstep(H[2] + 0.06, H[2] + 0.1, z) * smoothstep(H[1] - 0.015, H[1] - 0.035, y);
		w = Math.max(w, smoothstep(0.38, 0.46, z) * smoothstep(0.1, 0.06, Math.abs(x)) * (y < H[1] - 0.05 && y > 0.4 ? 1 : 0));
		w = Math.max(w, smoothstep(-0.25, -0.6, n[1]) * (y < 0.58 && z > -0.4 && z < 0.3 ? 0.8 : 0));
		w = Math.max(w, smoothstep(-1.17, -1.22, z) * (y > 0.15 ? 1 : 0));
		mixc(c, white, Math.min(1, w));
		mixc(c, black, smoothstep(0.32, 0.2, y) * (Math.abs(x) > 0.04 ? 1 : 0) * (z > -0.6 ? 1 : 0));
		mul(c, 0.9 + fbm(x * 10, y * 10, z * 10) * 0.2);
	};
	const d = mammal({
		S, coat, head,
		torso: { hips: [[0, 0.6, -0.32], [0.14, 0.16, 0.19]], belly: [[0, 0.58, -0.04], [0.135, 0.15, 0.22]], chest: [[0, 0.61, 0.22], [0.13, 0.18, 0.16]], neck: [[0, 0.66, 0.28], h(0, -0.02, -0.05), 0.1, 0.09] },
		legs: { r: { f0: 0.062, f1: 0.042, f2: 0.032, pf: [0.04, 0.03, 0.05], thigh: [0.075, 0.14, 0.12], h1: 0.05, h2: 0.032, h3: 0.031, ph: [0.04, 0.03, 0.055] } },
		tailShapes: tail,
	});
	return {
		...d, paint,
		parts: [
			...both((s, l) => [{ bone: "ear" + l.toUpperCase(), shapes: [leaf(h(s * 0.068, 0.07, -0.03), { w: 0.075, h: 0.15, t: 0.014, cup: 0.7, round: 0.05, rot: [0.08, s * -0.18, s * 0.24] }, { col: coat })], paint: (p, n, c) => { if (n[2] < -0.1) mixc(c, black, 0.9); else mixc(c, cream, smoothstep(0.3, 0.8, n[2]) * 0.6); if (p[1] > S.ear[1] + 0.1) mixc(c, black, 0.7); }, fur: { len: 0.01, shells: 6 } }]),
			{ bone: "jaw", shapes: [cone(h(0, -0.07, 0.07), h(0, -0.07, 0.17), 0.035, 0.018, { col: white })], paint: null, fur: { len: 0.008, shells: 5 } },
			{ bone: "head", shapes: [cone(h(0, -0.058, 0.07), h(0, -0.058, 0.17), 0.033, 0.017, { col: lin("#4a1a1e") })], fur: false, mat: { roughness: 0.5 } },
			{ bone: "head", shapes: [egg(h(0, -0.038, 0.21), r(0.021, 0.017, 0.018), { col: black }), ...both((s) => [egg(h(s * 0.008, -0.044, 0.226), r(0.005, 0.004, 0.006), { cut: true })])], fur: false, cell: 0.0025, mat: { roughness: 0.3, clearcoat: 0.6 } },
		],
		fur: { len: 0.016, dens: 240, shells: 8, grav: 0.45 },
		eye: { at: h(0.05, 0.022, 0.083), r: 0.025, out: 0.4, iris: ["#f6c050", "#d8861c", "#8a4a0a"], pupil: "slit", lid: "#b8521c", sclera: "#c89a5a" },
		whiskers: { at: h(0.022, -0.04, 0.17), len: 0.12, n: 3, color: "#2a221e" },
		earSad: [0.5, 0, 0.5],
		tailMood: {
			happy: [[-0.3, 0, 0], [-0.2, 0, 0], [0, 0, 0], [0.1, 0, 0], [0.2, 0, 0]],
			ok: [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]],
			sad: [[0.4, 0, 0], [0.2, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]],
		},
		rest: "sit",
		poses: { sit: over(SIT, { tail0: [0.9, 0, 0.6], tail1: [0, 0.6, 0], tail2: [0.1, 0.6, 0], tail3: [0.1, 0.5, 0], tail4: [0, 0.4, 0] }), lie: LIE },
		acc: { neck: { at: [0, 0.74, 0.4], r: 0.105, tilt: -0.75 }, head: { top: h(0, 0.11, -0.02), r: 0.1 } },
		view: { y: 0.62, h: 1.75 }, shadow: 1.15,
	};
}

/* ---------- the rabbit: a wild-brown bunny with a white belly and tail ---------- */
function rabbit(lin) {
	const coat = lin("#8f7760"), white = lin("#f2ede6"), dark = lin("#5e4a38"), pink = lin("#e8a8a8");
	const H = [0, 0.66, 0.36], hs = 1.0;
	const h = (x, y, z) => [H[0] + x * hs, H[1] + y * hs, H[2] + z * hs], r = (...v) => v.map((x) => x * hs);
	const S = {
		hips: [0, 0.38, -0.28], spine: [0, 0.42, -0.08], chest: [0, 0.42, 0.14], neck: [0, 0.5, 0.24], head: H, jaw: h(0, -0.06, 0.03),
		ear: h(0.035, 0.09, -0.05),
		f: [[0.075, 0.36, 0.19], [0.072, 0.2, 0.21], [0.07, 0.06, 0.23]],
		h: [[0.11, 0.36, -0.28], [0.12, 0.22, -0.16], [0.11, 0.08, -0.32]],
		paw: { f: [0.07, 0.024, 0.26], h: [0.11, 0.028, -0.22] },
		tail: [[0, 0.4, -0.48]], tailTip: [0, 0.43, -0.53],
	};
	const head = [
		egg(h(0, 0.01, -0.02), r(0.11, 0.1, 0.12), { bone: "head", col: coat, k: 0.06 }),
		...both((s) => [egg(h(s * 0.055, -0.035, 0.035), r(0.07, 0.065, 0.075), { bone: "head", col: coat, k: 0.05 })]),
		egg(h(0, -0.03, 0.09), r(0.055, 0.05, 0.055), { bone: "head", col: coat, k: 0.04 }),
		...both((s) => [egg(h(s * 0.02, -0.05, 0.125), r(0.028, 0.025, 0.028), { bone: "head", col: white, k: 0.02 })]),
		...both((s) => [egg(h(s * 0.07, 0.022, 0.045), r(0.032, 0.03, 0.03), { cut: true, k: 0.012 })]),
	];
	const paint = (p, n, c) => {
		const [x, y, z] = p;
		mixc(c, dark, smoothstep(0.4, 0.9, n[1]) * 0.45);
		let w = smoothstep(-0.15, -0.55, n[1]) * (y < 0.42 ? 1 : 0);
		w = Math.max(w, smoothstep(0.08, 0.04, y) * 0.6);
		if (y > H[1] - 0.12 && z > H[2]) w = Math.max(w, smoothstep(H[1] - 0.04, H[1] - 0.07, y) * smoothstep(H[2] + 0.06, H[2] + 0.1, z) * 0.9);
		mixc(c, white, w);
		mul(c, 0.86 + fbm(x * 18, y * 18, z * 18) * 0.28);
	};
	const d = mammal({
		S, coat, head,
		torso: { k: 0.12, hips: [[0, 0.36, -0.24], [0.19, 0.21, 0.23]], belly: [[0, 0.35, -0.04], [0.16, 0.18, 0.2]], chest: [[0, 0.39, 0.13], [0.13, 0.16, 0.13]], neck: [[0, 0.44, 0.18], h(0, -0.04, -0.06), 0.1, 0.09] },
		legs: { r: { shoulder: [0.05, 0.09, 0.07], f0: 0.045, f1: 0.035, f2: 0.028, pf: [0.03, 0.024, 0.045], thigh: [0.09, 0.14, 0.16], h1: 0.05, h2: 0.035, h3: 0.032, ph: [0.042, 0.028, 0.11] } },
		tailShapes: [egg(S.tailTip, [0.06, 0.06, 0.055], { bone: "tail0", col: white, k: 0.03 })],
	});
	return {
		...d, paint, hopper: true,
		parts: [
			...both((s, l) => [{ bone: "ear" + l.toUpperCase(), shapes: [leaf(h(s * 0.04, 0.075, -0.05), { w: 0.05, h: 0.27, t: 0.013, cup: 0.7, round: 1.5, rot: [-0.2, s * 0.3, -s * 0.16] }, { col: coat })], paint: (p, n, c) => { mixc(c, pink, smoothstep(0.15, 0.6, n[2]) * smoothstep(S.ear[1], S.ear[1] + 0.05, p[1]) * 0.75); if (p[1] > S.ear[1] + 0.22) mixc(c, dark, 0.5); mul(c, 0.9 + fbm(p[0] * 20, p[1] * 20, p[2] * 20) * 0.2); }, fur: { len: 0.008, shells: 5 } }]),
			{ bone: "jaw", shapes: [egg(h(0, -0.083, 0.09), r(0.03, 0.018, 0.035), { col: white })], paint: null, fur: { len: 0.008, shells: 5 } },
			{ bone: "head", shapes: [egg(h(0, -0.072, 0.09), r(0.035, 0.02, 0.035), { col: lin("#4a1a1e") })], fur: false, mat: { roughness: 0.5 } },
			{ bone: "head", shapes: [egg(h(0, -0.02, 0.15), r(0.014, 0.01, 0.01), { col: lin("#c98a8a"), rot: [-0.3, 0, 0] })], fur: false, cell: 0.0025, mat: { roughness: 0.4 } },
			{ bone: "jaw", shapes: [egg(h(0, -0.07, 0.135), r(0.012, 0.014, 0.004), { col: white })], fur: false, cell: 0.002, mat: { roughness: 0.3 } },
		],
		fur: { len: 0.015, dens: 260, shells: 8, grav: 0.3 },
		eye: { at: h(0.068, 0.022, 0.045), r: 0.03, out: 0.95, iris: ["#5a3418", "#2e1a0c", "#120904"], pupil: "big", lid: "#7a6450", sclera: "#2a1a10" },
		whiskers: { at: h(0.025, -0.045, 0.13), len: 0.13, n: 3 },
		earSad: [0.9, 0, 0.6],
		tail: ["tail0"],
		rest: "stand",
		poses: { stand: { y: -0.05, hips: [-0.12, 0, 0], hl0: [-0.45, 0, 0], hr0: [-0.45, 0, 0], hl1: [0.9, 0, 0], hr1: [0.9, 0, 0], hl2: [-0.45, 0, 0], hr2: [-0.45, 0, 0], fl0: [0.12, 0, 0], fr0: [0.12, 0, 0], neck: [-0.1, 0, 0] }, lie: { y: -0.08, fl0: [0.4, 0, 0], fr0: [0.4, 0, 0], fl1: [0.6, 0, 0], fr1: [0.6, 0, 0], hl0: [-0.3, 0, 0], hr0: [-0.3, 0, 0], hl1: [0.5, 0, 0], hr1: [0.5, 0, 0], neck: [0.25, 0, 0], head: [0.1, 0, 0], earL: [1.0, 0, -0.2], earR: [1.0, 0, 0.2] } },
		acc: { neck: { at: [0, 0.5, 0.25], r: 0.1, tilt: -0.6 }, head: { top: h(0, 0.1, -0.04), r: 0.09 } },
		view: { y: 0.52, h: 1.45 }, shadow: 0.95, stride: 6,
	};
}

/* ---------- the panda: chunky, black and white, likes to sit ---------- */
function panda(lin) {
	const white = lin("#f1eee6"), black = lin("#1d1a19");
	const H = [0, 0.95, 0.55], hs = 1.1;
	const h = (x, y, z) => [H[0] + x * hs, H[1] + y * hs, H[2] + z * hs], r = (...v) => v.map((x) => x * hs);
	const S = {
		hips: [0, 0.62, -0.4], spine: [0, 0.66, -0.05], chest: [0, 0.66, 0.28], neck: [0, 0.76, 0.4], head: H, jaw: h(0, -0.065, 0.03),
		ear: h(0.105, 0.095, -0.03),
		f: [[0.15, 0.62, 0.32], [0.15, 0.36, 0.32], [0.145, 0.1, 0.34]],
		h: [[0.16, 0.62, -0.42], [0.16, 0.38, -0.3], [0.155, 0.15, -0.48]],
		paw: { f: [0.145, 0.05, 0.38], h: [0.155, 0.05, -0.43] },
		tail: [[0, 0.64, -0.6]], tailTip: [0, 0.62, -0.66],
	};
	const head = [
		egg(h(0, 0.02, -0.02), r(0.165, 0.145, 0.15), { bone: "head", col: white, k: 0.06 }),
		...both((s) => [egg(h(s * 0.085, -0.04, 0.03), r(0.1, 0.09, 0.09), { bone: "head", col: white, k: 0.05 })]),
		egg(h(0, -0.045, 0.11), r(0.07, 0.055, 0.06), { bone: "head", col: white, k: 0.04 }),
		...both((s) => [egg(h(s * 0.065, 0.02, 0.112), r(0.03, 0.026, 0.026), { cut: true, k: 0.012 })]),
	];
	const E = h(0.065, 0.02, 0.115);
	const paint = (p, n, c) => {
		const [x, y, z] = p;
		let b = 0;
		// legs and the band over the shoulders
		if (z > 0.05 && z < 0.5 && y < 0.88) b = Math.max(b, smoothstep(0.05, 0.11, Math.abs(x)) * (y < 0.7 ? 1 : smoothstep(0.88, 0.8, y)));
		if (z > 0.05 && z < 0.42 && y > 0.6 && y < 0.9) b = Math.max(b, smoothstep(0.08, 0.16, z) * smoothstep(0.42, 0.34, z));
		if (z < -0.15 && y < 0.62) b = Math.max(b, smoothstep(0.08, 0.14, Math.abs(x)) * smoothstep(0.62, 0.5, y));
		if (y < 0.16) b = 1;
		// the eye patches: tilted ovals
		for (const s of [-1, 1]) {
			const dx = x - s * E[0], dy = y - E[1] + 0.012, dz = z - E[2];
			const a = s * 0.55, u = dx * Math.cos(a) + dy * Math.sin(a), v = -dx * Math.sin(a) + dy * Math.cos(a);
			b = Math.max(b, smoothstep(1.15, 0.85, Math.sqrt((u / 0.042) ** 2 + (v / 0.06) ** 2 + (dz / 0.08) ** 2)));
		}
		mixc(c, black, b);
		mul(c, 0.92 + fbm(x * 12, y * 12, z * 12) * 0.16);
	};
	const d = mammal({
		S, coat: white, head,
		torso: { k: 0.12, hips: [[0, 0.6, -0.32], [0.23, 0.24, 0.25]], belly: [[0, 0.6, -0.02], [0.24, 0.25, 0.27]], chest: [[0, 0.66, 0.25], [0.21, 0.25, 0.2]], neck: [[0, 0.72, 0.3], h(0, -0.03, -0.05), 0.17, 0.15] },
		legs: { r: { shoulder: [0.11, 0.16, 0.13], f0: 0.1, f1: 0.08, f2: 0.066, pf: [0.07, 0.05, 0.08], thigh: [0.12, 0.2, 0.17], h1: 0.085, h2: 0.066, h3: 0.064, ph: [0.07, 0.05, 0.09] } },
		tailShapes: [egg(S.tailTip, [0.06, 0.06, 0.05], { bone: "tail0", col: white, k: 0.04 })],
	});
	return {
		...d, paint,
		parts: [
			...both((s, l) => [{ bone: "ear" + l.toUpperCase(), shapes: [leaf(h(s * 0.105, 0.07, -0.03), { w: 0.06, h: 0.11, t: 0.026, cup: 0.3, round: 1.5, rot: [0.1, s * 0.3, -s * 0.45] }, { col: black })], paint: null, fur: { len: 0.014, shells: 6 } }]),
			{ bone: "jaw", shapes: [egg(h(0, -0.09, 0.1), r(0.05, 0.024, 0.05), { col: white })], paint: null, fur: { len: 0.01, shells: 5 } },
			{ bone: "head", shapes: [egg(h(0, -0.078, 0.09), r(0.05, 0.026, 0.05), { col: lin("#3a1a1e") })], fur: false, mat: { roughness: 0.5 } },
			{ bone: "head", shapes: [egg(h(0, -0.03, 0.165), r(0.032, 0.022, 0.022), { col: black, rot: [-0.3, 0, 0] })], fur: false, cell: 0.003, mat: { roughness: 0.3, clearcoat: 0.5 } },
		],
		fur: { len: 0.02, dens: 200, shells: 8, grav: 0.4 },
		eye: { at: E, r: 0.022 * hs, out: 0.35, iris: ["#4a2c16", "#24140a", "#0e0805"], pupil: "round", lid: "#1d1a19", sclera: "#1d1410" },
		earSad: [0.3, 0, 0.2],
		tail: ["tail0"],
		rest: "sit",
		poses: { sit: over(SIT, { y: -0.36, hips: [-0.78, 0, 0], head: [0.4, 0, 0], fl0: [0.45, 0, -0.15], fr0: [0.45, 0, 0.15], fl1: [-0.5, 0, 0], fr1: [-0.5, 0, 0], hl0: [-1.1, 0, -0.45], hr0: [-1.1, 0, 0.45], hl1: [1.3, 0, 0], hr1: [1.3, 0, 0], hl2: [-0.3, 0, 0], hr2: [-0.3, 0, 0] }), lie: over(LIE, { y: -0.45 }) },
		acc: { neck: { at: [0, 0.8, 0.43], r: 0.17, tilt: -0.7 }, head: { top: h(0, 0.15, -0.03), r: 0.12 } },
		view: { y: 0.68, h: 1.95 }, shadow: 1.4, stride: 5,
	};
}

/* ---------- the hamster: a golden ball with cheek pouches ---------- */
function hamster(lin) {
	const coat = lin("#d39a55"), white = lin("#f5eee3"), pink = lin("#e9b0a6"), dark = lin("#9a6a3a");
	const H = [0, 0.4, 0.27], hs = 1.0;
	const h = (x, y, z) => [H[0] + x * hs, H[1] + y * hs, H[2] + z * hs], r = (...v) => v.map((x) => x * hs);
	const S = {
		hips: [0, 0.26, -0.14], spine: [0, 0.28, 0], chest: [0, 0.28, 0.12], neck: [0, 0.32, 0.18], head: H, jaw: h(0, -0.05, 0.03),
		ear: h(0.07, 0.075, -0.04),
		f: [[0.08, 0.2, 0.17], [0.08, 0.11, 0.2], [0.078, 0.04, 0.22]],
		h: [[0.11, 0.2, -0.12], [0.12, 0.12, -0.06], [0.115, 0.05, -0.12]],
		paw: { f: [0.078, 0.018, 0.235], h: [0.115, 0.02, -0.08] },
		tail: [[0, 0.18, -0.33]], tailTip: [0, 0.17, -0.36],
	};
	const head = [
		egg(h(0, 0.01, -0.02), r(0.125, 0.115, 0.12), { bone: "head", col: coat, k: 0.07 }),
		...both((s) => [egg(h(s * 0.08, -0.035, 0.02), r(0.085, 0.075, 0.08), { bone: "head", col: coat, k: 0.06 })]),
		egg(h(0, -0.03, 0.085), r(0.05, 0.042, 0.05), { bone: "head", col: coat, k: 0.04 }),
		...both((s) => [egg(h(s * 0.06, 0.025, 0.075), r(0.028, 0.026, 0.026), { cut: true, k: 0.012 })]),
	];
	const paint = (p, n, c) => {
		const [x, y, z] = p;
		mixc(c, dark, smoothstep(0.5, 0.95, n[1]) * smoothstep(0.3, 0.45, y) * 0.35);
		let w = smoothstep(-0.05, -0.5, n[1]);
		w = Math.max(w, smoothstep(0.26, 0.18, y) * 0.9);
		if (z > H[2] - 0.05) w = Math.max(w, smoothstep(H[1] - 0.02, H[1] - 0.06, y) * smoothstep(H[2] + 0.02, H[2] + 0.07, z));
		mixc(c, white, w);
		mixc(c, pink, smoothstep(0.035, 0.015, y));
		mul(c, 0.9 + fbm(x * 18, y * 18, z * 18) * 0.2);
	};
	const d = mammal({
		S, coat, head,
		torso: { k: 0.12, hips: [[0, 0.25, -0.12], [0.2, 0.2, 0.2]], belly: [[0, 0.25, 0], [0.2, 0.2, 0.2]], chest: [[0, 0.28, 0.12], [0.17, 0.18, 0.15]], neck: [[0, 0.3, 0.14], h(0, -0.04, -0.05), 0.14, 0.12] },
		legs: { r: { shoulder: [0.04, 0.06, 0.05], f0: 0.035, f1: 0.026, f2: 0.02, pf: [0.024, 0.016, 0.03], thigh: [0.06, 0.08, 0.08], h1: 0.035, h2: 0.024, h3: 0.022, ph: [0.03, 0.018, 0.045] } },
		tailShapes: [egg(S.tailTip, [0.02, 0.02, 0.025], { bone: "tail0", col: pink, k: 0.02 })],
	});
	return {
		...d, paint, hopper: false,
		parts: [
			...both((s, l) => [{ bone: "ear" + l.toUpperCase(), shapes: [leaf(h(s * 0.07, 0.06, -0.04), { w: 0.036, h: 0.075, t: 0.009, cup: 0.6, round: 1.5, rot: [0, s * 0.4, -s * 0.5] }, { col: coat })], paint: (p, n, c) => { mixc(c, pink, smoothstep(0.1, 0.6, n[2]) * 0.8); mixc(c, lin("#8a5a3a"), n[2] < 0 ? 0.3 : 0); }, fur: { len: 0.006, shells: 4 } }]),
			{ bone: "jaw", shapes: [egg(h(0, -0.075, 0.08), r(0.03, 0.016, 0.03), { col: white })], paint: null, fur: { len: 0.008, shells: 5 } },
			{ bone: "head", shapes: [egg(h(0, -0.064, 0.08), r(0.03, 0.018, 0.03), { col: lin("#4a1a1e") })], fur: false, mat: { roughness: 0.5 } },
			{ bone: "head", shapes: [egg(h(0, -0.018, 0.135), r(0.012, 0.009, 0.009), { col: lin("#d88f8a") })], fur: false, cell: 0.002, mat: { roughness: 0.4 } },
			{ bone: "jaw", shapes: [egg(h(0, -0.062, 0.122), r(0.01, 0.012, 0.004), { col: lin("#f3e6c8") })], fur: false, cell: 0.002, mat: { roughness: 0.3 } },
		],
		fur: { len: 0.016, dens: 280, shells: 8, grav: 0.3 },
		eye: { at: h(0.058, 0.025, 0.08), r: 0.025, out: 0.6, iris: ["#1c1412", "#0d0908", "#050303"], pupil: "big", lid: "#b98348", sclera: "#0d0908" },
		whiskers: { at: h(0.02, -0.035, 0.12), len: 0.1, n: 3 },
		earSad: [0.6, 0, 0.3],
		tail: ["tail0"],
		rest: "stand",
		poses: { lie: { y: -0.03, fl0: [0.5, 0, 0], fr0: [0.5, 0, 0], hl0: [-0.4, 0, 0], hr0: [-0.4, 0, 0], neck: [0.2, 0, 0], head: [0.15, 0, 0] } },
		acc: { neck: { at: [0, 0.31, 0.2], r: 0.13, tilt: -0.5 }, head: { top: h(0, 0.1, -0.03), r: 0.09 } },
		view: { y: 0.3, h: 0.95 }, shadow: 0.8, stride: 9,
	};
}

/* ---------- birds share a skeleton too ---------- */
function birdBones(S) {
	return [
		["root", [0, 0, 0]],
		["hips", S.hips, "root"],
		["chest", S.chest, "hips"],
		["neck", S.neck, "chest"],
		["head", S.head, "neck"],
		["jaw", S.jaw, "head"],
		["crest", S.crest || S.head, "head"],
		["wingL", [-S.wing[0], S.wing[1], S.wing[2]], "chest"],
		["wingR", S.wing, "chest"],
		["legL", [-S.leg[0], S.leg[1], S.leg[2]], "hips"],
		["footL", [-S.foot[0], S.foot[1], S.foot[2]], "legL"],
		["legR", S.leg, "hips"],
		["footR", S.foot, "legR"],
		["tail0", S.tail, "hips"],
	];
}

/* ---------- the parrot: a green Amazon with a yellow crown and a red shoulder ---------- */
function parrot(lin) {
	const green = lin("#3f9a3a"), light = lin("#8cc24a"), yellow = lin("#efd23a"), red = lin("#d6382c"), blue = lin("#2c5fc4"), horn = lin("#d8c7a4"), grey = lin("#8d8480");
	const S = { hips: [0, 0.5, -0.02], chest: [0, 0.64, 0.03], neck: [0, 0.78, 0.05], head: [0, 0.9, 0.06], jaw: [0, 0.875, 0.12], wing: [0.13, 0.7, 0.0], leg: [0.06, 0.34, 0.03], foot: [0.06, 0.05, 0.06], tail: [0, 0.36, -0.14] };
	const body = [
		egg([0, 0.5, -0.02], [0.145, 0.22, 0.145], { bone: "hips", col: green, k: 0.1, rot: [0.28, 0, 0] }),
		egg([0, 0.64, 0.04], [0.14, 0.15, 0.13], { bone: "chest", col: green, k: 0.1 }),
		cone([0, 0.68, 0.05], [0, 0.86, 0.06], 0.105, 0.095, { bone: "neck", col: green, k: 0.08 }),
		egg([0, 0.915, 0.06], [0.105, 0.1, 0.11], { bone: "head", col: green, k: 0.06 }),
		...both((s) => [egg([s * 0.05, 0.89, 0.11], [0.05, 0.05, 0.05], { bone: "head", col: green, k: 0.04 })]),
		...both((s) => [egg([s * 0.086, 0.925, 0.108], [0.024, 0.024, 0.022], { cut: true, k: 0.01 })]),
		...both((s, l) => [cone([s * 0.06, 0.38, 0.03], [s * 0.06, 0.09, 0.06], 0.045, 0.02, { bone: "leg" + l.toUpperCase(), col: green, k: 0.04 })]),
		egg([0, 0.32, -0.1], [0.07, 0.06, 0.08], { bone: "tail0", col: green, k: 0.06 }),
	];
	const paint = (p, n, c) => {
		const [x, y, z] = p;
		if (y > 0.92 && n[2] > -0.3) mixc(c, yellow, smoothstep(0.92, 0.97, y) * 0.9);
		mixc(c, light, smoothstep(0.1, 0.6, n[2]) * smoothstep(0.75, 0.55, y) * 0.5);
		if (y < 0.13) mixc(c, grey, 1);
		// bare pale skin around the eyes
		const er = Math.hypot(Math.abs(x) - 0.086, y - 0.925, z - 0.108);
		mixc(c, lin("#e9e2d6"), smoothstep(0.042, 0.03, er));
		mul(c, 0.92 + fbm(x * 16, y * 16, z * 16) * 0.16);
	};
	const wing = (s, l) => ({
		bone: "wing" + l.toUpperCase(), fur: { len: 0.006, shells: 4 },
		shapes: [
			egg([s * 0.14, 0.6, -0.02], [0.05, 0.16, 0.11], { col: green, rot: [0.3, 0, 0] }),
			leaf([s * 0.14, 0.62, -0.06], { w: 0.075, h: 0.34, t: 0.014, cup: 0.2, round: 0.6, rot: [2.75, s * 1.45, 0] }, { col: blue }),
		],
		paint: (p, n, c) => { if (p[1] > 0.55 && p[2] > -0.08) mixc(c, green, 1); if (p[1] > 0.64 && p[2] > -0.02) mixc(c, red, smoothstep(0.64, 0.7, p[1]) * 0.9); mul(c, 0.9 + fbm(p[0] * 30, p[1] * 30, p[2] * 30) * 0.2); },
	});
	return {
		type: "bird", bones: birdBones(S), body, paint, cell: 0.014,
		parts: [
			...both(wing),
			{ bone: "tail0", fur: false, shapes: [leaf([0, 0.36, -0.12], { w: 0.07, h: 0.3, t: 0.012, cup: 0.3, round: 0.5, rot: [2.55, 0, 0] }, { col: green })], paint: (p, n, c) => { mixc(c, yellow, smoothstep(0.2, 0.12, p[1]) * 0.7); mul(c, 0.9 + fbm(p[0] * 40, p[1] * 40, p[2] * 40) * 0.2); }, mat: { roughness: 0.8 } },
			{ bone: "head", fur: false, cell: 0.003, mat: { roughness: 0.35, clearcoat: 0.4 }, shapes: [
				egg([0, 0.905, 0.145], [0.036, 0.04, 0.035], { col: horn, k: 0.02 }),
				cone([0, 0.912, 0.16], [0, 0.885, 0.2], 0.031, 0.019, { col: horn, k: 0.02 }),
				cone([0, 0.885, 0.2], [0, 0.845, 0.188], 0.019, 0.004, { col: horn, k: 0.015 }),
			], paint: (p, n, c) => mixc(c, lin("#5a4c40"), smoothstep(0.88, 0.85, p[1]) * 0.8) },
			{ bone: "jaw", fur: false, cell: 0.003, mat: { roughness: 0.35 }, shapes: [egg([0, 0.862, 0.14], [0.03, 0.02, 0.032], { col: lin("#5a5048") })] },
			...both((s, l) => [{ bone: "foot" + l.toUpperCase(), fur: false, cell: 0.004, mat: { roughness: 0.7 }, shapes: [cone([s * 0.06, 0.05, 0.06], [s * 0.07, 0.015, 0.13], 0.014, 0.009, { col: grey, k: 0.01 }), cone([s * 0.06, 0.05, 0.06], [s * 0.04, 0.015, 0.12], 0.014, 0.009, { col: grey, k: 0.01 }), cone([s * 0.06, 0.05, 0.06], [s * 0.065, 0.015, -0.01], 0.014, 0.009, { col: grey, k: 0.01 }), egg([s * 0.06, 0.06, 0.06], [0.025, 0.03, 0.025], { col: grey, k: 0.015 })] }]),
		],
		fur: { len: 0.008, dens: 200, shells: 5, grav: 0.2, rough: 0.75 },
		eye: { at: [0.086, 0.925, 0.108], r: 0.021, out: 0.95, iris: ["#f5b040", "#e0801a", "#80400a"], pupil: "round", lid: "#3a8a36", sclera: "#f1e8d8" },
		ears: [], tail: ["tail0"],
		rest: "stand",
		poses: { lie: { y: -0.12, neck: [0.6, 0, 0], head: [0.2, 0.9, 0], wingL: [0, 0, -0.05], wingR: [0, 0, 0.05] } },
		acc: { neck: { at: [0, 0.78, 0.05], r: 0.1, tilt: -0.3 }, head: { top: [0, 1.0, 0.05], r: 0.08 } },
		view: { y: 0.5, h: 1.3 }, shadow: 0.7, restYaw: 0.45, stride: 8,
	};
}

/* ---------- the penguin: a gentoo, with its white cap and orange beak ---------- */
function penguin(lin) {
	const black = lin("#1e2128"), white = lin("#f2f0ec"), orange = lin("#ef6a2a"), feet = lin("#f08a3a");
	const S = { hips: [0, 0.42, 0], chest: [0, 0.62, 0.02], neck: [0, 0.8, 0.03], head: [0, 0.93, 0.05], jaw: [0, 0.905, 0.13], wing: [0.17, 0.7, 0.0], leg: [0.075, 0.14, 0.03], foot: [0.075, 0.02, 0.07], tail: [0, 0.14, -0.15] };
	const body = [
		egg([0, 0.42, 0], [0.2, 0.3, 0.185], { bone: "hips", col: black, k: 0.1 }),
		egg([0, 0.64, 0.02], [0.165, 0.2, 0.155], { bone: "chest", col: black, k: 0.1 }),
		cone([0, 0.74, 0.03], [0, 0.9, 0.05], 0.125, 0.115, { bone: "neck", col: black, k: 0.08 }),
		egg([0, 0.95, 0.05], [0.115, 0.115, 0.12], { bone: "head", col: black, k: 0.06 }),
		...both((s) => [egg([s * 0.086, 0.966, 0.128], [0.024, 0.024, 0.022], { cut: true, k: 0.01 })]),
		...both((s, l) => [cone([s * 0.075, 0.2, 0.02], [s * 0.075, 0.06, 0.05], 0.05, 0.03, { bone: "leg" + l.toUpperCase(), col: black, k: 0.05 })]),
		egg([0, 0.15, -0.14], [0.06, 0.04, 0.08], { bone: "tail0", col: black, k: 0.05, rot: [-0.5, 0, 0] }),
	];
	const paint = (p, n, c) => {
		const [x, y, z] = p;
		// white front: from the chin down, wrapping around the belly
		const front = smoothstep(-0.05, 0.25, n[2] + (0.5 - y) * 0.25) * smoothstep(0.86, 0.82, y);
		mixc(c, white, front);
		// the white cap that runs over the head from eye to eye
		const cap = Math.exp(-((y - 1.0) ** 2) / 0.0012 - ((z - 0.07) ** 2) / 0.004) * smoothstep(0.02, 0.05, Math.abs(x)) * smoothstep(-0.2, 0.3, n[1]);
		mixc(c, white, Math.min(1, cap * 1.4));
		mul(c, 0.95 + fbm(x * 20, y * 20, z * 20) * 0.1);
	};
	const flipper = (s, l) => ({ bone: "wing" + l.toUpperCase(), fur: { len: 0.004, shells: 3 }, shapes: [leaf([s * 0.165, 0.74, 0.0], { w: 0.055, h: 0.33, t: 0.014, cup: -0.3, round: 0.8, rot: [0, s * 1.5708, -s * 2.88] }, { col: black })], paint: (p, n, c) => mixc(c, white, smoothstep(0.1, 0.5, -n[0] * s) * 0.9) });
	return {
		type: "bird", bones: birdBones(S), body, paint, cell: 0.015,
		parts: [
			...both(flipper),
			{ bone: "head", fur: false, cell: 0.003, mat: { roughness: 0.35, clearcoat: 0.4 }, shapes: [cone([0, 0.935, 0.14], [0, 0.915, 0.24], 0.028, 0.007, { col: orange, k: 0.01 })], paint: (p, n, c) => mixc(c, black, smoothstep(0.3, 0.8, n[1]) * smoothstep(0.17, 0.2, p[2]) * 0.8) },
			{ bone: "jaw", fur: false, cell: 0.003, mat: { roughness: 0.35 }, shapes: [cone([0, 0.912, 0.14], [0, 0.905, 0.22], 0.02, 0.005, { col: orange, k: 0.01 })] },
			...both((s, l) => [{ bone: "foot" + l.toUpperCase(), fur: false, cell: 0.005, mat: { roughness: 0.6 }, shapes: [egg([s * 0.075, 0.022, 0.1], [0.045, 0.018, 0.075], { col: feet, k: 0.02 }), ...[-1, 0, 1].map((k) => cone([s * 0.075, 0.02, 0.08], [s * 0.075 + k * 0.035, 0.012, 0.17], 0.014, 0.008, { col: feet, k: 0.02 }))] }]),
		],
		fur: { len: 0.005, dens: 320, shells: 3, grav: 0.1, rough: 0.55 },
		eye: { at: [0.086, 0.966, 0.128], r: 0.021, out: 0.75, iris: ["#4a2c1a", "#2a160c", "#100805"], pupil: "round", lid: "#1e2128", sclera: "#1a120c" },
		ears: [], tail: ["tail0"],
		rest: "stand",
		poses: { lie: { y: -0.08, neck: [0.4, 0, 0], head: [0.3, 0, 0], wingL: [0, 0, -0.1], wingR: [0, 0, 0.1] } },
		acc: { neck: { at: [0, 0.82, 0.04], r: 0.13, tilt: -0.25 }, head: { top: [0, 1.04, 0.04], r: 0.09 } },
		view: { y: 0.58, h: 1.45 }, shadow: 0.8, restYaw: 0.4, stride: 9,
	};
}

export const KINDS = { cat, dog, parrot, rabbit, fox, panda, penguin, hamster };
