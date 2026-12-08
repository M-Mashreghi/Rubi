/* Sculpts a pet's body from a list of soft shapes (distance fields), the way a clay model is made:
 * each shape melts into its neighbours, so the result is one smooth surface instead of a pile of balls.
 * The surface is cut out with "surface nets", every point gets its colour (coat, markings, mottling)
 * and how much each bone of the skeleton moves it. Plain numbers in, plain arrays out; no three.js here. */

/** "#rrggbb" to linear-light [r, g, b], the colour space the renderer works in. */
export function lin(hex) {
	const n = parseInt(hex.slice(1), 16), f = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
	return [f(n >> 16), f((n >> 8) & 255), f(n & 255)];
}

/** Every mesh of one kind (body with bones, and the parts), as plain arrays. Used by the worker and as a fallback. */
export function sculptKind(def) {
	const names = def.bones.map((b) => b[0]);
	const bi = (n) => { const i = names.indexOf(n); if (i < 0) throw new Error("no bone " + n); return i; };
	for (const s of def.body) if (s.bone != null && typeof s.bone !== "number") s.bone = Array.isArray(s.bone) ? s.bone.map(([n, w]) => [bi(n), w]) : bi(s.bone);
	const body = sculpt(def.body, { bounds: boundsOf(def.body), cell: def.cell || 0.018, bones: true, soft: def.soft || 0.06, paint: def.paint });
	const parts = (def.parts || []).map((p) => sculpt(p.shapes, { bounds: boundsOf(p.shapes, 0.02), cell: p.cell || 0.008, paint: p.paint || null }));
	return { body, parts };
}
export function boundsOf(shapes, pad = 0.05) {
	const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
	for (const s of shapes) if (!s.cut) for (let i = 0; i < 3; i++) { b[i] = Math.min(b[i], s.box[i] - pad - (s.k || 0)); b[i + 3] = Math.max(b[i + 3], s.box[i + 3] + pad + (s.k || 0)); }
	return b;
}

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const mix = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/* ---------- shapes ---------- */
// A rotation (x, then y, then z) as a 3×3 matrix, used to turn a point into a shape's own frame.
function rot(rx = 0, ry = 0, rz = 0) {
	const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry), cz = Math.cos(rz), sz = Math.sin(rz);
	// R = Rz · Ry · Rx; we store its transpose (the inverse) to go from world to local
	const m = [
		cy * cz, sx * sy * cz - cx * sz, cx * sy * cz + sx * sz,
		cy * sz, sx * sy * sz + cx * cz, cx * sy * sz - sx * cz,
		-sy, sx * cy, cx * cy,
	];
	return [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
}

