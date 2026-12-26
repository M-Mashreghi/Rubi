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
					{ type: "button", class: cls.join(" "), "data-day": key(d), title: occ.map((o) => o.emoji + " " + o.name).join("\n") || null, onclick: () => { selected = d; render(); } },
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
		const tasks = Store.list("todo").filter((x) => !x.done && x.due);
		const taskDays = new Set(tasks.map((x) => x.due));
		document.querySelectorAll("#calGrid .cal-day").forEach((b) => {
			const d = noon(new Date(b.dataset.day + "T12:00"));
			b.classList.toggle("has-ev", !!gByDay[b.dataset.day] || taskDays.has(b.dataset.day) || Events.forDay(d).length > 0);
		});
		const k = key(info);
		const mine = Events.forDay(info);
		const dayTasks = tasks.filter((x) => x.due === k).sort((a, b) => (a.time || "99").localeCompare(b.time || "99"));
		const gl = gByDay[k] || [];
		const rows = [
			...mine.map((m) => el("li", {}, el("span", { class: "ev-time" }, m.time || (m.ev.kind === "birthday" ? "🎂" : t("allDay"))), el("button", { type: "button", class: "ev-link", dir: m.ev.kind === "birthday" ? null : "auto", onclick: () => Events.openEditor(m.ev) }, el("i", { class: "ev-c", style: `background:${m.color}` }), m.title))),
			...dayTasks.map((x) => el("li", {}, el("span", { class: "ev-time" }, x.time || "☐"), el("button", { type: "button", class: "ev-link", dir: "auto", onclick: () => Todos.openEditor(x) }, el("i", { class: "ev-c task" }), x.text))),
			...gl.map((ev) => el("li", {}, el("span", { class: "ev-time" }, ev.allDay ? t("allDay") : ev.timeText), el("a", { href: ev.link, target: "_blank", rel: "noopener", dir: "auto" }, el("i", { class: "ev-c", style: `background:${ev.color || "var(--accent)"}` }), ev.title))),
		];
		if (!quick.value) quick.dir = I18n.rtl ? "rtl" : "ltr";
		$("evHead").replaceChildren(
			el("strong", {}, new Intl.DateTimeFormat(`${I18n.locale}-u-ca-${mainCal}`, { weekday: "long", day: "numeric", month: "long" }).format(info)),
			el("span", { class: "grow" }),
			el("button", { type: "button", class: "ev-tool", title: t("evBdayTip"), "aria-label": t("evBdayTip"), onclick: () => Events.openEditor(null, key(info), "birthday") }, "🎂"),
			el("button", { type: "button", class: "ev-tool", title: t("evFullTip"), "aria-label": t("evFullTip"), onclick: () => Events.openEditor(null, key(info)) }, "✎"),
			el("button", { type: "button", class: "ev-tool ev-size", title: t(roomy ? "evShrink" : "evExpand"), "aria-label": t(roomy ? "evShrink" : "evExpand"), "aria-pressed": String(roomy), onclick: () => setRoomy(!roomy, true) }, roomy ? "▾" : "▴")
		);
		const linked = !window.GCal || (await GCal.isOn()) || ls("rubi_gcal_banner") === "off";
		$("evBody").replaceChildren(...[
			linked ? null : el("div", { class: "gc-banner" },
				el("button", { type: "button", class: "gc-banner-go", onclick: () => H.settingsSection("calendar/google") },
					el("img", { src: "icons/brands/calendar-google-com.svg", alt: "", width: "22", height: "22" }),
					el("span", {}, el("strong", {}, t("gcBanner")), el("small", { class: "muted" }, t("gcBannerSub")))),
				el("button", { type: "button", class: "gc-banner-x", title: t("close"), "aria-label": t("close"), onclick: (e) => { ls("rubi_gcal_banner", "off"); e.target.closest(".gc-banner").remove(); } }, "✕")),
			gFail ? el("p", { class: "error small" }, t("gcalFail")) : null,
			rows.length ? el("ul", { class: "ev-list" }, ...rows) : linked ? el("p", { class: "muted small ev-empty" }, t("noEvents")) : null
		].filter(Boolean));
		histBlock(info);
	}

	/* ---------- room for the day's events ----------
	 * "Roomy" folds the month to the chosen week, so the events and the writing box get the rest of the card.
	 * The button remembers the choice; writing in a cramped card opens it just for now. */
	const ls = (k, v) => { try { return v === undefined ? localStorage.getItem(k) : localStorage.setItem(k, v); } catch { return null; } };
	let roomy = ls("rubi_cal_roomy") === "1";
	let renders = 0;
	function setRoomy(on, keep) {
		roomy = on;
		if (keep) ls("rubi_cal_roomy", on ? "1" : "0");
		render();
	}

	/** "15:30 Dentist" or "15:30-16:30 Dentist": the times and the title. Persian digits work too. */
	function parseQuick(text) {
		const [line, ...rest] = text.trim().split("\n");
		const latin = line.replace(/[۰-۹]/g, (c) => c.charCodeAt(0) - 0x6f0).replace(/[٠-٩]/g, (c) => c.charCodeAt(0) - 0x660);
		const m = /^(?:ساعت\s+)?(\d{1,2}):(\d{2})(?:\s*[-–]\s*(\d{1,2}):(\d{2}))?\s+(?=\S)/.exec(latin);
		const time = (h, n) => (h !== undefined && +h < 24 && +n < 60 ? h.padStart(2, "0") + ":" + n : "");
		const start = m ? time(m[1], m[2]) : "", end = m && start ? time(m[3], m[4]) : "";
		return { title: (start ? line.slice(m[0].length) : line).trim().slice(0, 200), start, end: end > start ? end : "", desc: rest.join("\n").trim() };
	}
	const quick = $("evQuickText");
	const fit = () => { quick.dir = quick.value ? "auto" : I18n.rtl ? "rtl" : "ltr"; quick.style.height = "auto"; quick.style.height = Math.min(quick.scrollHeight + 2, 132) + "px"; };
	quick.addEventListener("input", fit);
	quick.addEventListener("focus", () => { if (!roomy && $("evBody").clientHeight < 110) setRoomy(true); });
	quick.addEventListener("keydown", (e) => {
		if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); $("evQuick").requestSubmit(); }
	});
	$("evQuick").addEventListener("submit", (e) => {
		e.preventDefault();
		const q = parseQuick(quick.value);
		if (!q.title) return quick.focus();
		const date = key(selected || new Date());
		const ev = Store.add("event", { kind: "event", title: q.title, date, color: "blue", desc: q.desc, allDay: !q.start, start: q.start, end: q.end, repeat: "", cal: I18n.lang === "fa" ? "persian" : "gregory", remind: q.start ? 15 : "" });
		quick.value = "";
		fit();
		H.toast(t("evQuickDone"), { label: t("edit"), run: () => Events.openEditor(ev) });
	});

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
	window.Cal = { render, parseQuick, occasions, parts, shown: () => shown, weekStart, weekendDays };
})();
