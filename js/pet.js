/* Virtual pet: off until the person says yes (asked once, or from the fun page). It lives in a corner of the page,
 * grows with finished tasks, habits, focus sessions and journal entries, and is happier when looked after. */
(function () {
	"use strict";
	const { $, el, num, setting } = H;
	const hasLocal = () => !!globalThis.chrome?.storage?.local;
	const KINDS = ["cat", "dog", "parrot", "rabbit", "fox", "panda", "penguin", "hamster"];
	const FOOD = { cat: "🐟", dog: "🦴", parrot: "🌻", rabbit: "🥕", fox: "🫐", panda: "🎋", penguin: "🐟", hamster: "🌰" };
	const HOUR = 3600000;
	const cfg = () => ({ on: false, kind: "cat", name: "", side: "start", since: 0, fed: 0, petted: 0, treats: 0, sound: true, ...(setting("pet", {}) || {}) });
	const save = (patch) => Store.setSetting("pet", { ...cfg(), ...patch });
	const petName = (c = cfg()) => c.name || t("petN_" + c.kind);
	let focusLog = {};

	/* ---------- growth and mood ---------- */
	const dk = (ts) => H.dayKey(new Date(ts));
	function counts(since) {
		const sDay = dk(since || 0), today = H.dayKey();
		const c = { tasks: 0, habits: 0, focus: 0, journal: 0, todayActs: 0, lastAct: 0 };
		for (const x of Store.list("todo")) if (x.done && x.doneAt >= since) { c.tasks++; if (dk(x.doneAt) === today) c.todayActs++; c.lastAct = Math.max(c.lastAct, x.doneAt); }
		for (const h of Store.list("habit")) for (const [d, n] of Object.entries(h.log || {})) if (d >= sDay && n > 0) { c.habits += Math.min(n, h.target || n); if (d === today) c.todayActs++; }
		for (const [d, n] of Object.entries(focusLog)) if (d >= sDay) { c.focus += n; if (d === today) c.todayActs += n; }
		for (const j of Store.list("journal")) if ((j.date || "") >= sDay) { c.journal++; if (j.date === today) c.todayActs++; }
		return c;
	}
	function stats(c = cfg()) {
		const k = counts(c.since);
		const xp = k.tasks * 10 + k.habits * 6 + k.focus * 12 + k.journal * 8 + (c.treats || 0) * 2;
		const level = Math.min(20, 1 + Math.floor(Math.sqrt(xp / 25)));
		const from = 25 * (level - 1) ** 2, to = 25 * level ** 2;
		const now = Date.now();
		const last = Math.max(k.lastAct, c.fed || 0, c.petted || 0, c.since || 0);
		let joy = 50 + Math.min(30, k.todayActs * 10);
		if (now - (c.fed || 0) < 6 * HOUR) joy += 15;
		if (now - (c.petted || 0) < 3 * HOUR) joy += 10;
		const away = (now - last) / HOUR;
		if (away > 24) joy -= Math.min(40, (away - 24) / 3);
		joy = Math.max(5, Math.min(100, Math.round(joy)));
		const h = new Date().getHours();
		const hungry = now - (c.fed || 0) > 8 * HOUR;
		const mood = (h >= 23 || h < 6) && now - (c.petted || 0) > 60000 ? "sleep" : joy >= 75 ? "happy" : joy >= 45 ? "ok" : "sad";
		return { xp, level, from, to, joy, mood, hungry, k };
	}

	/* ---------- the picture (used in lists, and when 3D is off or not possible) ---------- */
	// Each is a still of the same sculpted 3D animal (made by js/pet3d.js), so both looks match.
	function svg(kind, mood = "happy", level = 1, extra = "") {
		const k = KINDS.includes(kind) ? kind : "cat";
		const zz = mood === "sleep" ? '<span class="pet-zz">z</span><span class="pet-zz two">z</span>' : "";
		return `<img class="pet-svg pet-pic ${k} ${mood}" src="icons/pets/${k}.png" alt="" draggable="false" data-level="${level}">${zz}${extra}`;
	}

	/* ---------- 3D (js/pet3d.js, loaded only when the pet is on) ---------- */
	let p3 = null, inst3d = null;
	const want3d = (c = cfg()) => c.look !== "flat" && !matchMedia("(prefers-reduced-motion: reduce)").matches;
	function load3d() {
		if (window.Pet3D || p3) return;
		p3 = import("./pet3d.js").then(() => { place(); card?.rebuild(); }).catch(() => {});
	}
	const can3d = () => !!window.Pet3D?.supported();

	/* ---------- the pet in the corner ---------- */
	let home, bubbleT = 0, lastLevel = 0, seen = null;
	function place() {
		const c = cfg();
		if (!c.on) { inst3d?.dispose(); inst3d = null; home?.remove(); home = null; return; }
		if (want3d(c)) load3d();
		if (!home) {
			home = el("div", { id: "petHome", class: "pet-home" });
			home.addEventListener("click", (e) => { if (!e.target.closest(".pet-menu")) love(); });
			home.addEventListener("dblclick", (e) => { if (!e.target.closest(".pet-menu")) show(); });
			document.body.append(home);
		}
		const s = stats(c);
		home.classList.toggle("start", c.side === "start");
		home.style.setProperty("--pet-scale", String(0.8 + Math.min(s.level, 15) * 0.035));
		const use3d = want3d(c) && can3d();
		const kindMood = c.kind + s.mood + s.level + (use3d ? "3d" : "") + I18n.lang;
		if (home.dataset.k !== kindMood) {
			home.dataset.k = kindMood;
			// the body stays the same element, so a 3D pet keeps its picture while its look changes
			const body = home.querySelector(".pet-body") || el("div", { class: "pet-body", role: "button" });
			body.title = `${petName(c)} · ${t("petLevel", { n: num(s.level) })}`;
			body.setAttribute("aria-label", petName(c));
			home.replaceChildren(
				el("div", { class: "pet-bubble", hidden: true }),
				body,
				el("div", { class: "pet-menu" },
					el("button", { type: "button", class: "icon-btn small", title: t("petFeed"), onclick: feed }, FOOD[c.kind]),
					el("button", { type: "button", class: "icon-btn small", title: t("petPet"), onclick: love }, "🤚"),
					el("button", { type: "button", class: "icon-btn small", title: t("petTrick"), onclick: show }, "🎪"),
					el("button", { type: "button", class: "icon-btn small", title: t("petManage"), onclick: () => openDialog() }, "⚙")));
			if (use3d && !inst3d) inst3d = Pet3D.mount(body, { kind: c.kind, mood: s.mood, level: s.level, face: faceIn() });
			if (!use3d && inst3d) { inst3d.dispose(); inst3d = null; }
			body.classList.toggle("is3d", !!inst3d);
			body.querySelectorAll(".pet-svg, .pet-zz").forEach((x) => x.remove());
			if (inst3d) {
				inst3d.set({ kind: c.kind, mood: s.mood, level: s.level });
				if (s.mood === "sleep") body.append(el("span", { class: "pet-zz" }, "z"), el("span", { class: "pet-zz two" }, "z"));
			} else body.insertAdjacentHTML("afterbegin", svg(c.kind, s.mood, s.level));
		}
		const face = faceIn();
		home.dataset.face = face;
		inst3d?.setFace?.(face);
		if (s.level > lastLevel && lastLevel) levelUp(s.level);
		lastLevel = s.level;
		H.setMax("petLevel", s.level);
	}
	/** Which way to look so the pet faces the middle of the page: 1 right, -1 left. */
	function faceIn() {
		const r = home?.getBoundingClientRect();
		return r && r.width ? (r.left + r.width / 2 < innerWidth / 2 ? 1 : -1) : document.dir === "rtl" ? -1 : 1;
	}
	function say(text, ms = 4200) {
		if (!home) return;
		const b = home.querySelector(".pet-bubble");
		b.textContent = text; b.hidden = false;
		b.classList.remove("in"); void b.offsetWidth; b.classList.add("in");
		clearTimeout(bubbleT);
		bubbleT = setTimeout(() => (b.hidden = true), ms);
	}
	function hop() {
		if (inst3d) return inst3d.trick("hop");
		const b = home?.querySelector(".pet-body");
		if (!b) return;
		b.classList.remove("hop"); void b.offsetWidth; b.classList.add("hop");
	}
	/** The pet's voice, when sounds are on (only after the person does something, never on its own). */
	function voice(what) {
		const c = cfg();
		if (c.sound === false) return;
		PetFx.sound(what || c.kind, stats(c).mood);
	}
	/** A trick of the pet's own kind, with its voice. */
	function show(name) {
		const c = cfg(), b = home?.querySelector(".pet-body");
		if (!b) return;
		stopWalk();
		if (inst3d) inst3d.trick(typeof name === "string" ? name : "");
		else PetFx.trick(b, c.kind, typeof name === "string" ? name : "");
		voice();
	}
	function hearts() {
		const r = home?.querySelector(".pet-body")?.getBoundingClientRect();
		if (!r) return;
		for (let i = 0; i < 5; i++) {
			const h = el("span", { class: "pet-heart" }, "❤");
			h.style.left = r.left + r.width * (0.25 + Math.random() * 0.5) + "px"; h.style.top = r.top + 10 + "px";
			h.style.animationDelay = i * 0.12 + "s";
			document.body.append(h);
			setTimeout(() => h.remove(), 1600);
		}
	}
	function love() {
		save({ petted: Date.now() });
		hop(); hearts();
		const c = cfg();
		voice(c.kind === "cat" ? "purr" : c.kind);
		say(stats(c).hungry ? t("petHungry", { food: FOOD[c.kind] }) : t(["petLove1", "petLove2", "petLove3"][Math.floor(Math.random() * 3)]));
		setTimeout(place, 60);
	}
	function feed() {
		const c = cfg();
		const fresh = Date.now() - (c.fed || 0) > 2 * HOUR;
		save({ fed: Date.now(), treats: (c.treats || 0) + (fresh ? 1 : 0) });
		if (fresh) H.bump("petFeeds");
		if (inst3d) inst3d.trick("eat"); else hop();
		voice("munch");
		if (fresh) setTimeout(() => voice(), 800);
		const r = home?.querySelector(".pet-body")?.getBoundingClientRect();
		if (r) {
			const f = el("span", { class: "pet-food" }, FOOD[c.kind]);
			f.style.left = r.left + r.width / 2 + "px"; f.style.top = r.top + "px";
			document.body.append(f);
			setTimeout(() => f.remove(), 1100);
		}
		say(fresh ? t("petThanks") : t("petFull"));
		setTimeout(place, 60);
		dialogRefresh();
	}
	function levelUp(n) {
		setTimeout(() => show("flip"), 50);
		voice("chime");
		say(t("petGrew", { n: num(n) }), 6000);
		const r = home?.querySelector(".pet-body")?.getBoundingClientRect();
		if (r) Fx.confetti({ x: r.left + r.width / 2, y: r.top, count: 70, power: 420, colors: "party" });
	}
	/** React when something good happens: a task done, a habit checked, a focus session or a journal entry. */
	function react() {
		const c = cfg();
		if (!c.on) return;
		const k = counts(c.since);
		if (seen) {
			const msg = k.tasks > seen.tasks ? "petTask" : k.habits > seen.habits ? "petHabit" : k.focus > seen.focus ? "petFocus" : k.journal > seen.journal ? "petJournal" : "";
			if (msg) { show(); say(t(msg)); }
		}
		seen = k;
	}
	function greet() {
		const c = cfg();
		if (!c.on || !home) return;
		const s = stats(c);
		const last = Math.max(c.fed || 0, c.petted || 0);
		const msg = s.mood === "sleep" ? t("petSleepy") : s.hungry ? t("petHungry", { food: FOOD[c.kind] }) : Date.now() - last > 48 * HOUR ? t("petMiss") : t("petHi", { name: setting("name", "") || "" }).replace(/\s+!/, "!");
		setTimeout(() => say(msg), 1800);
	}

	/* ---------- a life of its own: looks at the pointer, walks about, does tricks now and then ---------- */
	const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
	let walkT = 0;
	function walk() {
		if (!home || still()) return;
		const r = home.getBoundingClientRect();
		const toCenter = r.left + r.width / 2 < innerWidth / 2 ? 1 : -1;
		const dist = Math.min(260, innerWidth * 0.18);
		home.style.setProperty("--walk", toCenter * dist + "px");
		home.classList.remove("walking"); void home.offsetWidth; home.classList.add("walking");
		inst3d?.walk(toCenter, 7);
		clearTimeout(walkT);
		walkT = setTimeout(stopWalk, 7000);
	}
	function stopWalk() { clearTimeout(walkT); home?.classList.remove("walking"); inst3d?.stopWalk(); }
	function idle() {
		const c = cfg();
		if (!c.on || !home || document.hidden || home.matches(":hover") || still() || document.querySelector("dialog[open]")) return;
		if (stats(c).mood === "sleep") return;
		const r = Math.random();
		if (r < 0.35) walk();
		else if (r < 0.75) { if (inst3d) inst3d.trick(); else PetFx.trick(home.querySelector(".pet-body"), c.kind); }
	}
	(function loop() { setTimeout(() => { idle(); loop(); }, 14000 + Math.random() * 16000); })();
	let lookRaf = 0, lastX = 0, lastY = 0;
	document.addEventListener("pointermove", (e) => {
		lastX = e.clientX; lastY = e.clientY;
		if (lookRaf || !home) return;
		lookRaf = requestAnimationFrame(() => {
			lookRaf = 0;
			if (inst3d || bigInst) for (const [i, n] of [[inst3d, home?.querySelector(".pet-body")], [bigInst, bigHost]]) {
				const b = i && n?.getBoundingClientRect();
				if (b && b.width) i.lookAt((lastX - (b.left + b.width / 2)) / 320, (lastY - (b.top + b.height * 0.35)) / 260);
			}
			const g = home?.querySelector(".pet-look"), svgEl = home?.querySelector(".pet-svg");
			if (!g || !svgEl) return;
			const b = svgEl.getBoundingClientRect();
			const cx = b.left + b.width / 2, cy = b.top + b.height * 0.4;
			const dx = lastX - cx, dy = lastY - cy, d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / 260);
			g.style.transform = `translate(${((dx / d) * 2.6 * k).toFixed(2)}px, ${((dy / d) * 2.2 * k).toFixed(2)}px)`;
		});
	}, { passive: true });

	/* ---------- adopt and manage ---------- */
	let dlg, pick = null;
	function openDialog() {
		if (!dlg) {
			dlg = el("dialog", { id: "petDialog", class: "dialog pet-dlg" });
			document.body.append(dlg);
		}
		pick = null;
		renderDialog();
		if (!dlg.open) dlg.showModal();
	}
	function dialogRefresh() { if (dlg?.open) renderDialog(); }
	function renderDialog() {
		const c = cfg(), on = c.on;
		const kind = pick || c.kind;
		const s = stats(c);
		const name = el("input", { type: "text", maxlength: "24", value: c.name && kind === c.kind ? c.name : "", placeholder: t("petN_" + kind) });
		const kinds = el("div", { class: "pet-kinds", role: "radiogroup" }, ...KINDS.map((k) => {
			const b = el("button", { type: "button", role: "radio", "aria-checked": String(k === kind), class: "pet-kind" + (k === kind ? " on" : ""), onclick: () => { pick = k; renderDialog(); } });
			b.innerHTML = svg(k, "happy", on && k === c.kind ? s.level : 1);
			b.append(el("span", {}, t("petK_" + k)));
			return b;
		}));
		const snd = el("input", { type: "checkbox", checked: c.sound !== false });
		const look3d = el("input", { type: "checkbox", checked: c.look !== "flat" });
		// the moves of the chosen animal, to try one by one (3D only)
		const moves = on && inst3d && kind === c.kind ? el("div", { class: "pet-moves" }, el("strong", {}, t("petMoves")),
			el("div", { class: "fun-row", style: "gap:6px" }, ...Pet3D.MOVES[c.kind].map((m) => el("button", { type: "button", class: "chip", onclick: () => { dlg.close(); setTimeout(() => show(m), 250); } }, t("petMv_" + m))))) : "";
		const side = el("select", {}, el("option", { value: "start" }, t("petSideStart")), el("option", { value: "end" }, t("petSideEnd")));
		side.value = c.side;
		const body = el("div", { class: "dialog-body" },
			el("div", { class: "fun-row", style: "align-items:center;gap:8px" }, el("h3", { class: "grow" }, "🐾 " + t(on ? "petManage" : "petAdoptTitle")),
				el("button", { type: "button", class: "icon-btn", "aria-label": t("close"), onclick: () => dlg.close() }, "✕")),
			on ? meter(c, s) : el("p", { class: "muted", style: "margin:0;line-height:1.8" }, t("petIntro")),
			el("strong", {}, t("petChoose")), kinds,
			el("div", { class: "pet-fields" }, el("label", {}, t("petName"), name), el("label", {}, t("petSide"), side)),
			el("div", { class: "fun-row", style: "gap:16px" }, el("label", { class: "g-free" }, snd, " 🔊 " + t("petSound")),
				can3d() || !window.Pet3D ? el("label", { class: "g-free" }, look3d, " 🧊 " + t("petLook3d")) : ""),
			moves,
			el("p", { class: "muted small", style: "margin:0" }, t("petHow")),
			el("div", { class: "dialog-actions" },
				on ? el("button", { type: "button", class: "btn btn-ghost", onclick: () => { save({ on: false }); place(); dlg.close(); H.toast(t("petBye", { name: petName(c) })); card?.rebuild(); } }, t("petOff")) : el("span"),
				el("span", { class: "grow" }),
				el("button", { type: "button", class: "btn", onclick: () => {
					const nc = { ...cfg(), on: true, kind, name: name.value.trim(), side: side.value, sound: snd.checked, look: look3d.checked ? "3d" : "flat" };
					// Growth counts from the first adoption and stays when the pet is changed or turned off and on.
					if (!c.since) nc.since = Date.now();
					Store.setSetting("pet", nc);
					markAsked();
					dlg.close();
					seen = null; lastLevel = 0;
					setTimeout(() => { place(); react(); if (!on) { hop(); say(t("petHello", { name: petName(nc) }), 6000); const r = home?.getBoundingClientRect(); r && Fx.confetti({ x: r.left + r.width / 2, y: r.top, count: 60, power: 380 }); } card?.rebuild(); }, 80);
				} }, on ? t("save") : "🐾 " + t("petAdopt"))));
		dlg.replaceChildren(body);
	}
	function meter(c, s) {
		const pct = Math.round(((s.xp - s.from) / Math.max(1, s.to - s.from)) * 100);
		return el("div", { class: "pet-meter" },
			el("div", { class: "pet-meter-row" }, el("span", {}, "⭐ " + t("petLevel", { n: num(s.level) })), el("span", { class: "bar" }, el("i", { style: `width:${pct}%` })), el("small", { class: "muted" }, `${num(s.xp)} / ${num(s.to)}`)),
			el("div", { class: "pet-meter-row" }, el("span", {}, (s.joy >= 75 ? "😊 " : s.joy >= 45 ? "🙂 " : "🥺 ") + t("petJoy")), el("span", { class: "bar joy" }, el("i", { style: `width:${s.joy}%` })), el("small", { class: "muted" }, num(s.joy) + (I18n.lang === "fa" ? "٪" : "%"))),
			el("small", { class: "muted" }, t("petFrom", { t: num(s.k.tasks), h: num(s.k.habits), f: num(s.k.focus), j: num(s.k.journal) })));
	}

	/* ---------- invitation, asked once ---------- */
	function asked() {
		try { if (localStorage.getItem("rubi_pet_asked")) return true; } catch {}
		return !!setting("petAsked", false) || cfg().on || cfg().since;
	}
	function markAsked() {
		try { localStorage.setItem("rubi_pet_asked", "1"); } catch {}
		Store.setSetting("petAsked", true);
	}
	function invite() {
		if (asked() || document.querySelector("dialog[open]") || document.getElementById("celebrate") || H.tourOpen?.() || document.querySelector(".care-card.pet-ask")) return false;
		const row = el("div", { class: "pet-ask-row" }, ...["cat", "dog", "parrot"].map((k) => { const s = el("span"); s.innerHTML = svg(k, "happy"); return s; }));
		const card = el("div", { class: "care-card pet-ask", role: "dialog", "aria-label": t("petAskTitle") },
			el("div", { class: "care-body grow" }, row, el("strong", {}, t("petAskTitle")), el("p", {}, t("petAskMsg")),
				el("div", { class: "care-actions" },
					el("button", { type: "button", class: "btn small", onclick: () => { markAsked(); card.remove(); openDialog(); } }, "🐾 " + t("petAskYes")),
					el("button", { type: "button", class: "btn btn-ghost small", onclick: () => { markAsked(); card.remove(); H.toast(t("petAskLater")); } }, t("petAskNo")))),
			el("button", { type: "button", class: "care-x", "aria-label": t("close"), onclick: () => card.remove() }, "✕"));
		$("careStack").append(card);
		requestAnimationFrame(() => card.classList.add("in"));
		return true;
	}

	/* ---------- the fun page card ---------- */
	let card, bigHost = null, bigInst = null;
	function cardBody() {
		const c = cfg();
		if (!c.on) {
			if (bigInst) { bigInst.dispose(); bigInst = null; bigHost = null; }
			const row = el("div", { class: "pet-ask-row big" }, ...["cat", "dog", "parrot", "rabbit"].map((k) => { const s = el("span"); s.innerHTML = svg(k, "happy"); return s; }));
			return el("div", { class: "fun-pet" }, row, el("p", { class: "muted", style: "margin:0;line-height:1.8" }, t("petIntro")),
				el("button", { type: "button", class: "btn", onclick: openDialog }, "🐾 " + t("petAdopt")));
		}
		const s = stats(c);
		let pic;
		if (want3d(c) && can3d()) {
			// one 3D picture for the card, kept across redraws (a page can only hold a few WebGL pictures)
			bigHost ||= el("div", { class: "pet-big is3d", onclick: () => { love(); bigInst?.trick("hop"); } });
			bigHost.title = t("petPet");
			bigInst ||= Pet3D.mount(bigHost, { kind: c.kind, mood: s.mood, level: s.level });
			bigInst?.set({ kind: c.kind, mood: s.mood, level: s.level });
		} else if (bigInst) { bigInst.dispose(); bigInst = null; bigHost = null; }
		if (bigInst) pic = bigHost;
		else { pic = el("div", { class: "pet-big", onclick: love, title: t("petPet") }); pic.innerHTML = svg(c.kind, s.mood, s.level); }
		return el("div", { class: "fun-pet on" },
			el("div", { class: "fun-row", style: "gap:14px;align-items:center" }, pic,
				el("div", { class: "grow" }, el("strong", { class: "pet-title" }, petName(c)), el("small", { class: "muted", style: "display:block" }, t("petK_" + c.kind) + " · " + t("petMood_" + s.mood)), meter(c, s))),
			el("div", { class: "fun-row", style: "gap:8px" },
				el("button", { type: "button", class: "btn small", onclick: () => { feed(); card.rebuild(); } }, FOOD[c.kind] + " " + t("petFeed")),
				el("button", { type: "button", class: "btn small", onclick: () => { love(); card.rebuild(); } }, "🤚 " + t("petPet")),
				el("button", { type: "button", class: "btn small", onclick: (e) => { const b = e.target.closest(".fun-pet").querySelector(".pet-big"); if (bigInst) bigInst.trick(); else PetFx.trick(b, cfg().kind); voice(); } }, "🎪 " + t("petTrick")),
				el("button", { type: "button", class: "btn btn-ghost small", onclick: openDialog }, "⚙ " + t("petManage"))));
	}
	function buildCard() {
		let body = cardBody();
		const c = H.funCard("pet", { icon: "🐾", title: "petTitle", order: 45, body });
		card = { el: c, rebuild() { const nb = cardBody(); body.replaceWith(nb); body = nb; } };
	}

	buildCard();
	H.onRefresh(() => { place(); react(); card.rebuild(); dialogRefresh(); });
	if (hasLocal()) {
		chrome.storage.local.get("kamyar_pomo_log").then((r) => { focusLog = r.kamyar_pomo_log || {}; place(); react(); card.rebuild(); greet(); });
		chrome.storage.onChanged.addListener((ch, area) => {
			if (area === "local" && ch.kamyar_pomo_log) { focusLog = ch.kamyar_pomo_log.newValue || {}; place(); react(); card.rebuild(); }
		});
	} else { place(); react(); }
	setInterval(place, 5 * 60000);
	// Ask once, a little after the page settles, and never on the very first visit (setup and the tour come first).
	setTimeout(function tryAsk() {
		if (asked()) return;
		try { if (!localStorage.getItem("kamyar_setup_done")) return; } catch { return; }
		if (!invite()) setTimeout(tryAsk, 20000);
	}, 9000);
	H.openPet = openDialog;
	window.Pet = { svg, stats, invite, openDialog, place, KINDS, say, feed, love, show, walk, get is3d() { return !!inst3d; } };
})();