/** A rounded cone from a to b, its radius going from ra to rb. */
export function cone(a, b, ra, rb, o = {}) {
	const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], bb = bx * bx + by * by + bz * bz || 1e-9;
	const pad = Math.max(ra, rb);
	return {
		...o,
		box: [Math.min(a[0], b[0]) - pad, Math.min(a[1], b[1]) - pad, Math.min(a[2], b[2]) - pad, Math.max(a[0], b[0]) + pad, Math.max(a[1], b[1]) + pad, Math.max(a[2], b[2]) + pad],
		d(x, y, z) {
			const px = x - a[0], py = y - a[1], pz = z - a[2];
			const h = clamp((px * bx + py * by + pz * bz) / bb, 0, 1);
			const dx = px - bx * h, dy = py - by * h, dz = pz - bz * h;
			return Math.sqrt(dx * dx + dy * dy + dz * dz) - mix(ra, rb, h);
		},
	};
}
/** An ellipsoid at c with radii r, optionally turned. */
export function egg(c, r, o = {}) {
	const R = o.rot ? rot(...o.rot) : null, pad = Math.max(...r);
	return {
		...o,
		box: [c[0] - pad, c[1] - pad, c[2] - pad, c[0] + pad, c[1] + pad, c[2] + pad],
		d(x, y, z) {
			let px = x - c[0], py = y - c[1], pz = z - c[2];
			if (R) { const qx = R[0] * px + R[1] * py + R[2] * pz, qy = R[3] * px + R[4] * py + R[5] * pz, qz = R[6] * px + R[7] * py + R[8] * pz; px = qx; py = qy; pz = qz; }
			const ax = px / r[0], ay = py / r[1], az = pz / r[2];
			const k0 = Math.sqrt(ax * ax + ay * ay + az * az);
			const bx = ax / r[0], by = ay / r[1], bz = az / r[2];
			const k1 = Math.sqrt(bx * bx + by * by + bz * bz) || 1e-9;
			return (k0 * (k0 - 1)) / k1;
		},
	};
}
/** An ear-like leaf: a flattened, slightly cupped cone standing on its base at c, pointing along `up`. */
export function leaf(c, { w = 0.2, h = 0.3, t = 0.04, cup = 0.5, round = 0.35, rot: rr = [0, 0, 0] } = {}, o = {}) {
	const R = rot(...rr), pad = Math.max(w, h) + t;
	return {
		...o,
		box: [c[0] - pad, c[1] - pad, c[2] - pad, c[0] + pad, c[1] + pad, c[2] + pad],
		d(x, y, z) {
			let px = x - c[0], py = y - c[1], pz = z - c[2];
			const qx = R[0] * px + R[1] * py + R[2] * pz, qy = R[3] * px + R[4] * py + R[5] * pz, qz = R[6] * px + R[7] * py + R[8] * pz;
			const v = clamp(qy / h, 0, 1);
			// width narrows to the tip; the tip is rounded off by `round`
			// "round" > 1 gives an oval leaf (widest in the middle), otherwise it narrows to a point
			const half = round > 1 ? w * Math.sqrt(Math.max(0, 1 - (1.7 * v - 0.75) ** 2 / 1.0)) * (0.55 + 0.45 * Math.min(1, v * 3)) : w * Math.pow(1 - v, 0.6 + round) * (1 - 0.1 * v);
			const bend = cup * (qx * qx) / (w + 1e-6); // the cup: the edges come forward
			const zz = qz - bend;
			const across = Math.abs(qx) - half;
			const thick = Math.abs(zz) - t * (1 - 0.6 * v);
			const outY = Math.max(-qy, qy - h);
			const e = Math.max(across, thick, outY);
			return e > 0 ? Math.sqrt(Math.max(across, 0) ** 2 + Math.max(thick, 0) ** 2 + Math.max(outY, 0) ** 2) : e;
		},
	};
}

function smin(a, b, k) {
	if (k <= 0) return Math.min(a, b);
	const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1);
	return mix(b, a, h) - k * h * (1 - h);
}
function smax(a, b, k) { return -smin(-a, -b, k); }

/** The whole field: shapes melt together (k = how softly); shapes with cut:true are carved out. */
export function field(shapes) {
	const f = (x, y, z) => {
		let d = 1e9;
		for (const s of shapes) {
			const b = s.box, pad = (s.k || 0) + 0.02;
			if (!s.cut && d < -pad) continue;
			if (x < b[0] - pad - Math.max(d, 0) || y < b[1] - pad - Math.max(d, 0) || z < b[2] - pad - Math.max(d, 0) || x > b[3] + pad + Math.max(d, 0) || y > b[4] + pad + Math.max(d, 0) || z > b[5] + pad + Math.max(d, 0)) {
				// far from this shape: it cannot change the result (its distance is bigger than ours)
				if (!s.cut && d < 1e8) continue;
			}
			const e = s.d(x, y, z);
			d = s.cut ? smax(d, -e, s.k || 0) : d > 1e8 ? e : smin(d, e, s.k || 0);
		}
		return d;
	};
	return f;
}

/* ---------- a little noise, for coats that are not flat colour ---------- */
function hash3(x, y, z) {
	let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0;
	h = Math.imul(h ^ (h >>> 13), 1274126177);
	return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
export function noise(x, y, z) {
	const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
	const fx = x - ix, fy = y - iy, fz = z - iz;
	const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), uz = fz * fz * (3 - 2 * fz);
	const v = (a, b, c) => hash3(ix + a, iy + b, iz + c);
	return mix(
		mix(mix(v(0, 0, 0), v(1, 0, 0), ux), mix(v(0, 1, 0), v(1, 1, 0), ux), uy),
		mix(mix(v(0, 0, 1), v(1, 0, 1), ux), mix(v(0, 1, 1), v(1, 1, 1), ux), uy),
		uz,
	);
}
export const fbm = (x, y, z) => noise(x, y, z) * 0.55 + noise(x * 2.1 + 5, y * 2.1, z * 2.1) * 0.3 + noise(x * 4.3, y * 4.3 + 3, z * 4.3) * 0.15;

