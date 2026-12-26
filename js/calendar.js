/* Month calendar for the Persian, Gregorian and Islamic calendars (pick the main one in Settings).
 * Every day also shows its date in the second calendar; the info line shows all three.
 * Dates come from the browser's built-in calendars (Intl); nothing is downloaded.
 * Lunar holidays use the Umm al-Qura calendar and may differ by a day from Iran's official announcement. */
(function () {
	"use strict";
	const { $, el, num, setting } = H;
	const DAY = 86400000;
	const noon = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12);
	const addDays = (d, n) => noon(new Date(d.getTime() + n * DAY));
	const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
	const fmtCache = {};
	function parts(cal, d) {
		const f = (fmtCache[cal] ||= new Intl.DateTimeFormat(`en-US-u-ca-${cal}-nu-latn`, { year: "numeric", month: "numeric", day: "numeric" }));
		const o = {};
		for (const p of f.formatToParts(d)) if (p.type !== "literal" && p.type !== "era") o[p.type === "relatedYear" ? "year" : p.type] = parseInt(p.value, 10);
		return o;
	}

	/** Returns [{emoji, name, off, kind}] for a day, following the Iran / world occasion settings. */
	function occasions(d) {
		return Occasions.forDay(d, { iran: setting("iranHolidays", true), world: setting("worldDays", true), cats: setting("occCats", {}) || {} });
	}

	let mainCal = null;
	let shown = null;
	let selected = null;
	const firstOf = (d) => {
		let x = noon(d);
		while (parts(mainCal, x).day !== 1) x = addDays(x, -1);
		return x;
	};

	function weekendDays() {
		return setting("iranHolidays", true) ? [5] : [0, 6];
	}
	function weekStart() {
		const w = setting("weekStart", "");
		if (w !== "" && w != null) return Number(w);
		return setting("iranHolidays", true) ? 6 : 1; // Saturday or Monday
	}

	async function render() {
		const cal = H.calOrder()[0];
		if (cal !== mainCal) {
			mainCal = cal;
			shown = firstOf(new Date());
		}
		const second = H.calOrder()[1];
		const today = noon(new Date());
		const monthFmt = new Intl.DateTimeFormat(`${I18n.locale}-u-ca-${mainCal}`, { month: "long", year: "numeric" });
		const secondFmt = new Intl.DateTimeFormat(`${I18n.locale}-u-ca-${second}`, { month: "short" });
		const smallNum = new Intl.NumberFormat(I18n.locale);
		if (I18n.lang === "fa") {
			const p = {};
			for (const x of monthFmt.formatToParts(shown)) p[x.type] = x.value;
			$("calTitle").textContent = `${p.month} ${p.year || p.relatedYear || ""}`.trim();
		} else $("calTitle").textContent = monthFmt.format(shown);

		const wdFmt = new Intl.DateTimeFormat(I18n.locale, { weekday: "narrow" });
		const ws = weekStart();
		const weekend = weekendDays();
		const cells = [];
		for (let i = 0; i < 7; i++) {
			const dow = (ws + i) % 7;
			const ref = new Date(2024, 0, 7 + dow); // 2024-01-07 is a Sunday
			cells.push(el("span", { class: "cal-wd" + (weekend.includes(dow) ? " off" : "") }, wdFmt.format(ref)));
		}
		const lead = (shown.getDay() - ws + 7) % 7;
		for (let i = 0; i < lead; i++) cells.push(el("span", { class: "cal-blank" }));
		const month = parts(mainCal, shown).month;
		const days = [];
		for (let d = shown; parts(mainCal, d).month === month; d = addDays(d, 1)) days.push(d);
		for (const d of days) {
			const p = parts(mainCal, d);
			const occ = occasions(d);
			const sp = parts(second, d);
			const cls = ["cal-day"];
			if (weekend.includes(d.getDay()) || occ.some((o) => o.off)) cls.push("off");
			if (occ.length) cls.push("has-occ");
			if (key(d) === key(today)) cls.push("today");
			if (selected && key(d) === key(selected)) cls.push("sel");
			cells.push(
				el(
					"button",
					{ type: "button", class: cls.join(" "), "data-day": key(d), "aria-haspopup": "dialog", onclick: (e) => { selected = d; render(); DayPop.click(d, e); }, ondblclick: () => Events.openEditor(null, key(d)) },
					el("span", {}, smallNum.format(p.day)),
					el("small", {}, sp.day === 1 ? secondFmt.format(d) : smallNum.format(sp.day)),
					el("i", { class: "ev-dot" }),
					occ.length ? el("b", { class: "occ-emoji", "aria-hidden": "true" }, occ[0].emoji) : null
				)
			);
		}
		// The day the card talks about: the chosen one, today, or (in another month) that month's first day.
		const info = selected || today;
		let at = days.findIndex((d) => key(d) === key(info));
		if (at < 0) at = 0;
		const row = Math.floor((lead + at) / 7);
		cells.slice(7).forEach((c, i) => c.classList.toggle("far", Math.floor(i / 7) !== row));
		$("calGrid").replaceChildren(...cells);
		$("calGrid").closest(".w-calendar").classList.toggle("roomy", roomy);

		const occ = occasions(info);
		$("calInfo").replaceChildren(
			el("span", { class: "cal-info-main" }, H.calOrder().map((c, i) => H.fmtDate(info, c, i === 0)).join(" · ")),
			...occ.map((o) => el("span", { class: "occ " + o.kind + (o.off ? " off" : "") }, o.emoji + " " + o.name))
		);

		// Day agenda: personal events and birthdays, tasks due, and Google Calendar events.
		const turn = ++renders;
		const { map: gByDay, fail: gFail } = window.GCal ? await GCal.byDay(days) : { map: {}, fail: false };
		if (turn !== renders) return; // a newer draw started while Google was answering
		gMap = gByDay;
		const taskDays = new Set(dueTasks().map((x) => x.due));
		document.querySelectorAll("#calGrid .cal-day").forEach((b) => {
			const d = noon(new Date(b.dataset.day + "T12:00"));
			b.classList.toggle("has-ev", !!gByDay[b.dataset.day] || taskDays.has(b.dataset.day) || Events.forDay(d).length > 0);
		});
		const rows = agenda(info);
		$("evFold").title = t(roomy ? "evShrink" : "evExpand");
		$("evFold").setAttribute("aria-label", $("evFold").title);
		$("evFold").setAttribute("aria-pressed", String(roomy));
		$("evHead").replaceChildren(el("button", { type: "button", class: "ev-day", "data-on": key(info), "aria-haspopup": "dialog", onclick: (e) => DayPop.click(info, e, "head") }, longDay(info)));
		const linked = !window.GCal || (await GCal.isOn()) || ls("rubi_gcal_banner") === "off";
		$("evBody").replaceChildren(...[
			linked ? null : el("div", { class: "gc-banner" },
				el("button", { type: "button", class: "gc-banner-go", onclick: () => H.settingsSection("calendar/google") },
					el("img", { src: "icons/brands/calendar-google-com.svg", alt: "", width: "22", height: "22" }),
					el("span", {}, el("strong", {}, t("gcBanner")), el("small", { class: "muted" }, t("gcBannerSub")))),
				el("button", { type: "button", class: "gc-banner-x", title: t("close"), "aria-label": t("close"), onclick: (e) => { ls("rubi_gcal_banner", "off"); e.target.closest(".gc-banner").remove(); } }, "✕")),
			gFail ? el("p", { class: "error small" }, t("gcalFail")) : null,
			rows.length ? el("ul", { class: "ev-list" }, ...rows) : linked ? el("p", { class: "ev-empty" }, t("noEvents")) : null
		].filter(Boolean));
		histBlock(info);
		DayPop.refresh();
	}

	/** The day's lines, whole-day things first, then by the clock: colour, title, and the time at the end. */
	function agenda(d) {
		const k = key(d);
		const line = (tag, props, color, title, time, task) => el("li", {}, el(tag, { class: "ev-row", ...props },
			el("i", { class: "ev-bar" + (task ? " task" : ""), style: color ? `background:${color}` : null }),
			el("span", { class: "ev-name" }, el("bdi", {}, title)),
			time ? el("span", { class: "ev-when" }, digits(time)) : null));
		const at24 = (x) => `${String(x.getHours()).padStart(2, "0")}:${String(x.getMinutes()).padStart(2, "0")}`;
		return [
			...Events.forDay(d).map((m) => [m.time, line("button", { type: "button", onclick: () => Events.openEditor(m.ev) }, m.color, m.title, m.time || (m.ev.kind === "birthday" ? "🎂" : t("allDay")))]),
			...dueTasks().filter((x) => x.due === k).map((x) => [x.time || "", line("button", { type: "button", onclick: () => Todos.openEditor(x) }, null, x.text, x.time, true)]),
			...(gMap[k] || []).map((ev) => [ev.allDay ? "" : at24(ev.start), line("a", { href: ev.link, target: "_blank", rel: "noopener" }, ev.color || "var(--accent)", ev.title, ev.allDay ? t("allDay") : ev.timeText)]),
		].sort((a, b) => a[0].localeCompare(b[0])).map((x) => x[1]);
	}
	const longDay = (d) => new Intl.DateTimeFormat(`${I18n.locale}-u-ca-${mainCal}`, { weekday: "long", day: "numeric", month: "long" }).format(d);

	/* ---------- the little window of a day ----------
	 * Resting on a day (or on the date under the month) shows its events and a line to add one.
	 * A click keeps it open; Escape, a click elsewhere, or simply moving away closes it. */
	const DayPop = (() => {
		const box = el("div", { id: "dayPop", class: "day-pop", role: "dialog", hidden: true });
		document.body.append(box);
		const card = document.querySelector(".w-calendar");
		const drafts = {}; // text typed but not added yet, by day
		let day = null, from = "", pinned = false, showT = 0, hideT = 0;
		const anchor = () => (from === "head" ? document.querySelector("#evHead .ev-day") : document.querySelector(`#calGrid [data-day="${from}"]`));
		const busy = () => box.contains(document.activeElement) && document.activeElement.tagName === "INPUT";

		function place() {
			const a = anchor();
			if (!a || !a.offsetParent) return close();
			const r = a.getBoundingClientRect(), c = card.getBoundingClientRect(), w = box.offsetWidth, h = box.offsetHeight;
			const side = innerWidth > 1080, start = c.left < innerWidth / 2;
			const mid = r.top + r.height / 2;
			const left = side ? (start ? c.right + 10 : c.left - w - 10) : r.left + r.width / 2 - w / 2;
			const top = side ? mid - 34 : r.bottom + h + 14 > innerHeight ? r.top - h - 8 : r.bottom + 8;
			const y = Math.max(12, Math.min(top, innerHeight - h - 12));
			box.className = "day-pop" + (side ? (start ? " at-right" : " at-left") : "");
			box.style.left = Math.max(12, Math.min(left, innerWidth - w - 12)) + "px";
			box.style.top = y + "px";
			box.style.setProperty("--arrow", Math.max(16, Math.min(mid - y, h - 16)) + "px");
		}
		function list() {
			const rows = agenda(day), occ = occasions(day);
			return el("div", { class: "dp-list" },
				occ.length ? el("p", { class: "dp-occ" }, ...occ.map((o) => el("span", { class: o.off ? "off" : null }, o.emoji + " " + o.name))) : null,
				rows.length ? el("ul", { class: "ev-list" }, ...rows) : el("p", { class: "dp-none" }, t("noEvents")));
		}
		function addForm() {
			const k = key(day);
			const title = el("input", { type: "text", class: "dp-title", dir: "auto", maxlength: "200", placeholder: t("eventTitlePh"), "aria-label": t("eventTitlePh") });
			const time = el("input", { type: "time", class: "dp-time", title: t("startTime"), "aria-label": t("startTime") });
			title.value = (drafts[k] && drafts[k].title) || "";
			time.value = (drafts[k] && drafts[k].start) || "";
			const keep = () => (drafts[k] = { title: title.value, start: time.value });
			const full = () => { const v = { title: title.value.trim(), start: time.value }; delete drafts[k]; close(); Events.openEditor(null, k, "event", v); };
			return el("form", {
				class: "dp-form", oninput: keep,
				onsubmit: (e) => {
					e.preventDefault();
					const name = title.value.trim();
					if (!name) return title.focus();
					const start = time.value;
					title.value = time.value = "";
					delete drafts[k];
					Store.add("event", { kind: "event", title: name, date: k, color: "blue", desc: "", allDay: !start, start, end: "", repeat: "", cal: I18n.lang === "fa" ? "persian" : "gregory", remind: start ? 15 : "" });
					title.focus();
				}
			}, title, el("div", { class: "dp-line" }, time, el("button", { type: "button", class: "link-btn", onclick: full }, t("evMore")), el("span", { class: "grow" }), el("button", { type: "submit", class: "btn small" }, t("save"))));
		}
		function draw() {
			const d = drafts[key(day)];
			const add = el("button", { type: "button", class: "dp-add", onclick: () => { pinned = true; const f = addForm(); box.lastChild.replaceWith(f); place(); f.querySelector(".dp-title").focus(); } }, t("addEvent"));
			box.setAttribute("aria-label", longDay(day));
			box.replaceChildren(el("strong", { class: "dp-day" }, longDay(day)), list(), d && d.title ? addForm() : add);
		}
		function open(d, at, pin) {
			clearTimeout(showT);
			clearTimeout(hideT);
			day = d;
			from = at;
			pinned = !!pin;
			box.hidden = false;
			draw();
			place();
		}
		function close() {
			clearTimeout(showT);
			clearTimeout(hideT);
			box.hidden = true;
			pinned = false;
			from = "";
		}
		const target = (e) => {
			const b = e.target.closest && e.target.closest("#calGrid .cal-day, #evHead .ev-day");
			return b && { at: b.dataset.day || "head", day: noon(new Date((b.dataset.day || b.dataset.on) + "T12:00")) };
		};
		card.addEventListener("pointerover", (e) => {
			if (e.pointerType === "touch" || pinned) return;
			const on = target(e);
			clearTimeout(showT);
			if (!on) return void (hideT = setTimeout(close, 320));
			clearTimeout(hideT); // coming from the window or another day: the next one takes over
			if (on.at === from) return;
			showT = setTimeout(() => open(on.day, on.at), box.hidden ? 260 : 180);
		});
		const leave = () => {
			clearTimeout(showT);
			clearTimeout(hideT);
			if (!pinned) hideT = setTimeout(close, 320);
		};
		card.addEventListener("pointerleave", leave);
		box.addEventListener("pointerleave", leave);
		box.addEventListener("pointerenter", () => { clearTimeout(hideT); clearTimeout(showT); });
		box.addEventListener("click", (e) => { if (e.target.closest(".ev-row")) close(); });
		document.addEventListener("pointerdown", (e) => { if (!box.hidden && !box.contains(e.target) && !target(e)) close(); });
		document.addEventListener("keydown", (e) => {
			if (e.key !== "Escape" || box.hidden) return;
			const a = anchor(), inside = box.contains(document.activeElement);
			close();
			if (inside && a) a.focus();
		});
		window.addEventListener("resize", close);
		return {
			/** A click on a day (or the date) keeps its window open; a second click closes it. */
			click(d, e, at) {
				const to = at || key(d);
				if (pinned && from === to) return close();
				open(d, to, true);
				if (e && e.detail === 0) box.querySelector(".dp-add, .dp-title").focus(); // opened from the keyboard
			},
			refresh() {
				if (box.hidden) return;
				if (busy() || box.querySelector(".dp-form")) box.querySelector(".dp-list").replaceWith(list());
				else draw();
				place();
			},
			close
		};
	})();

	/* ---------- room for the day's events ----------
	 * "Roomy" folds the month to the chosen week, so the events get the rest of the card. The choice is remembered. */
	const ls = (k, v) => { try { return v === undefined ? localStorage.getItem(k) : localStorage.setItem(k, v); } catch { return null; } };
	let roomy = ls("rubi_cal_roomy") === "1";
	let renders = 0;
	let gMap = {}; // Google events of the month on show, by day
	const dueTasks = () => Store.list("todo").filter((x) => !x.done && x.due);
	const digits = (s) => (I18n.lang === "fa" ? s.replace(/\d/g, (c) => String.fromCharCode(0x6f0 + +c)) : s);
	function setRoomy(on) {
		roomy = on;
		ls("rubi_cal_roomy", on ? "1" : "0");
		render();
	}

	$("evFold").addEventListener("click", () => setRoomy(!roomy));

	/* "On this day" card under the tasks/notes panel: the history of the day chosen in the calendar, from
	 * js/history.js (loaded after this file, so looked up lazily). */
	const HIST_MAX = 4;
	function histBlock(d) {
		const TH = window.TodayInHistory, card = $("histCard");
		if (!TH || !card) return;
		const items = TH.itemsFor(d);
		const nowY = new Date().getFullYear(), nowJY = H.jparts(new Date()).year;
		const fa = I18n.lang === "fa";
		const row = (x) => {
			const ago = x.cal === "s" ? nowJY - x.y : nowY - x.y;
			const label = x.kind === "b" ? t("histBorn") : x.kind === "d" ? t("histDied") : "";
			return el("li", { class: "ch-item k-" + x.kind },
				el("span", { class: "ch-emoji", "aria-hidden": "true" }, x.emoji),
				el("span", { class: "ch-text", dir: "auto" },
					el("b", { class: "ch-year" }, num(x.y, { useGrouping: false }) + (fa ? (x.cal === "s" ? " ش" : " م") : "")),
					label ? el("span", { class: "ch-kind" }, label) : "",
					x.text,
					ago > 0 ? el("small", { class: "ch-ago" }, t("histAgo", { n: num(ago) })) : ""));
		};
		let body;
		if (items.length) body = el("ul", { class: "ch-list" }, ...items.slice(0, HIST_MAX).map(row));
		else {
			const info = TH.dayInfo(d);
			body = el("p", { class: "muted small ch-none" }, "🏺 " + (info.name ? (fa ? `در گاه‌شماری ایران باستان، روز «${info.name[0]}» (${info.name[2]}).` : `In the ancient Iranian calendar, the day of ${info.name[1]} (${info.name[3]}).`) : t("histNoEvents")));
		}
		const more = items.length > HIST_MAX ? t("calHistMore", { n: num(items.length - HIST_MAX) }) : t("calHistOpen");
		card.replaceChildren(
			el("div", { class: "ch-head" },
				el("strong", {}, "📜 " + t("calHistTitle")),
				el("span", { class: "grow" }),
				el("button", { type: "button", class: "link-btn ch-more", onclick: () => TH.open(d) }, more)),
			el("p", { class: "ch-date muted" }, H.fmtDate(d, mainCal, false)),
			el("div", { class: "ch-body" }, body));
	}

	$("calPrev").addEventListener("click", () => {
		shown = firstOf(addDays(shown, -1));
		render();
	});
	$("calNext").addEventListener("click", () => {
		shown = firstOf(addDays(shown, 32));
		render();
	});
	$("calTitle").addEventListener("click", () => {
		shown = firstOf(new Date());
		selected = null;
		render();
	});
	let lastDay = new Date().toDateString();
	setInterval(() => {
		if (new Date().toDateString() !== lastDay) {
			lastDay = new Date().toDateString();
			shown = firstOf(new Date());
			render();
		}
	}, 60000);

	// Re-render only when something that affects the calendar changed.
	let sig = "";
	H.onRefresh(() => {
		const s = JSON.stringify([I18n.lang, setting("calendar"), setting("iranHolidays", true), setting("worldDays", true), setting("occCats", {}), setting("weekStart", ""), H.widgetOn("calendar"), Store.list("event"), Store.list("todo").filter((x) => x.due && !x.done).map((x) => [x.id, x.text, x.due, x.time])]);
		if (s === sig) return;
		sig = s;
		render();
	});
	window.Cal = { render, occasions, parts, shown: () => shown, weekStart, weekendDays };
})();
