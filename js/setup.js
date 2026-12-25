/* First-run setup: a few friendly questions before the tour. Language and search engine; bringing data in
 * (Google account / Drive, Dastyar, a backup file); name and birthday; city; look (colour mode, main colour,
 * font, page size); background (ready-made pictures, colours, Bing's picture of the day, your own pictures and
 * a rotating set); calendar (main calendar, week start, occasions, Google Calendar); which boxes, side-bar
 * buttons and helpers to show; the site flag.
 * Every answer is saved as soon as it is given (the same settings the Settings window uses), and everything
 * can be changed later in Settings. Shown once (kamyar_setup_done); installs that already finished the tour skip it. */
(function () {
	"use strict";
	const { $, el, setting } = H;
	const ls = (k, v) => { try { return v === undefined ? localStorage.getItem(k) : localStorage.setItem(k, v); } catch { return null; } };
	const LANGS = [["fa", "فارسی"], ["en", "English"], ["fr", "Français"], ["de", "Deutsch"]];
	const STEPS = ["welcome", "data", "you", "city", "look", "background", "calendar", "boxes", "flag", "done"];
	// Steps that only show choices (no typing) are drawn again when a setting changes.
	const LIVE = new Set(["welcome", "look", "background", "calendar"]);
	let i = 0;

	const head = (title, text) => [el("h2", { class: "setup-h" }, t(title)), text ? el("p", { class: "muted setup-p" }, t(text)) : null];
	const option = (ic, title, text, btn) => el("div", { class: "setup-opt" }, el("span", { class: "setup-ic" }, ic), el("div", { class: "grow" }, el("strong", {}, t(title)), el("p", { class: "muted small" }, t(text))), btn);
	const chips = (list, cur, pick) => el("div", { class: "setup-langs" }, ...list.map(([id, label]) =>
		el("button", { type: "button", class: "setup-chip" + (String(cur) === String(id) ? " on" : ""), "aria-pressed": String(String(cur) === String(id)), onclick: () => pick(id) }, label)));
	const pct = (v) => H.num(Math.round(v)) + (I18n.lang === "fa" ? "٪" : "%");
	function slider(label, value, max, input, change) {
		const out = el("output", { class: "small muted" }, pct(value));
		const r = el("input", { type: "range", min: 0, max, step: 5, value, oninput: (e) => { input(Number(e.target.value)); out.textContent = pct(e.target.value); }, onchange: change || null });
		return el("label", { class: "range-row setup-range" }, el("span", {}, t(label)), r, out);
	}
	// The ✓ corner that puts a picture into the rotating set, as in Settings › Background.
	function wallTile(id, src, active, set, round) {
		const inSet = set.includes(id);
		return el("div", { class: "setup-wt" + (round ? " round" : "") },
			el("button", { type: "button", class: "setup-wall" + (id === active ? " on" : ""), "aria-pressed": String(id === active), title: t("useWallpaper"), onclick: () => useWall(id) }, el("img", { src, alt: "", loading: "lazy" })),
			round ? null : el("button", { type: "button", class: "wall-set" + (inSet ? " on" : ""), "aria-pressed": String(inSet), title: t("slideToggle"), "aria-label": t("slideToggle"), onclick: () => toggleSet(id) }, "✓"));
	}
	async function useWall(id) {
		if (id) {
			if (!(await Themes.useWall(id))) H.toast(t("wallTooBig"));
			if (Themes.SHARED.test(id) && id !== "bing") Store.setSetting("wallBuiltin", id);
		} else {
			// Same as "No wallpaper" in Settings: the set and the rotation go too.
			Themes.setWallpaper(null);
			ls("hamyar_wall_id", "");
			Themes.setWallSet([]);
			Themes.rotation("off");
			Store.setSetting("wallBuiltin", "");
		}
		draw();
	}
	async function toggleSet(id) {
		const was = Themes.wallSet();
		const s = Themes.toggleInSet(id, !was.includes(id));
		if (s.length && Themes.rotation() === "off") Themes.rotation("tab");
		if (!s.length) Themes.rotation("off");
		if (s.length === 1 && !was.length && Themes.activeWall() !== id) await Themes.useWall(id);
		draw();
	}

	const view = {
		welcome() {
			return [
				el("img", { class: "setup-logo", src: "icons/icon-128.png", alt: "" }),
				...head("setupHi", "setupHiText"),
				chips(LANGS, I18n.lang, (code) => Store.setSetting("lang", code)),
				el("h4", {}, t("searchEngine")),
				chips(Object.entries(H.ENGINES).map(([id, e]) => [id, e[0]]), setting("engine", "google"), (id) => Store.setSetting("engine", id))
			];
		},
		data() {
			const msg = el("p", { class: "setup-msg small", role: "status" });
			const cs = window.ChromeSync ? ChromeSync.status : {};
			const out = [...head("setupDataT", "setupDataText")];
			out.push(option("🔄", "setupChromeT", cs.email ? t("setupChromeOn", { email: cs.email }) : "setupChromeOff", null));
			if (H.oauthReady && H.oauthReady()) {
				const b = el("button", { type: "button", class: "btn", onclick: async () => {
					b.disabled = true;
					msg.textContent = t("setupWorking");
					try {
						await H.driveConnect();
						msg.textContent = t("setupDriveOk", { n: Object.values(Store.get().items).filter((x) => !x.deleted).length });
						b.textContent = "✓";
					} catch (e) {
						msg.textContent = H.oauthError ? H.oauthError(e) : String(e);
						b.disabled = false;
					}
				} }, t("connectDrive"));
				out.push(option("☁️", "setupDriveT", "setupDriveText", b));
			}
			out.push(option("📥", "setupDastyarT", "setupDastyarText", el("button", { type: "button", class: "btn btn-ghost", onclick: () => $("dastyarBtn").click() }, t("fromDastyarBtn"))));
			out.push(option("🗂️", "setupBackupT", "setupBackupText", el("button", { type: "button", class: "btn btn-ghost", onclick: () => $("importInput").click() }, t("importFile"))));
			out.push(msg, el("p", { class: "muted small" }, t("setupDataFresh")));
			return out;
		},
		you() {
			return [
				...head("setupYouT", "setupYouText"),
				el("div", { class: "fld" }, el("span", {}, t("avChoose")), H.avatarPicker(true)),
				el("label", { class: "fld" }, el("span", {}, t("setupName")), el("input", { type: "text", maxlength: 40, value: setting("name", ""), placeholder: t("setupNamePh"), oninput: (e) => Store.setSetting("name", e.target.value.trim()) })),
				el("div", { class: "fld" }, el("span", {}, t("setupBirthday")), H.bdayPicker()),
				el("p", { class: "muted small" }, t("setupYouNote"))
			];
		},
		city() {
			const list = el("ul", { class: "setup-cities" });
			const input = el("input", { type: "text", placeholder: t("cityPh"), value: (setting("city") || {}).name || "" });
			const now = el("p", { class: "setup-msg small" }, setting("city") ? "✓ " + setting("city").name : "");
			const form = el("form", { class: "setup-row", onsubmit: async (e) => {
				e.preventDefault();
				const q = input.value.trim();
				if (!q) return;
				list.replaceChildren(el("li", { class: "muted small" }, t("searching")));
				try {
					const r = await (await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=${I18n.lang}&format=json`)).json();
					const res = r.results || [];
					if (!res.length) return list.replaceChildren(el("li", { class: "muted small" }, t("cityNotFound")));
					list.replaceChildren(...res.map((p) => el("li", {}, el("button", { type: "button", class: "setup-chip", onclick: () => {
						Store.setSetting("city", { name: p.name, lat: +p.latitude.toFixed(3), lon: +p.longitude.toFixed(3), tz: p.timezone || null });
						list.replaceChildren();
						now.textContent = "✓ " + p.name;
					} }, [p.name, p.admin1, p.country].filter(Boolean).join("، ")))));
				} catch {
					list.replaceChildren(el("li", { class: "error small" }, t("searchFail")));
				}
			} }, input, el("button", { type: "submit", class: "btn" }, t("search")));
			return [...head("setupCityT", "setupCityText"), form, now, list];
		},
		look() {
			const { MODES, ACCENTS, LATIN, SAMPLE, SCALES, fontLabel } = H.lookParts;
			const cur = setting("theme", "dark"), acc = (setting("accent", "") || "").toLowerCase(), font = setting("font", "vazir"), scale = UiScale.get();
			return [
				...head("setupLookT", "setupLookText"),
				el("h4", {}, t("colorTheme")),
				el("div", { class: "circle-row" }, ...MODES.map(([id, cls]) => el("button", { type: "button", class: "circle-opt", "aria-pressed": String(cur === id), onclick: () => Store.setSetting("theme", id) },
					el("span", { class: "circle " + cls }, cur === id ? "✓" : ""), el("small", {}, Themes.byId[id].names[I18n.lang] || Themes.byId[id].names.en)))),
				el("h4", {}, t("primaryColor")),
				el("div", { class: "circle-row" }, ...ACCENTS.map(([hex, name]) => el("button", { type: "button", class: "circle-opt", "aria-pressed": String(acc === hex), title: t("c_" + name), onclick: () => Store.setSetting("accent", hex) },
					el("span", { class: "circle", style: `background:${hex}` }, acc === hex ? "✓" : ""), el("small", {}, t("c_" + name))))),
				el("h4", {}, t("font")),
				el("div", { class: "font-grid setup-fonts" }, ...Themes.FONT_LIST.map(([id, fam, name]) =>
					el("button", { type: "button", class: "font-card" + (font === id ? " on" : ""), "aria-pressed": String(font === id), onclick: () => Store.setSetting("font", id) },
						el("span", { class: "fc-sample", style: `font-family:${fam}`, dir: LATIN.has(id) ? "ltr" : null }, LATIN.has(id) ? SAMPLE[id] || "Rubi · Aa Bb 123" : t("fontSample")), el("small", {}, fontLabel(id, name))))),
				el("h4", {}, t("uiScale")),
				el("p", { class: "muted small" }, t("setupScaleHint")),
				el("div", { class: "scale-row" }, ...SCALES.map((v) => el("button", { type: "button", class: "chip-s scale-chip" + (scale === v ? " on" : ""), onclick: () => { UiScale.set(v); draw(); } },
					v === "auto" ? t("uiScaleAuto", { n: pct(UiScale.auto() * 100) }) : pct(parseFloat(v) * 100))))
			];
		},
		background() {
			const active = Themes.hasWall() ? Themes.activeWall() : null;
			const set = Themes.wallSet();
			const bing = el("div", { class: "setup-walls" });
			// Today's Bing picture once allowed; otherwise a button that asks for bing.com.
			Themes.bingAllowed().then(async (ok) => {
				const rec = ok ? await Themes.getBing() : null;
				bing.replaceChildren(rec ? wallTile("bing", rec.data, active, set) : el("button", { type: "button", class: "setup-wall bing-add", onclick: async () => {
					if (!(await Themes.bingAsk())) return H.toast(t("needPermission"));
					if (!(await Themes.bingRefresh(true).catch(() => null))) return H.toast(t("bingFailed"));
					useWall("bing");
				} }, "🌄 ", t("bingOn")));
			});
			const own = el("div", { class: "setup-walls" });
			const add = el("input", { type: "file", accept: "image/*", multiple: true, hidden: true, onchange: async (e) => {
				const files = [...e.target.files];
				e.target.value = "";
				let first = null;
				for (const f of files) {
					try { first ||= await Themes.addWall(await Themes.readWallpaper(f)); } catch { H.toast(t("wallBad")); }
				}
				if (first) await useWall(first);
			} });
			// The "add" button is there at once; saved pictures join it as soon as they are read.
			const addBtn = el("button", { type: "button", class: "setup-wall wall-add", onclick: () => add.click() }, "+ ", t("addPictures"));
			own.replaceChildren(addBtn, add);
			Themes.walls().catch(() => []).then((list) => own.prepend(...list.map((w) => wallTile(w.id, w.data, active, set))));
			const [a, h] = Themes.boxAlpha();
			const hasBg = Themes.hasWall() || Themes.hasVideo();
			return [
				...head("setupBgT", "setupBgText"),
				el("h4", {}, t("bingTitle")), bing,
				el("h4", {}, t("builtinWalls")),
				el("div", { class: "setup-walls" },
					el("button", { type: "button", class: "setup-wall none" + (!active ? " on" : ""), onclick: () => useWall(null) }, t("setupNoWall")),
					...Themes.BUILTIN.map((w) => wallTile(w.id, w.thumb, active, set))),
				el("h4", {}, t("colorWalls")),
				el("div", { class: "setup-walls colors" }, ...Themes.colors().map((w) => wallTile(w.id, w.thumb, active, set, true))),
				el("h4", {}, t("wallpaper")), own,
				el("div", { class: "set-card slide-card" },
					el("strong", {}, "🔁 " + t("slideTitle")),
					el("p", { class: "muted small" }, set.length ? t("setupBgSet", { n: H.num(set.length) }) : t("slideHint")),
					el("div", { class: "row wrap" },
						el("label", { class: "rot-row" }, el("span", {}, t("wallRotate")),
							el("select", { onchange: (e) => Themes.rotation(e.target.value) }, ...["off", "tab", "h1", "h4", "h12", "d1"].map((v) =>
								el("option", { value: v, selected: Themes.rotation() === v }, t("rot" + v[0].toUpperCase() + v.slice(1)))))),
						el("label", { class: "rot-row" }, el("span", {}, t("slideOrder")),
							el("select", { onchange: (e) => Themes.order(e.target.value) }, ...[["seq", "slideSeq"], ["rand", "slideRand"]].map(([v, k]) => el("option", { value: v, selected: Themes.order() === v }, t(k))))))),
				hasBg ? slider("wallDim", Themes.dim(), 80, (v) => Themes.setDim(v)) : null,
				el("h4", {}, t("boxAlphaTitle")),
				el("p", { class: "muted small" }, t(hasBg ? "boxAlphaHint" : "boxAlphaNoWall")),
				slider("boxAlphaIdle", a, 100, (v) => Themes.setBoxAlpha(v, null), () => Store.setSetting("boxAlpha", Themes.boxAlpha())),
				slider("boxAlphaHover", h, 100, (v) => Themes.setBoxAlpha(null, v), () => Store.setSetting("boxAlpha", Themes.boxAlpha())),
				el("p", { class: "muted small" }, t("setupLookNote"))
			];
		},
		calendar() {
			const main = H.calOrder()[0];
			const tog = (ic, label, on, change) => el("label", { class: "tog-card" }, el("span", { class: "tc-ic" }, ic), el("span", { class: "grow" }, el("strong", {}, t(label))),
				el("input", { type: "checkbox", class: "switch", checked: on, onchange: (e) => change(e.target.checked) }));
			const msg = el("p", { class: "setup-msg small", role: "status" });
			const cals = el("ul", { class: "ical-list" });
			const drawCals = () => window.GCal && GCal.icalUrls().then((urls) => cals.replaceChildren(...urls.map((u, n) => el("li", {}, el("span", { class: "grow" }, "📅 " + GCal.icalName(u, n))))));
			drawCals();
			const url = el("input", { type: "url", class: "grow", dir: "ltr", autocomplete: "off", spellcheck: "false", placeholder: "https://calendar.google.com/calendar/ical/…/basic.ics", title: t("icalLabel") });
			const addBtn = el("button", { type: "button", class: "btn", onclick: async () => {
				addBtn.disabled = true;
				msg.textContent = t("searching");
				const r = await GCal.addIcal(url.value);
				msg.textContent = r.msg;
				if (r.ok) url.value = "";
				addBtn.disabled = false;
				drawCals();
			} }, t("icalAdd"));
			return [
				...head("setupCalT", "setupCalText"),
				el("h4", {}, t("mainCalendar")),
				chips([["persian", t("calPersian")], ["gregory", t("calGregory")], ["islamic-umalqura", t("calIslamic")]], main, (c) => Store.setSetting("calendar", c)),
				el("h4", {}, t("weekStart")),
				chips([["", t("wsAuto")], ["6", t("wsSat")], ["0", t("wsSun")], ["1", t("wsMon")]], setting("weekStart", ""), (v) => Store.setSetting("weekStart", v)),
				tog("🇮🇷", "iranHolidays", setting("iranHolidays", true), (on) => Store.setSetting("iranHolidays", on)),
				tog("🌍", "worldDaysLabel", setting("worldDays", true), (on) => Store.setSetting("worldDays", on)),
				tog("🎉", "seasonal", setting("seasonal", true) !== false, (on) => Store.setSetting("seasonal", on)),
				window.GCal ? el("div", { class: "set-card" },
					el("strong", {}, "📆 " + t("setupGcalT")),
					el("p", { class: "muted small" }, t("setupGcalText")),
					cals,
					el("div", { class: "row" }, url, addBtn), msg,
					el("details", { class: "small muted" }, el("summary", {}, t("icalHowTitle")), el("p", {}, t("icalHow")))) : null
			];
		},
		boxes() {
			const { ICON, RAIL, sw, featOn, setFeat, setWidget } = H.manageParts;
			const care = () => setting("care", {}) || {};
			const salat = () => setting("salat", {}) || {};
			return [
				...head("setupBoxesT", "setupBoxesText"),
				el("div", { class: "manage-grid setup-grid" }, ...H.WIDGETS.map((w) => sw(ICON[w] || "▫️", H.widgetLabel[w], H.widgetOn(w), (on) => setWidget(w, on)))),
				el("h4", {}, t("manageRail")),
				el("div", { class: "manage-grid setup-grid" }, ...RAIL.map((r) => sw(r.ic, r.label, featOn(r.k), (on) => setFeat(r.k, on)))),
				el("h4", {}, t("setupHelpers")),
				el("div", { class: "manage-grid setup-grid" },
					sw("💧", "careWater", care().water?.on !== false, (on) => Store.setSetting("care", { ...care(), water: { every: 60, ...(care().water || {}), on } })),
					sw("👀", "careEye", care().eye?.on !== false, (on) => Store.setSetting("care", { ...care(), eye: { every: 20, ...(care().eye || {}), on } })),
					sw("🕌", "salatRemind", !!salat().on, (on) => Store.setSetting("salat", { ...salat(), on })),
					sw("🧠", "smartBm", !!setting("smartBm", false), (on) => Store.setSetting("smartBm", on)),
					sw("🔔", "welcomeSound", !!(setting("welcomeSound", {}) || {}).on, (on) => { Store.setSetting("welcomeSound", { id: "crystal", vol: 0.6, when: "tab", ...(setting("welcomeSound", {}) || {}), on }); if (on) H.playWelcome(undefined, true); })),
				el("p", { class: "muted small" }, t("setupBoxesNote"))
			];
		},
		flag() {
			// Off unless the user says yes here (or later in Boxes and features).
			const on = !!setting("siteFlag", false);
			const pick = (v) => H.setSiteFlag(v).then(() => draw());
			return [
				el("div", { class: "flag-demo", "aria-hidden": "true" },
					...["ir", "de", "us"].map((c) => el("span", { class: "flag-demo-ic" }, el("img", { src: "icons/flag-demo-" + c + ".png", alt: "" })))),
				...head("siteFlagT", "siteFlagText"),
				el("div", { class: "setup-langs" },
					el("button", { type: "button", class: "setup-chip" + (on ? " on" : ""), onclick: () => pick(true) }, "✓ " + t("siteFlagYes")),
					el("button", { type: "button", class: "setup-chip" + (on ? "" : " on"), onclick: () => pick(false) }, t("siteFlagNo"))),
				el("p", { class: "muted small" }, t("siteFlagNote"), " ", el("a", { href: "https://db-ip.com", target: "_blank", rel: "noopener", dir: "ltr", style: "unicode-bidi:isolate;white-space:nowrap" }, "IP Geolocation by DB-IP"))
			];
		},
		done() {
			const name = setting("name", "");
			return [el("div", { class: "setup-party" }, "🎉"), el("h2", { class: "setup-h" }, name ? t("setupDoneName", { name }) : t("setupDoneT")), el("p", { class: "muted setup-p" }, t("setupDoneText"))];
		}
	};

	function stepLabel() {
		$("setupStep").textContent = t("tourStep", { n: H.num(i + 1), all: H.num(STEPS.length) });
	}
	function draw() {
		if ($("setup").hidden) return;
		const k = STEPS[i], body = $("setupBody"), top = body.dataset.step === k ? body.scrollTop : 0;
		body.replaceChildren(...view[k]().filter(Boolean));
		body.dataset.step = k;
		body.scrollTop = top;
		stepLabel();
		$("setupDots").replaceChildren(...STEPS.map((_, n) => el("span", { class: n === i ? "on" : "" })));
		$("setupPrev").hidden = i === 0;
		$("setupNext").textContent = t(k === "welcome" ? "setupStart" : k === "done" ? "setupTour" : "tourNext");
		$("setupSkip").textContent = t(k === "done" ? "setupNoTour" : "setupSkipAll");
	}
	function open() {
		document.querySelectorAll("dialog[open]").forEach((d) => d.close());
		H.showView?.("home");
		i = 0;
		$("setup").hidden = false;
		draw();
		$("setupNext").focus();
	}
	function finish(tour) {
		$("setup").hidden = true;
		ls("kamyar_setup_done", "1");
		if (tour) setTimeout(() => H.startTour?.(), 250);
		else ls("kamyar_tour_done", "1");
	}
	const go = (n) => { i = n; $("setupBody").dataset.step = ""; draw(); };
	$("setupNext").addEventListener("click", () => (i < STEPS.length - 1 ? go(i + 1) : finish(true)));
	$("setupPrev").addEventListener("click", () => i > 0 && go(i - 1));
	$("setupSkip").addEventListener("click", () => finish(STEPS[i] !== "done"));
	document.addEventListener("keydown", (e) => {
		if ($("setup").hidden || e.target.matches("input, textarea, select")) return;
		if (e.key === "Escape") { e.preventDefault(); finish(true); }
	}, true);
	// A backup opened from the data step: say how it went right there.
	addEventListener("rubi-imported", (e) => {
		const m = !$("setup").hidden && $("setupBody").querySelector(".setup-msg");
		if (m) m.textContent = e.detail;
	});

	// Redraw on changes made here (language, theme…) without losing what is being typed.
	H.onRefresh(() => {
		if ($("setup").hidden) return;
		// Not while a slider is dragged or something is typed.
		const a = document.activeElement;
		const busy = a && $("setupBody").contains(a) && a.matches("input[type=range], input[type=text], input[type=url]");
		if (LIVE.has(STEPS[i]) && !busy) draw();
		else stepLabel();
	});
	addEventListener("rubi-scale", () => STEPS[i] === "look" && draw());

	const pending = () => !ls("kamyar_setup_done");
	H.setupPending = pending;
	H.startSetup = open;
	H.setupStep = (k) => { const n = STEPS.indexOf(k); if (n >= 0) go(n); };
	(window.hamyarReady || Promise.resolve()).then(() => {
		// Installs from before this version that already saw the tour don't get asked.
		if (ls("kamyar_tour_done") && pending()) ls("kamyar_setup_done", "1");
		if (pending()) setTimeout(open, 300);
	});
})();
