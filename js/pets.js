/* Pets: little pixel animals (js/pet-pixel.js) that live along the bottom of the page. Off until the person says
 * yes (asked once, or from the fun page). Up to five at a time. They walk about, sit, wash, stretch and nap,
 * sleep at night, look up when the pointer comes near, purr when stroked, can be picked up and tossed, come to
 * eat when fed and chase a ball of yarn. Nothing is downloaded and nothing runs while the tab is hidden. */
(function () {
	"use strict";
	const { $, el, setting } = H;
	const MAX = 5;
	const PX = PetPixel;
	const DEF = { on: false, list: [], size: 3, sound: true, asleep: false };
	const OLD = { cat: "cat-ginger", dog: "dog-shiba", rabbit: "rabbit-white", fox: "fox", hamster: "rabbit-brown" };
	function cfg() {
		let c = setting("pets", null);
		if (!c) {
			// a pet adopted in an earlier version comes back as one of the new animals, with its name
			const o = setting("pet", {}) || {};
			c = o.on ? { on: true, list: [{ id: "p1", coat: OLD[o.kind] || "cat-ginger", name: o.name || "" }], sound: o.sound !== false } : {};
		}
		return { ...DEF, ...c, list: (c.list || []).filter((p) => PX.COATS[p.coat]).slice(0, MAX) };
	}
	const save = (patch) => Store.setSetting("pets", { ...cfg(), ...patch });
	const coatName = (coat) => t("petC_" + coat.replace("-", "_"));
	const nameOf = (p) => p.name || coatName(p.coat);
	const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
	const night = () => { const h = new Date().getHours(); return h >= 23 || h < 6; };
	const rnd = (a, b) => a + Math.random() * (b - a);
	const pick = (a) => a[Math.floor(Math.random() * a.length)];

	/* ---------- the floor: the bottom of the page, beside the side bar ---------- */
	let layer = null;
	const floor = { y: innerHeight, min: 0, max: innerWidth };
	function measure() {
		const r = document.querySelector(".rail")?.getBoundingClientRect();
		floor.y = innerHeight; floor.min = 0; floor.max = innerWidth;
		if (r && r.width && r.height) {
			if (r.height < innerHeight / 2 && r.top > innerHeight / 2) floor.y = r.top; // a bar along the bottom
			else if (r.left < innerWidth / 2) floor.min = r.right;
			else floor.max = r.left;
		}
	}

	/* ---------- one animal ---------- */
	const pets = [];
	function Pet(d, i, n) {
		const s = cfg().size;
		const w = PX.W * s, h = PX.H * s;
		const cv = el("canvas", { class: "px-pet", width: PX.W, height: PX.H });
		cv.style.width = w + "px"; cv.style.height = h + "px";
		const node = el("div", { class: "pet-px", role: "img", "aria-label": nameOf(d), title: nameOf(d) }, cv);
		const p = {
			d, node, cv, w, h, s, kind: PX.kindOf(d.coat),
			x: floor.min + ((i + 1) / (n + 1)) * (floor.max - floor.min), y: 0, vx: 0, vy: 0,
			face: Math.random() < 0.5 ? 1 : -1, state: "sit", until: 0, target: 0, speed: 0,
			phase: 0, tick: 0, blink: 0, happy: 0, pets: 0, drawn: "", busy: false
		};
		node.addEventListener("pointerenter", () => { p.hover = true; if (p.state === "walk" || p.state === "sit") set(p, "look", 60); });
		node.addEventListener("pointerleave", () => { p.hover = false; if (p.state === "look") set(p, "sit", rnd(1.5, 4)); });
		node.addEventListener("pointermove", (e) => {
			// stroking: moving the pointer back and forth over the animal
			if (p.state === "drag" || e.buttons) return;
			p.pets += Math.abs(e.movementX) + Math.abs(e.movementY);
			if (p.pets > 160) { p.pets = 0; stroke(p); }
		});
		node.addEventListener("pointerdown", (e) => grab(p, e));
		layer.append(node);
		return p;
	}
	function set(p, state, secs) {
		p.state = state; p.until = performance.now() + secs * 1000;
		if (state !== "walk") p.speed = 0;
		p.node.dataset.state = state;
	}
	function voice(p, what) { if (cfg().sound !== false) PetFx.sound(what || p.kind); }

	/* ---------- what to do next ---------- */
	function next(p) {
		if (food && !p.ate) return goTo(p, food.x + (pets.indexOf(p) % 2 ? 1 : -1) * (14 + 8 * pets.indexOf(p)) * p.s / 3, "eat");
		if (ball && ball.y < 6) return chase(p);
		if (cfg().asleep || night()) return set(p, "sleep", rnd(40, 90));
		if (still()) return set(p, Math.random() < 0.3 ? "sleep" : "sit", rnd(8, 20));
		const r = Math.random();
		if (r < 0.42) goTo(p, rnd(floor.min + p.w / 2, floor.max - p.w / 2));
		else if (r < 0.64) set(p, "sit", rnd(3, 9));
		else if (r < 0.76) set(p, "wash", rnd(2.5, 5));
		else if (r < 0.84) { set(p, "stretch", 1.6); }
		else if (r < 0.95) set(p, "sleep", rnd(15, 40));
		else hop(p, 0);
	}
	function goTo(p, x, then) {
		x = Math.max(floor.min + p.w / 2, Math.min(floor.max - p.w / 2, x));
		p.target = x; p.then = then || ""; p.speed = (then ? 34 : rnd(16, 24)) * p.s;
		p.face = x > p.x ? 1 : -1;
		set(p, "walk", 30);
	}
	function chase(p) {
		p.target = ball.x; p.then = "bat"; p.speed = 46 * p.s;
		p.face = ball.x > p.x ? 1 : -1;
		set(p, "walk", 6);
	}
	function hop(p, dir = p.face, power = 1) {
		p.vy = 210 * power * (p.s / 3) ** 0.5 * 1.4; p.vx = dir * 60 * p.s / 3;
		if (dir) p.face = dir;
		set(p, "air", 5);
	}

	/* ---------- touch: stroke, click, pick up and toss ---------- */
	function hearts(p, n = 3, ch = "♥") {
		const r = p.node.getBoundingClientRect();
		for (let i = 0; i < n; i++) {
			const s = el("span", { class: "pet-heart" }, ch);
			s.style.left = r.left + r.width * rnd(0.3, 0.7) + "px"; s.style.top = r.top + r.height * 0.15 + "px";
			s.style.animationDelay = i * 0.15 + "s";
			document.body.append(s);
			setTimeout(() => s.remove(), 1700);
		}
	}
	function stroke(p) {
		p.happy = performance.now() + 2500;
		hearts(p, 2);
		const t0 = performance.now();
		if (!p.purred || t0 - p.purred > 4000) { p.purred = t0; voice(p, p.kind === "cat" ? "purr" : p.kind); }
	}
	let drag = null;
	function grab(p, e) {
		if (e.button !== 0 || e.target.closest(".pet-menu")) return;
		e.preventDefault();
		drag = { p, x0: e.clientX, y0: e.clientY, moved: false, hist: [] };
		p.node.setPointerCapture(e.pointerId);
	}
	function onMove(e) {
		if (!drag) return;
		const { p } = drag;
		if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 5) return;
		if (!drag.moved) { drag.moved = true; set(p, "drag", 999); document.body.classList.add("pet-dragging"); }
		p.x = e.clientX; p.y = Math.max(0, floor.y - e.clientY - p.h * 0.82);
		drag.hist.push([performance.now(), e.clientX, e.clientY]);
		if (drag.hist.length > 6) drag.hist.shift();
	}
	function onUp() {
		if (!drag) return;
		const { p, moved, hist } = drag;
		drag = null;
		document.body.classList.remove("pet-dragging");
		if (!moved) return click(p);
		// thrown: keep the pointer's speed
		const a = hist[0], b = hist[hist.length - 1];
		const dt = a && b && b[0] > a[0] ? (b[0] - a[0]) / 1000 : 1;
		p.vx = a && b ? Math.max(-900, Math.min(900, (b[1] - a[1]) / dt)) : 0;
		p.vy = a && b ? Math.max(-400, Math.min(700, -(b[2] - a[2]) / dt)) : 0;
		set(p, "air", 5);
	}
	function click(p) {
		if (p.state === "sleep") { set(p, "sit", rnd(4, 8)); p.blink = performance.now() + 500; hearts(p, 1, "!"); voice(p); return; }
		p.happy = performance.now() + 1200;
		hop(p, 0, 0.8);
		hearts(p, 3);
		voice(p);
	}

	/* ---------- food and the ball of yarn ---------- */
	let food = null, ball = null;
	function feed() {
		if (!pets.length) return;
		food?.node.remove();
		const a = pets[0];
		const x = Math.max(floor.min + 60, Math.min(floor.max - 60, a.x + a.face * 80));
		const node = el("canvas", { class: "px-thing", width: 14, height: 8 });
		drawBowl(node);
		const s = cfg().size;
		node.style.width = 14 * s + "px"; node.style.height = 8 * s + "px";
		node.style.transform = `translate3d(${x - 7 * s}px, ${floor.y - 8 * s}px, 0)`;
		layer.append(node);
		food = { node, x, left: pets.length };
		pets.forEach((p) => { p.ate = false; if (p.state !== "drag" && p.state !== "air") next(p); });
		H.bump?.("petFeeds");
	}
	function drawBowl(cv) {
		const x = cv.getContext("2d");
		const px = (c, ...pts) => { x.fillStyle = c; for (let i = 0; i < pts.length; i += 4) x.fillRect(pts[i], pts[i + 1], pts[i + 2], pts[i + 3]); };
		px("#7a4a2a", 3, 1, 8, 1, 2, 2, 10, 1); // food heaped in the bowl
		px("#b8743f", 4, 1, 2, 1, 7, 1, 2, 1, 3, 2, 3, 1, 8, 2, 2, 1);
		px("#2c4a7a", 0, 3, 14, 1, 1, 4, 12, 1, 2, 5, 10, 1, 3, 6, 8, 1, 2, 7, 10, 1);
		px("#4f7fc9", 1, 3, 12, 1, 2, 4, 10, 1);
		px("#a9c6f2", 2, 3, 3, 1);
	}
	function drawYarn(cv) {
		const x = cv.getContext("2d");
		const c = ["#e5484d", "#ff8a8f", "#a8262b"];
		for (let yy = 0; yy < 10; yy++) for (let xx = 0; xx < 10; xx++) {
			const d = Math.hypot(xx - 4.5, yy - 4.5);
			if (d > 4.9) continue;
			x.fillStyle = d > 4.1 ? c[2] : (xx + yy * 2) % 4 === 0 ? c[1] : (xx - yy + 20) % 5 === 0 ? c[2] : c[0];
			x.fillRect(xx, yy, 1, 1);
		}
		x.fillStyle = c[2]; x.fillRect(9, 6, 2, 1); x.fillRect(11, 7, 1, 1);
	}
	function play() {
		if (ball) { ball.node.remove(); ball = null; refreshMenus(); return; }
		const s = cfg().size;
		const node = el("canvas", { class: "px-thing yarn", width: 12, height: 10, title: t("petYarn") });
		drawYarn(node);
		node.style.width = 12 * s + "px"; node.style.height = 10 * s + "px";
		layer.append(node);
		ball = { node, x: (floor.min + floor.max) / 2, y: innerHeight * 0.5, vx: rnd(-200, 200), vy: 0, s, w: 12 * s, until: performance.now() + 90000 };
		// the ball can be picked up and thrown too
		node.addEventListener("pointerdown", (e) => {
			e.preventDefault(); node.setPointerCapture(e.pointerId);
			ball.held = [[performance.now(), e.clientX, e.clientY]];
		});
		node.addEventListener("pointermove", (e) => {
			if (!ball?.held) return;
			ball.x = e.clientX; ball.y = Math.max(0, floor.y - e.clientY - 5 * ball.s);
			ball.held.push([performance.now(), e.clientX, e.clientY]); if (ball.held.length > 6) ball.held.shift();
		});
		node.addEventListener("pointerup", () => {
			if (!ball?.held) return;
			const a = ball.held[0], b = ball.held[ball.held.length - 1], dt = Math.max(0.016, (b[0] - a[0]) / 1000);
			ball.vx = Math.max(-1200, Math.min(1200, (b[1] - a[1]) / dt)); ball.vy = Math.max(-300, Math.min(900, -(b[2] - a[2]) / dt));
			ball.held = null; ball.until = performance.now() + 90000;
		});
		refreshMenus();
	}

	/* ---------- the loop: moves everything and draws each animal's frame ---------- */
	let raf = 0, last = 0;
	const G = 1400;
	function step(now) {
		raf = 0;
		if (document.hidden || !pets.length) return;
		const dt = Math.min(0.05, (now - (last || now)) / 1000);
		last = now;
		for (const p of pets) move(p, now, dt);
		if (ball) moveBall(now, dt);
		for (const p of pets) draw(p, now);
		raf = requestAnimationFrame(step);
	}
	function land(p) {
		p.y = 0; p.vy = 0; p.vx = 0;
		if (p.state === "air") { set(p, "sit", rnd(1, 3)); p.happy = performance.now() + 600; if (food && !p.ate) next(p); }
	}
	function move(p, now, dt) {
		const lo = floor.min + p.w / 2, hi = floor.max - p.w / 2;
		if (p.state === "drag") return;
		if (p.state === "air") {
			p.vy -= G * dt; p.x += p.vx * dt; p.y += p.vy * dt;
			if (p.x < lo || p.x > hi) { p.x = Math.max(lo, Math.min(hi, p.x)); p.vx *= -0.5; }
			if (p.vx) p.face = p.vx > 0 ? 1 : -1;
			if (p.y <= 0) {
				if (p.vy < -650) { p.y = 0; p.vy *= -0.3; p.vx *= 0.5; } // a small bounce after a long fall
				else land(p);
			}
			return;
		}
		p.x = Math.max(lo, Math.min(hi, p.x));
		if (p.state === "walk") {
			if (p.then === "bat" && ball) { p.target = ball.x; p.face = ball.x > p.x ? 1 : -1; }
			const d = p.target - p.x;
			const reach = p.then === "bat" ? p.w * 0.45 : 2;
			if (Math.abs(d) <= reach) {
				if (p.then === "eat") { p.face = (food?.x ?? p.x) > p.x ? 1 : -1; set(p, "eat", 5); }
				else if (p.then === "bat" && ball) bat(p);
				else set(p, "sit", rnd(2, 6));
				return;
			}
			p.x += Math.sign(d) * Math.min(Math.abs(d), p.speed * dt);
			p.face = Math.sign(d) || p.face;
			// rabbits hop as they go
			if (p.kind === "rabbit") p.y = Math.abs(Math.sin(now / 160)) * 3 * p.s;
		} else if (p.kind === "rabbit") p.y = 0;
		if (p.state === "look" && lastX != null) p.face = lastX > p.x ? 1 : -1;
		if (now > p.until && !p.hover) {
			if (p.state === "eat") {
				p.ate = true; p.happy = now + 1500; hearts(p, 2);
				if (food && --food.left <= 0) { food.node.remove(); food = null; }
			}
			next(p);
		}
		if (p.state === "sleep" && !cfg().asleep && !night() && now > p.until) next(p);
	}
	function bat(p) {
		ball.vx = p.face * rnd(260, 520); ball.vy = rnd(220, 420);
		hop(p, p.face, 0.7);
		p.happy = performance.now() + 1000;
	}
	function moveBall(now, dt) {
		const b = ball, lo = floor.min + b.w / 2, hi = floor.max - b.w / 2;
		if (!b.held) {
			b.vy -= G * dt; b.x += b.vx * dt; b.y += b.vy * dt;
			if (b.y <= 0) { b.y = 0; b.vy = Math.abs(b.vy) > 120 ? -b.vy * 0.45 : 0; b.vx *= 0.985 ** (dt * 60); }
			if (b.x < lo || b.x > hi) { b.x = Math.max(lo, Math.min(hi, b.x)); b.vx = -b.vx * 0.6; }
			b.spin = (b.spin || 0) + (b.vx * dt) / (5 * b.s);
		}
		b.node.style.transform = `translate3d(${(b.x - b.w / 2).toFixed(1)}px, ${(floor.y - b.y - 10 * b.s).toFixed(1)}px, 0) rotate(${(b.spin || 0).toFixed(2)}rad)`;
		// call the animals over when it settles near the floor
		if (b.y < 6) for (const p of pets) if (["sit", "look", "wash", "stretch"].includes(p.state) && !p.hover && Math.random() < dt * 2.5) chase(p);
		if (now > b.until && !b.held) { b.node.remove(); ball = null; refreshMenus(); }
	}
	function pose(p, now) {
		const hap = now < p.happy;
		switch (p.state) {
			case "walk": return ["walk", "open", p.phase % 4];
			case "sleep": return ["sleep", "shut", Math.floor(now / 1400) % 2];
			case "eat": return ["eat", "happy", p.phase % 2];
			case "drag": return ["hang", hap ? "happy" : "open", Math.floor(now / 300) % 2];
			case "air": return ["jump", "happy", 0];
			case "stretch": return ["stretch", "happy", 0];
			case "wash": return ["sit", Math.floor(now / 500) % 2 ? "happy" : "blink", 0];
			default: return ["sit", hap ? "happy" : now < p.blink ? "blink" : "open", Math.floor(now / 1600) % 2];
		}
	}
	function draw(p, now) {
		if (now - p.tick > (p.state === "walk" && p.speed > 30 * p.s ? 90 : 140)) { p.tick = now; p.phase++; }
		if (now > p.blink + 3000 && Math.random() < 0.006) p.blink = now + 160;
		const [ps, eyes, ph] = pose(p, now);
		const key = ps + eyes + ph;
		if (key !== p.drawn) {
			p.drawn = key;
			const x = p.cv.getContext("2d");
			x.clearRect(0, 0, PX.W, PX.H);
			x.drawImage(PX.frame(p.d.coat, ps, eyes, ph), 0, 0);
		}
		p.node.style.transform = `translate3d(${(p.x - p.w / 2).toFixed(1)}px, ${(floor.y - p.y - p.h).toFixed(1)}px, 0)`;
		p.cv.classList.toggle("flip", p.face < 0);
		p.node.classList.toggle("zz", p.state === "sleep");
	}
	function wake() { if (!raf && pets.length && !document.hidden) { last = 0; raf = requestAnimationFrame(step); } }
	document.addEventListener("visibilitychange", wake);
	addEventListener("resize", () => { measure(); for (const p of pets) p.x = Math.max(floor.min + p.w / 2, Math.min(floor.max - p.w / 2, p.x)); });
	let lastX = null;
	addEventListener("pointermove", (e) => { lastX = e.clientX; onMove(e); }, { passive: true });
	addEventListener("pointerup", onUp);
	addEventListener("pointercancel", onUp);

	/* ---------- putting them on the page ---------- */
	let built = "";
	function place() {
		const c = cfg();
		const sig = c.on ? JSON.stringify([c.list, c.size, I18n.lang]) : "";
		document.documentElement.classList.toggle("pets-asleep", !!c.asleep);
		if (sig === built) return refreshMenus();
		built = sig;
		pets.splice(0).forEach((p) => p.node.remove());
		food?.node.remove(); food = null; ball?.node.remove(); ball = null;
		if (!c.on || !c.list.length) { layer?.remove(); layer = null; return; }
		if (!layer) { layer = el("div", { id: "petLayer", class: "pet-layer" }); document.body.append(layer); }
		measure();
		c.list.forEach((d, i) => pets.push(Pet(d, i, c.list.length)));
		for (const p of pets) { p.node.append(menu()); set(p, c.asleep || night() ? "sleep" : "sit", rnd(1, 4)); }
		wake();
	}
	function menu() {
		return el("div", { class: "pet-menu" },
			el("button", { type: "button", class: "icon-btn small", "data-act": "feed", title: t("petFeed"), onclick: feed }, "🍲"),
			el("button", { type: "button", class: "icon-btn small", "data-act": "play", title: t("petPlay"), onclick: play }, "🧶"),
			el("button", { type: "button", class: "icon-btn small", "data-act": "sleep", title: t("petSleep"), onclick: toggleSleep }, "💤"),
			el("button", { type: "button", class: "icon-btn small", "data-act": "set", title: t("petManage"), onclick: () => openDialog() }, "⚙"));
	}
	function refreshMenus() {
		const c = cfg();
		document.querySelectorAll(".pet-menu [data-act=sleep]").forEach((b) => { b.textContent = c.asleep ? "☀️" : "💤"; b.title = t(c.asleep ? "petWake" : "petSleep"); });
		document.querySelectorAll(".pet-menu [data-act=play]").forEach((b) => b.classList.toggle("on", !!ball));
		card?.rebuild();
	}
	function toggleSleep() {
		const asleep = !cfg().asleep;
		save({ asleep });
		for (const p of pets) if (p.state !== "drag" && p.state !== "air") asleep ? set(p, "sleep", 60) : (set(p, "sit", rnd(1, 3)), (p.blink = performance.now() + 400));
		setTimeout(refreshMenus, 50);
	}

	/* ---------- adopt and manage ---------- */
	let dlg, draft = null;
	function openDialog() {
		if (!dlg) { dlg = el("dialog", { id: "petDialog", class: "dialog pet-dlg" }); document.body.append(dlg); }
		const c = cfg();
		draft = { list: c.list.map((p) => ({ ...p })), size: c.size, sound: c.sound };
		renderDialog();
		if (!dlg.open) dlg.showModal();
	}
	function renderDialog() {
		const c = cfg();
		const full = draft.list.length >= MAX;
		const grid = el("div", { class: "pet-kinds" }, ...PX.ORDER.map((coat) => {
			const n = draft.list.filter((p) => p.coat === coat).length;
			return el("button", { type: "button", class: "pet-kind" + (n ? " on" : ""), disabled: full || null, title: coatName(coat),
				onclick: () => { draft.list.push({ id: "p" + Date.now().toString(36) + draft.list.length, coat, name: "" }); renderDialog(); } },
				PX.still(coat, { scale: 2 }), el("span", {}, coatName(coat)), n ? el("b", { class: "pet-n" }, H.num(n)) : "");
		}));
		const mine = draft.list.length
			? el("div", { class: "pet-mine" }, ...draft.list.map((p, i) => el("div", { class: "pet-row" },
				PX.still(p.coat, { scale: 1.5 }),
				el("input", { type: "text", maxlength: "20", value: p.name || "", placeholder: coatName(p.coat), "aria-label": t("petName"), oninput: (e) => (p.name = e.target.value.trim()) }),
				el("button", { type: "button", class: "icon-btn small", title: t("petRemove"), "aria-label": t("petRemove"), onclick: () => { draft.list.splice(i, 1); renderDialog(); } }, "✕"))))
			: el("p", { class: "muted small", style: "margin:0" }, t("petNone"));
		const size = el("select", { onchange: (e) => (draft.size = +e.target.value) }, ...[[2, "petSizeS"], [3, "petSizeM"], [4, "petSizeL"]].map(([v, k]) => el("option", { value: v, selected: draft.size === v || null }, t(k))));
		const snd = el("input", { type: "checkbox", checked: draft.sound !== false || null, onchange: (e) => (draft.sound = e.target.checked) });
		dlg.replaceChildren(el("div", { class: "dialog-body" },
			el("div", { class: "fun-row", style: "align-items:center;gap:8px" }, el("h3", { class: "grow", style: "margin:0" }, "🐾 " + t(c.on ? "petManage" : "petAdoptTitle")),
				el("button", { type: "button", class: "icon-btn", "aria-label": t("close"), onclick: () => dlg.close() }, "✕")),
			el("p", { class: "muted", style: "margin:0;line-height:1.8" }, t("petIntro")),
			el("strong", {}, t("petChoose") + " ", el("small", { class: "muted" }, t("petMax", { n: H.num(MAX) }))), grid,
			el("strong", {}, t("petYours")), mine,
			el("div", { class: "fun-row", style: "gap:16px;align-items:center" }, el("label", {}, t("petSize") + " ", size), el("label", { class: "g-free" }, snd, " 🔊 " + t("petSound"))),
			el("p", { class: "muted small", style: "margin:0;line-height:1.8" }, t("petHow")),
			el("div", { class: "dialog-actions" },
				c.on ? el("button", { type: "button", class: "btn btn-ghost", onclick: () => { save({ on: false }); dlg.close(); H.toast(t("petBye")); } }, t("petOff")) : el("span"),
				el("span", { class: "grow" }),
				el("button", { type: "button", class: "btn", disabled: !draft.list.length || null, onclick: () => {
					const wasOn = c.on;
					save({ on: true, list: draft.list, size: draft.size, sound: draft.sound });
					markAsked();
					dlg.close();
					if (!wasOn) setTimeout(() => { for (const p of pets) hop(p, 0, 0.9); }, 300);
				} }, c.on ? t("save") : "🐾 " + t("petAdopt")))));
	}

	/* ---------- invitation, asked once ---------- */
	function asked() {
		try { if (localStorage.getItem("rubi_pet_asked")) return true; } catch {}
		return !!setting("petAsked", false) || cfg().on || cfg().list.length > 0;
	}
	function markAsked() {
		try { localStorage.setItem("rubi_pet_asked", "1"); } catch {}
		if (!setting("petAsked", false)) Store.setSetting("petAsked", true);
	}
	const sampleRow = (coats, scale) => el("div", { class: "pet-ask-row" }, ...coats.map((k) => PX.still(k, { scale })));
	function invite() {
		if (asked() || document.querySelector("dialog[open]") || document.getElementById("celebrate") || H.tourOpen?.() || document.querySelector(".care-card.pet-ask")) return false;
		const card = el("div", { class: "care-card pet-ask", role: "dialog", "aria-label": t("petAskTitle") },
			el("div", { class: "care-body grow" }, sampleRow(["cat-grey", "cat-ginger", "dog-shiba", "rabbit-white"], 1.5), el("strong", {}, t("petAskTitle")), el("p", {}, t("petAskMsg")),
				el("div", { class: "care-actions" },
					el("button", { type: "button", class: "btn small", onclick: () => { markAsked(); card.remove(); openDialog(); } }, "🐾 " + t("petAskYes")),
					el("button", { type: "button", class: "btn btn-ghost small", onclick: () => { markAsked(); card.remove(); H.toast(t("petAskLater")); } }, t("petAskNo")))),
			el("button", { type: "button", class: "care-x", "aria-label": t("close"), onclick: () => card.remove() }, "✕"));
		$("careStack").append(card);
		requestAnimationFrame(() => card.classList.add("in"));
		return true;
	}

	/* ---------- the fun page card ---------- */
	let card;
	function cardBody() {
		const c = cfg();
		if (!c.on || !c.list.length) return el("div", { class: "fun-pet" }, sampleRow(["cat-white", "cat-grey", "cat-calico", "dog-beagle", "fox"], 2),
			el("p", { class: "muted", style: "margin:0;line-height:1.8" }, t("petIntro")),
			el("button", { type: "button", class: "btn", onclick: openDialog }, "🐾 " + t("petAdopt")));
		return el("div", { class: "fun-pet on" },
			el("div", { class: "pet-ask-row named" }, ...c.list.map((p) => el("figure", {}, PX.still(p.coat, { scale: 2 }), el("figcaption", {}, nameOf(p))))),
			el("div", { class: "fun-row", style: "gap:8px" },
				el("button", { type: "button", class: "btn small", onclick: feed }, "🍲 " + t("petFeed")),
				el("button", { type: "button", class: "btn small" + (ball ? " on" : ""), onclick: play }, "🧶 " + t(ball ? "petPlayStop" : "petPlay")),
				el("button", { type: "button", class: "btn small", onclick: toggleSleep }, c.asleep ? "☀️ " + t("petWake") : "💤 " + t("petSleep")),
				el("button", { type: "button", class: "btn btn-ghost small", onclick: openDialog }, "⚙ " + t("petManage"))));
	}
	function buildCard() {
		let body = cardBody();
		H.funCard("pet", { icon: "🐾", title: "petTitle", order: 45, body });
		card = { rebuild() { const nb = cardBody(); body.replaceWith(nb); body = nb; } };
	}

	buildCard();
	H.onRefresh(place);
	place();
	// Ask once, a little after the page settles, and never on the very first visit (setup and the tour come first).
	setTimeout(function tryAsk() {
		if (asked()) return;
		try { if (!localStorage.getItem("kamyar_setup_done")) return; } catch { return; }
		if (!invite()) setTimeout(tryAsk, 20000);
	}, 9000);
	H.openPet = openDialog;
	window.Pets = { cfg, place, feed, play, toggleSleep, openDialog, invite, list: pets, get food() { return food; }, get ball() { return ball; } };
})();