/* ---------- cutting out the surface ---------- */
/**
 * Mesh the zero surface of the shapes inside `bounds` ([x0,y0,z0,x1,y1,z1]) with cells of size `cell`.
 * Returns positions, normals, colours (linear 0–1), and when `bones` is given, four bone indices and weights per point.
 * paint(p, n, c) may change the colour c ([r,g,b]) in place, for markings.
 */
export function sculpt(shapes, { bounds, cell = 0.02, bones = null, soft = 0.07, paint = null, colorSoft = 0.025 } = {}) {
	const f = field(shapes);
	const [x0, y0, z0, x1, y1, z1] = bounds;
	const nx = Math.ceil((x1 - x0) / cell) + 1, ny = Math.ceil((y1 - y0) / cell) + 1, nz = Math.ceil((z1 - z0) / cell) + 1;
	const vals = new Float32Array(nx * ny * nz);
	const at = (i, j, k) => i + nx * (j + ny * k);
	for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) vals[at(i, j, k)] = f(x0 + i * cell, y0 + j * cell, z0 + k * cell);

	// one point per cell the surface passes through
	const vid = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1);
	const cid = (i, j, k) => i + (nx - 1) * (j + (ny - 1) * k);
	const pos = [];
	const corners = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
	const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
	const cv = new Float32Array(8);
	for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
		let inside = 0;
		for (let c = 0; c < 8; c++) { const [a, b, d] = corners[c]; cv[c] = vals[at(i + a, j + b, k + d)]; if (cv[c] < 0) inside++; }
		if (inside === 0 || inside === 8) continue;
		let sx = 0, sy = 0, sz = 0, n = 0;
		for (const [e0, e1] of edges) {
			const va = cv[e0], vb = cv[e1];
			if ((va < 0) === (vb < 0)) continue;
			const tt = va / (va - vb), A = corners[e0], B = corners[e1];
			sx += A[0] + (B[0] - A[0]) * tt; sy += A[1] + (B[1] - A[1]) * tt; sz += A[2] + (B[2] - A[2]) * tt; n++;
		}
		vid[cid(i, j, k)] = pos.length / 3;
		pos.push(x0 + (i + sx / n) * cell, y0 + (j + sy / n) * cell, z0 + (k + sz / n) * cell);
	}
	// faces: every grid edge that crosses the surface joins the four cells around it
	const idx = [];
	const quad = (a, b, c, d, flip) => {
		if (a < 0 || b < 0 || c < 0 || d < 0) return;
		if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d);
	};
	for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
		const a = vals[at(i, j, k)], b = vals[at(i + 1, j, k)];
		if ((a < 0) === (b < 0)) continue;
		quad(vid[cid(i, j - 1, k - 1)], vid[cid(i, j, k - 1)], vid[cid(i, j, k)], vid[cid(i, j - 1, k)], a < 0);
	}
	for (let k = 1; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
		const a = vals[at(i, j, k)], b = vals[at(i, j + 1, k)];
		if ((a < 0) === (b < 0)) continue;
		quad(vid[cid(i - 1, j, k - 1)], vid[cid(i - 1, j, k)], vid[cid(i, j, k)], vid[cid(i, j, k - 1)], b < 0);
	}
	for (let k = 0; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
		const a = vals[at(i, j, k)], b = vals[at(i, j, k + 1)];
		if ((a < 0) === (b < 0)) continue;
		quad(vid[cid(i - 1, j - 1, k)], vid[cid(i, j - 1, k)], vid[cid(i, j, k)], vid[cid(i - 1, j, k)], a < 0);
	}

	// pull every point onto the true surface and take the normal from the field itself
	const N = pos.length / 3, nor = new Float32Array(N * 3), e = cell * 0.25;
	for (let v = 0; v < N; v++) {
		let x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
		let gx = 0, gy = 0, gz = 0;
		for (let it = 0; it < 3; it++) {
			const d = f(x, y, z);
			gx = f(x + e, y, z) - f(x - e, y, z); gy = f(x, y + e, z) - f(x, y - e, z); gz = f(x, y, z + e) - f(x, y, z - e);
			const g = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
			gx /= g; gy /= g; gz /= g;
			const s = clamp(d, -cell, cell);
			x -= gx * s; y -= gy * s; z -= gz * s;
			if (Math.abs(d) < cell * 0.01) break;
		}
		pos[v * 3] = x; pos[v * 3 + 1] = y; pos[v * 3 + 2] = z;
		nor[v * 3] = gx; nor[v * 3 + 1] = gy; nor[v * 3 + 2] = gz;
	}

	// turn every triangle to face outward, the way the field's normals point
	for (let t = 0; t < idx.length; t += 3) {
		const a = idx[t] * 3, b = idx[t + 1] * 3, d = idx[t + 2] * 3;
		const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
		const vx = pos[d] - pos[a], vy = pos[d + 1] - pos[a + 1], vz = pos[d + 2] - pos[a + 2];
		const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
		const sx = nor[a] + nor[b] + nor[d], sy = nor[a + 1] + nor[b + 1] + nor[d + 1], sz = nor[a + 2] + nor[b + 2] + nor[d + 2];
		if (fx * sx + fy * sy + fz * sz < 0) { const k = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = k; }
	}

	// colour, and which bones carry each point
	const col = new Float32Array(N * 3);
	const bIdx = bones ? new Uint16Array(N * 4) : null, bW = bones ? new Float32Array(N * 4) : null;
	const dist = new Float32Array(shapes.length);
	const c = [0, 0, 0];
	for (let v = 0; v < N; v++) {
		const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
		let dmin = 1e9;
		for (let s = 0; s < shapes.length; s++) { if (shapes[s].cut) { dist[s] = 1e9; continue; } dist[s] = shapes[s].d(x, y, z); if (dist[s] < dmin) dmin = dist[s]; }
		// colour: the nearest shapes, blended a little
		c[0] = c[1] = c[2] = 0; let wsum = 0;
		for (let s = 0; s < shapes.length; s++) {
			if (dist[s] > dmin + colorSoft * 6 || !shapes[s].col) continue;
			const w = Math.exp(-(dist[s] - dmin) / colorSoft);
			const sc = shapes[s].col;
			c[0] += sc[0] * w; c[1] += sc[1] * w; c[2] += sc[2] * w; wsum += w;
		}
		if (wsum) { c[0] /= wsum; c[1] /= wsum; c[2] /= wsum; }
		if (paint) paint([x, y, z], [nor[v * 3], nor[v * 3 + 1], nor[v * 3 + 2]], c);
		col[v * 3] = c[0]; col[v * 3 + 1] = c[1]; col[v * 3 + 2] = c[2];
		if (!bones) continue;
		// weights: each shape gives its bone a share by how close it is
		const acc = new Map();
		for (let s = 0; s < shapes.length; s++) {
			const sh = shapes[s];
			if (sh.bone == null || dist[s] > dmin + soft * 5) continue;
			const w = Math.exp(-(dist[s] - dmin) / (sh.soft || soft));
			if (Array.isArray(sh.bone)) for (const [bi, bw] of sh.bone) acc.set(bi, (acc.get(bi) || 0) + w * bw);
			else acc.set(sh.bone, (acc.get(sh.bone) || 0) + w);
		}
		const top = [...acc.entries()].sort((p, q) => q[1] - p[1]).slice(0, 4);
		const tw = top.reduce((a, [, w]) => a + w, 0) || 1;
		for (let q = 0; q < 4; q++) { bIdx[v * 4 + q] = top[q] ? top[q][0] : 0; bW[v * 4 + q] = top[q] ? top[q][1] / tw : 0; }
	}
	return { position: new Float32Array(pos), normal: nor, color: col, skinIndex: bIdx, skinWeight: bW, index: N > 65535 ? new Uint32Array(idx) : new Uint16Array(idx) };
}
