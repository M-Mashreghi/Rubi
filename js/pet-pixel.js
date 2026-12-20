/* Pixel animals for the pets (js/pets.js). Every frame is drawn here, pixel by pixel, from a few soft shapes
 * (no picture files): the shapes are laid down as body parts, coloured by the animal's coat, then given an
 * outline and a little light and shade. A frame is a 32 × 24 canvas, shown enlarged with crisp pixels. */
(function () {
	"use strict";
	const W = 32, HT = 24;
	// body parts
	const BODY = 1, HEAD = 2, EAR = 3, LEG = 4, TAIL = 5, MUZ = 6, BELLY = 7, INEAR = 8, TIP = 9, PAW = 10;

	/* ---------- drawing shapes into a grid of parts ---------- */
	function Grid() {
		const g = new Uint8Array(W * HT);
		const set = (x, y, p) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && x < W && y >= 0 && y < HT) g[y * W + x] = p; };
		return {
			g, set,
			get: (x, y) => (x >= 0 && x < W && y >= 0 && y < HT ? g[y * W + x] : 0),
			ell(cx, cy, rx, ry, p, only) {
				for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
					for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
						const dx = (x + 0.5 - cx - 0.5) / (rx + 0.35), dy = (y + 0.5 - cy - 0.5) / (ry + 0.35);
						if (dx * dx + dy * dy <= 1 && (!only || only.includes(this.get(x, y)))) set(x, y, p);
					}
			},
			rect(x0, y0, x1, y1, p) { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) set(x, y, p); },
			/** A filled polygon: pts = [[x, y], …]. */
			poly(pts, p) {
				const ys = pts.map((q) => q[1]);
				for (let y = Math.floor(Math.min(...ys)); y <= Math.ceil(Math.max(...ys)); y++)
					for (let x = 0; x < W; x++) {
						let inside = false;
						for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
							const [xi, yi] = pts[i], [xj, yj] = pts[j];
							if (yi > y + 0.5 !== yj > y + 0.5 && x + 0.5 < ((xj - xi) * (y + 0.5 - yi)) / (yj - yi) + xi) inside = !inside;
						}
						if (inside) set(x, y, p);
					}
			},
			/** A thick line through points, r = half its width (can change from start to end). */
			path(pts, r0, r1, p) {
				const n = pts.length - 1;
				for (let i = 0; i < n; i++) {
					const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
					const steps = Math.max(2, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
					for (let s = 0; s <= steps; s++) {
						const k = s / steps, r = r0 + (r1 - r0) * ((i + k) / n);
						this.ell(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k, r, r, p);
					}
				}
			},
			leg(x, top, bottom, p = LEG, w = 2) {
				this.rect(x, top, x + w - 1, bottom, p);
				this.rect(x, bottom, x + w - 1, bottom, PAW);
			}
		};
	}

	/* ---------- faces: drawn on top, as colour names ---------- */
	// eyes: "open" | "blink" | "happy" | "shut"
	function face(f, { cx, cy, eyes = "open", gap = 4, nose = true, mouth = true, low = 0 }) {
		const ex = [Math.round(cx - gap / 2), Math.round(cx + gap / 2)], ey = Math.round(cy) + low;
		for (const x of ex) {
			if (eyes === "open") { f(x, ey, "eye"); f(x, ey + 1, "eye"); f(x, ey, "shine"); }
			else if (eyes === "blink" || eyes === "shut") f(x, ey + 1, "line");
			else if (eyes === "happy") { f(x - 1, ey + 1, "line"); f(x, ey, "line"); f(x + 1, ey + 1, "line"); }
		}
		const nx = Math.round(cx), ny = ey + 2;
		if (nose) f(nx, ny, "nose");
		if (mouth && eyes !== "shut") { f(nx - 1, ny + 1, "line"); f(nx + 1, ny + 1, "line"); }
	}

	/* ---------- the animals: each pose lays down parts and says where the face is ---------- */
	// p = { phase, breath } ; returns { face: {...}, extra?: fn(f) }
	const legsWalk = (G, xs, top, ph, pairs) => {
		// four legs: back pair xs[0], xs[1], front pair xs[2], xs[3]; ph 0..3 swings them
		const sw = [[1, -1], [0, 0], [-1, 1], [0, 0]][ph];
		const lift = [[0, 1], [0, 0], [1, 0], [0, 0]][ph];
		xs.forEach((x, i) => {
			const a = i % 2, dx = pairs ? sw[a] * (i < 2 ? 1 : -1) : sw[a];
			G.leg(x + dx, top, 22 - lift[a] * (i < 2 ? 1 : 0) - lift[1 - a] * (i < 2 ? 0 : 1), i % 2 ? LEG : LEG);
		});
	};

	const CAT = {
		sit(G, p) {
			const b = p.breath ? 0.3 : 0;
			G.path([[9, 21], [4, 21], [2, 18.5], [2, 15.5]], 1.05, 0.95, TAIL);
			G.leg(14, 16, 22); G.leg(17, 16, 22);
			G.ell(12.5, 17, 6, 5.5 + b, BODY);
			G.ell(10, 21, 3.5, 1.5, BODY);
			G.ell(16, 14.5, 3.4, 5 + b, BELLY);
			G.ell(18, 9, 6, 4.6, HEAD);
			G.poly([[12.5, 7], [13, 0.5], [17, 4.5]], EAR); G.poly([[19, 4.5], [23, 0.5], [23.5, 7]], EAR);
			G.poly([[13.8, 5], [14, 2.5], [15.8, 4.6]], INEAR); G.poly([[20.2, 4.6], [22, 2.5], [22.2, 5]], INEAR);
			G.ell(18, 11.4, 2.6, 1.4, MUZ, [HEAD]);
			return { face: { cx: 18, cy: 8, eyes: p.eyes } };
		},
		walk(G, p) {
			const bob = p.phase % 2 ? 1 : 0;
			G.path([[7, 13 + bob], [4, 10], [3, 6], [4.5, 3.5]], 1.3, 1.1, TAIL);
			legsWalk(G, [8, 11, 18, 21], 15 + bob, p.phase);
			G.ell(14.5, 14 + bob, 8.5, 4.2, BODY);
			G.ell(15, 16 + bob, 6, 2, BELLY, [BODY]);
			const hy = 9 + bob;
			G.ell(23, hy, 5.6, 4.4, HEAD);
			G.poly([[17.8, hy - 1], [18.5, hy - 7.5], [22, hy - 3.5]], EAR); G.poly([[24, hy - 3.5], [27.5, hy - 7.5], [28.4, hy - 1]], EAR);
			G.poly([[19, hy - 3], [19.3, hy - 5.5], [21, hy - 3.6]], INEAR); G.poly([[25, hy - 3.6], [26.8, hy - 5.5], [27.2, hy - 3]], INEAR);
			G.ell(23.5, hy + 2.4, 2.5, 1.3, MUZ, [HEAD]);
			return { face: { cx: 23.5, cy: hy - 1, eyes: p.eyes } };
		},
		sleep(G, p) {
			const b = p.breath ? 0.5 : 0;
			G.ell(14, 18.5 - b / 2, 9.5, 4.5 + b, BODY);
			G.ell(10, 19, 5, 3, BELLY, [BODY]);
			G.ell(21.5, 18.5, 5.2, 4, HEAD);
			G.poly([[17, 17], [17.5, 12], [20.5, 15]], EAR); G.poly([[22.5, 15], [25.5, 12], [26, 17]], EAR);
			G.ell(22, 20.4, 2.3, 1.2, MUZ, [HEAD]);
			G.path([[5, 21], [10, 22.2], [18, 22.4], [24, 22]], 1.2, 1, TAIL);
			return { face: { cx: 22, cy: 17, eyes: "shut", mouth: false } };
		},
		eat(G, p) {
			G.path([[7, 13], [4, 10], [3, 6], [4.5, 3.5]], 1.3, 1.1, TAIL);
			legsWalk(G, [8, 11, 18, 21], 15, 1);
			G.ell(14, 14, 8.5, 4.2, BODY);
			const hy = 17.5 + (p.phase % 2) * 0.6;
			G.ell(24, hy, 5.2, 4.2, HEAD);
			G.poly([[19, hy - 1], [19.5, hy - 7], [22.5, hy - 3.3]], EAR); G.poly([[25, hy - 3.5], [28, hy - 7], [29, hy - 1]], EAR);
			G.ell(24.5, hy + 2.3, 2.4, 1.2, MUZ, [HEAD]);
			return { face: { cx: 24.5, cy: hy - 1, eyes: "happy" } };
		},
		hang(G, p) {
			const s = p.phase % 2 ? 0.6 : -0.6;
			G.path([[16, 16], [15 + s, 19], [17 + s, 22.5]], 1.2, 1, TAIL);
			G.leg(12, 15, 22); G.leg(19, 15, 22);
			G.ell(15.5, 13, 4.5, 6, BODY);
			G.ell(16, 13, 2.8, 4.5, BELLY, [BODY]);
			G.leg(13, 9, 15); G.leg(17, 9, 15);
			G.ell(15.5, 7, 5.6, 4.2, HEAD);
			G.poly([[10.2, 6], [10.8, 0.5], [14, 3.4]], EAR); G.poly([[17, 3.4], [20.2, 0.5], [21, 6]], EAR);
			G.poly([[11.4, 4.6], [11.6, 2.4], [13, 3.8]], INEAR); G.poly([[18, 3.8], [19.4, 2.4], [19.6, 4.6]], INEAR);
			G.ell(15.5, 9.4, 2.5, 1.3, MUZ, [HEAD]);
			return { face: { cx: 15.5, cy: 6, eyes: p.eyes } };
		},
		jump(G, p) {
			G.path([[6, 11], [2.5, 9], [1, 6]], 1.3, 1.1, TAIL);
			G.path([[9, 13], [5, 16], [3, 18]], 1, 1, LEG); G.path([[11, 13], [7, 17], [5, 19]], 1, 1, LEG);
			G.path([[20, 13], [24, 15], [27, 15]], 1, 1, LEG); G.path([[18, 13], [22, 16], [25, 17]], 1, 1, LEG);
			G.ell(14.5, 11, 8.5, 3.6, BODY);
			G.ell(15, 13, 6, 1.6, BELLY, [BODY]);
			G.ell(23.5, 7, 5.4, 4.3, HEAD);
			G.poly([[18.5, 6], [19, -0.5], [22.5, 3.5]], EAR); G.poly([[24.5, 3.5], [28, -0.5], [28.8, 6]], EAR);
			G.ell(24, 9.4, 2.4, 1.2, MUZ, [HEAD]);
			return { face: { cx: 24, cy: 6, eyes: "happy" } };
		},
		stretch(G, p) {
			G.path([[6, 12], [3, 8], [2.5, 4], [4, 2]], 1.3, 1.1, TAIL);
			G.leg(7, 13, 22); G.leg(10, 13, 22);
			G.path([[19, 19], [24, 21], [28, 21.5]], 1, 1, LEG); G.path([[18, 18], [23, 20.5], [26, 21.5]], 1, 1, LEG);
			G.poly([[5, 11], [14, 9], [22, 15], [20, 20], [9, 16]], BODY);
			G.ell(11, 12, 6, 3.5, BODY);
			G.ell(22, 16.5, 5.2, 4.2, HEAD);
			G.poly([[17, 15.5], [17.5, 9.5], [20.5, 13]], EAR); G.poly([[23, 12.8], [26.5, 9.5], [27, 15.5]], EAR);
			G.ell(22.5, 19, 2.4, 1.2, MUZ, [HEAD]);
			return { face: { cx: 22.5, cy: 15.5, eyes: "happy" } };
		}
	};

	/* The dog, the rabbit and the fox reuse the cat's postures with their own ears, snout and tail. */
	function variant(base, mods) {
		const out = {};
		for (const pose of Object.keys(base)) out[pose] = (G, p) => {
			const r = base[pose](G, { ...p, kind: mods.name });
			mods.after?.(G, pose, r, p);
			return r;
		};
		return out;
	}
	// remove a part from the grid (to replace the cat's ears or tail)
	const wipe = (G, ...parts) => { for (let i = 0; i < G.g.length; i++) if (parts.includes(G.g[i])) G.g[i] = 0; };
	const headOf = (r) => ({ cx: r.face.cx, cy: r.face.cy });
	const tailRoot = { sit: [11, 20], walk: [7, 13], sleep: null, eat: [7, 13], hang: [16, 16], jump: [6, 11], stretch: [6, 12] };

	const DOG = variant(CAT, {
		name: "dog",
		after(G, pose, r, p) {
			wipe(G, TAIL);
			const { cx, cy } = headOf(r);
			const hy = cy + (pose === "sleep" ? 1 : 0);
			if (p.coat.ears === "floppy") {
				// floppy ears hanging at the sides of the head
				wipe(G, EAR, INEAR);
				G.path([[cx - 4, hy - 2.5], [cx - 5.6, hy + 0.5], [cx - 5, hy + 3]], 1.4, 1.6, EAR);
				G.path([[cx + 4, hy - 2.5], [cx + 5.6, hy + 0.5], [cx + 5, hy + 3]], 1.4, 1.6, EAR);
			}
			// a rounder snout
			G.ell(cx + 0.5, hy + 3, 3, 1.8, MUZ);
			r.face.gap = 4.4;
			const tr = tailRoot[pose];
			if (tr) {
				const wag = p.phase % 2 ? 1.5 : -1;
				const curl = p.coat.ears !== "floppy";
				const up = curl && pose !== "hang" ? [[tr[0] - 2, tr[1] - 3], [tr[0] - 1 + wag / 2, tr[1] - 6], [tr[0] + 1, tr[1] - 4.5]] : pose === "sit" ? [[tr[0] - 2, tr[1] - 1], [tr[0] - 4 + wag, tr[1] - 4]] : pose === "hang" ? [[tr[0] - 1, tr[1] + 3], [tr[0] + wag / 2, tr[1] + 6]] : [[tr[0] - 2, tr[1] - 2], [tr[0] - 3 + wag, tr[1] - 6]];
				G.path([tr, ...up], 1.3, 0.9, TAIL);
			} else G.path([[6, 20], [4, 22]], 1.2, 1, TAIL);
		}
	});
	const BUNNY = variant(CAT, {
		name: "rabbit",
		after(G, pose, r, p) {
			wipe(G, EAR, INEAR, TAIL);
			const { cx, cy } = headOf(r);
			if (pose === "sleep") {
				// ears laid back along the body
				G.path([[cx - 2, cy - 1], [cx - 6, cy - 2.5], [cx - 9, cy - 2]], 1.4, 1.2, EAR);
				G.path([[cx - 2, cy - 2], [cx - 5, cy - 4.5], [cx - 8, cy - 4.5]], 1.3, 1.1, EAR);
				G.ell(5, 18, 2, 2, TIP);
			} else {
				const flop = p.phase % 2 ? 0.6 : 0;
				G.path([[cx - 1.6, cy - 3], [cx - 2.4, cy - 7], [cx - 2.2 - flop, cy - 9.5]], 1.4, 1.2, EAR);
				G.path([[cx + 1.6, cy - 3], [cx + 2.2, cy - 7], [cx + 2.6 + flop, cy - 9.5]], 1.4, 1.2, EAR);
				G.path([[cx - 2.2, cy - 4], [cx - 2.4, cy - 7.5]], 0.5, 0.5, INEAR);
				G.path([[cx + 2.1, cy - 4], [cx + 2.4, cy - 7.5]], 0.5, 0.5, INEAR);
				const tr = tailRoot[pose];
				if (tr) G.ell(tr[0] + (pose === "sit" ? -1 : 0), tr[1] + (pose === "sit" ? -1 : 1), 2.2, 2, TIP);
			}
			r.face.gap = 3.6;
		}
	});
	const FOX = variant(CAT, {
		name: "fox",
		after(G, pose, r, p) {
			wipe(G, TAIL);
			const { cx, cy } = headOf(r);
			// a pointed snout and big ears with dark backs
			G.poly([[cx - 2.5, cy + 2], [cx + 2.5, cy + 2], [cx + 0.5, cy + 5.2]], MUZ);
			for (let i = 0; i < G.g.length; i++) if (G.g[i] === EAR && Math.floor(i / W) < cy - 4) G.g[i] = TIP;
			const tr = tailRoot[pose];
			const pts = pose === "sit" ? [[11, 21], [5, 21.5], [2.5, 18.5], [2.5, 15]]
				: pose === "sleep" ? [[5, 20], [10, 22.2], [19, 22.3], [25, 21.5]]
				: pose === "hang" ? [[16, 16], [14, 19.5], [15.5, 23]]
				: [tr, [tr[0] - 3, tr[1] + 1], [tr[0] - 6, tr[1] + 0], [tr[0] - 7.5, tr[1] - 2]];
			G.path(pts, 1.8, 2.4, TAIL);
			const end = pts[pts.length - 1];
			G.ell(end[0], end[1], 1.8, 1.8, TIP + 100);
		}
	});
	const KINDS = { cat: CAT, dog: DOG, rabbit: BUNNY, fox: FOX };

	/* ---------- coats ---------- */
	// part colours; anything left out falls back to base. line: the outline. eye: eye colour.
	const COATS = {
		"cat-white": { kind: "cat", base: "#f6f3ee", belly: "#ffffff", inear: "#f4a7b5", nose: "#f08a9c", line: "#6e6662", eye: "#4a9fd8", spots: null },
		"cat-grey": { kind: "cat", base: "#9ba3ae", belly: "#d9dde2", inear: "#e7a2ae", nose: "#d97e90", line: "#3d434b", eye: "#3f8f4a", stripes: "#6f7884" },
		"cat-ginger": { kind: "cat", base: "#ec9a4c", belly: "#fbe1bf", inear: "#f3a7a2", nose: "#e07a7a", line: "#6b3a17", eye: "#5a8b2c", stripes: "#c96a26" },
		"cat-black": { kind: "cat", base: "#34343e", belly: "#45454f", inear: "#8a5a66", nose: "#5a4048", line: "#121216", eye: "#e8d64a", pupil: "#1a1a10" },
		"cat-tuxedo": { kind: "cat", base: "#2e3038", belly: "#ffffff", muz: "#ffffff", paw: "#ffffff", inear: "#c98a98", nose: "#e58a9a", line: "#111216", eye: "#8fd14f", pupil: "#14200a" },
		"cat-calico": { kind: "cat", base: "#fbf8f2", belly: "#ffffff", inear: "#f4a7b5", nose: "#f08a9c", line: "#6b5a4e", eye: "#c58b2a", patches: ["#e8913f", "#3b3433"] },
		"cat-siamese": { kind: "cat", base: "#f2e6d0", belly: "#fbf5ea", points: "#5e4233", inear: "#8a6253", nose: "#3d2a22", line: "#5a4a3c", eye: "#4fa3e0" },
		"dog-shiba": { kind: "dog", ears: "pointy", base: "#d98c45", belly: "#fbecd5", muz: "#fbecd5", inear: "#fbecd5", nose: "#2a2020", line: "#5c3415", eye: "#2a2020" },
		"dog-beagle": { kind: "dog", ears: "floppy", base: "#ffffff", belly: "#ffffff", muz: "#ffffff", ear: "#a8662f", nose: "#2a2020", line: "#5a4a3c", eye: "#2a2020", saddle: "#3a302b", headc: "#c27a3a" },
		"rabbit-white": { kind: "rabbit", base: "#f8f6f3", belly: "#ffffff", inear: "#f4a7b5", tip: "#ffffff", nose: "#f08a9c", line: "#7a716b", eye: "#c0394a" },
		"rabbit-brown": { kind: "rabbit", base: "#a8784c", belly: "#e8d2b6", inear: "#e8a7a2", tip: "#ffffff", nose: "#e08a8a", line: "#4a2f18", eye: "#2a1a10" },
		"fox": { kind: "fox", base: "#e8742c", belly: "#fff7ee", muz: "#fff7ee", tip: "#2b2220", tailtip: "#fff7ee", paw: "#2b2220", inear: "#2b2220", nose: "#1e1614", line: "#5a2a0c", eye: "#2a1a10" }
	};
	const ORDER = Object.keys(COATS);

	const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
	const mix = (a, b, k) => { const A = hex(a), B = hex(b); return "#" + A.map((v, i) => Math.round(v + (B[i] - v) * k).toString(16).padStart(2, "0")).join(""); };

	function colourOf(c, part, x, y, G, faceC) {
		const P = part % 100, tipTail = part >= 100;
		let col = c.base;
		if (P === BELLY) col = c.belly || c.base;
		else if (P === MUZ) col = c.muz || mix(c.base, c.belly || "#ffffff", 0.55);
		else if (P === INEAR) col = c.inear || c.base;
		else if (P === EAR) col = c.ear || c.base;
		else if (P === PAW) col = c.paw || mix(c.base, c.belly || c.base, 0.4);
		else if (P === TIP) col = c.tip || c.base;
		else if (P === LEG && c.paw && c.kind === "fox") col = mix(c.base, c.paw, y > 19 ? 1 : 0.15);
		if (tipTail) col = c.tailtip || c.base;
		if (c.points) {
			// siamese: dark ears, face mask, paws and tail
			const dx = faceC ? Math.abs(x - faceC.cx) : 99, dy = faceC ? y - faceC.cy : 99;
			if (P === EAR || P === INEAR || P === TAIL || P === PAW || (P === LEG && y > 19)) col = c.points;
			else if ((P === HEAD || P === MUZ) && dx < 3 && dy > -1 && dy < 5) col = mix(c.base, c.points, dy > 1 ? 0.85 : 0.55);
		}
		if (c.stripes && (P === BODY || P === HEAD || P === TAIL || P === LEG)) {
			if (P === HEAD && faceC) { if (y === Math.round(faceC.cy) - 3 && Math.abs(x - faceC.cx) <= 2 && (x + 1) % 2) col = c.stripes; }
			else if (P === TAIL ? (x + y) % 3 === 0 : (x % 3 === 0 && !belowIs(G, x, y, 4))) col = c.stripes;
		}
		if (c.patches && (P === BODY || P === HEAD || P === TAIL)) {
			const n = Math.sin(x * 0.9 + 1.3) + Math.cos(y * 1.1 + x * 0.35) + (P === HEAD ? 0.9 * Math.sin(x * 1.7) : 0);
			if (n > 0.9) col = c.patches[0]; else if (n < -1.15) col = c.patches[1];
		}
		if (c.saddle && P === BODY && !belowIs(G, x, y, 3)) col = c.saddle;
		if (c.headc && P === HEAD && faceC && (Math.abs(x - faceC.cx) > 1.5 || y < faceC.cy - 2)) col = c.headc;
		return col;
	}
	// true when the pixel is within n rows of the bottom edge of the shape
	function belowIs(G, x, y, n) { for (let k = 1; k <= n; k++) if (!G.get(x, y + k)) return true; return false; }

	/* ---------- one frame ---------- */
	const cache = new Map();
	/** A 32×24 canvas for coat id, pose (sit|walk|sleep|eat|hang|jump|stretch), eyes and animation phase. */
	function frame(id, pose = "sit", eyes = "open", phase = 0) {
		const key = id + pose + eyes + phase;
		if (cache.has(key)) return cache.get(key);
		const c = COATS[id] || COATS["cat-white"];
		const kind = KINDS[c.kind];
		const G = Grid();
		const r = (kind[pose] || kind.sit)(G, { eyes, phase, breath: phase % 2, coat: c });
		const cv = document.createElement("canvas");
		cv.width = W; cv.height = HT;
		const x = cv.getContext("2d");
		const put = (px, py, col) => { x.fillStyle = col; x.fillRect(px, py, 1, 1); };
		// outline: every empty pixel next to the shape
		for (let py = 0; py < HT; py++) for (let px = 0; px < W; px++) {
			if (G.get(px, py)) continue;
			if (G.get(px - 1, py) || G.get(px + 1, py) || G.get(px, py - 1) || G.get(px, py + 1)) put(px, py, c.line);
		}
		for (let py = 0; py < HT; py++) for (let px = 0; px < W; px++) {
			const part = G.get(px, py);
			if (!part) continue;
			let col = colourOf(c, part, px, py, G, r.face);
			// soft light from above, shade underneath
			if (!G.get(px, py - 1)) col = mix(col, "#ffffff", 0.22);
			else if (!G.get(px, py + 1) || !G.get(px, py + 2)) col = mix(col, c.line, 0.22);
			put(px, py, col);
		}
		// a darker line where the head meets the body, so the head reads in front
		for (let py = 1; py < HT; py++) for (let px = 0; px < W; px++) {
			const here = G.get(px, py) % 100, up = G.get(px, py - 1) % 100;
			if (here && here !== HEAD && here !== MUZ && here !== EAR && (up === HEAD || up === MUZ)) put(px, py, mix(c.base, c.line, 0.45));
		}
		// the face
		const fc = { eye: c.eye, shine: "#ffffff", nose: c.nose || c.line, line: c.line };
		face((px, py, what) => {
			if (what === "shine") { if (c.pupil) put(px, py, c.eye); return; }
			if (what === "eye" && c.pupil && py > Math.round(r.face.cy)) return put(px, py, c.pupil);
			put(px, py, fc[what]);
		}, r.face);
		cache.set(key, cv);
		return cv;
	}

	/** A still picture (for lists): a canvas scaled up with crisp pixels. */
	function still(id, { scale = 2, pose = "sit", eyes = "open" } = {}) {
		const cv = document.createElement("canvas");
		cv.width = W; cv.height = HT;
		cv.className = "px-pet";
		cv.style.width = W * scale + "px"; cv.style.height = HT * scale + "px";
		cv.getContext("2d").drawImage(frame(id, pose, eyes), 0, 0);
		return cv;
	}

	window.PetPixel = { W, H: HT, COATS, ORDER, frame, still, kindOf: (id) => (COATS[id] || COATS["cat-white"]).kind };
})();
