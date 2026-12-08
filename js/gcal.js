/* Google Calendar: read-only list of the person's events, shown in the month calendar.
 * Two ways in, both read-only, and events are fetched straight from Google and never stored in Drive:
 *  - the calendar's secret iCal address (no sign-in, works in every browser; js/ical.js reads it), or
 *  - Google sign-in with its own calendar.readonly scope (needs the OAuth client ID in manifest.json). */
(function () {
	"use strict";
	const { $ } = H;
	const SCOPE = "https://www.googleapis.com/auth/calendar.readonly";
	const API = "https://www.googleapis.com/calendar/v3";
	const KEY = "hamyar_gcal";
	const ICAL_KEY = "rubi_ical_urls";
	const ICAL_ORIGIN = "https://calendar.google.com/*";
	const ICAL_COLORS = ["#4285f4", "#0b8043", "#e67c73", "#f6bf26", "#8e24aa", "#039be5"];
	const icsCache = new Map(); // url -> { at, text }
	const cache = new Map();
	const TTL = 10 * 60 * 1000;

	async function token(interactive) {
		const r = await Compat.identity.getAuthToken({ interactive, scopes: [SCOPE] });
		const tok = typeof r === "string" ? r : r && r.token;
		if (!tok) throw new Error("no-token");
		return tok;
	}
	async function get(url, retried = false) {
		const tok = await token(false);
		const res = await fetch(url, { headers: { Authorization: "Bearer " + tok } });
		if (res.status === 401 && !retried) {
			await Compat.identity.removeCachedAuthToken({ token: tok });
			return get(url, true);
		}
		if (!res.ok) throw new Error("Calendar " + res.status);
		return res.json();
	}
	const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

	function expand(ev, calColor) {
		const allDay = !!(ev.start && ev.start.date);
		const start = allDay ? new Date(ev.start.date + "T12:00") : new Date(ev.start.dateTime);
		let end = allDay ? new Date(ev.end.date + "T12:00") : new Date(ev.end.dateTime);
		if (allDay) end = new Date(end.getTime() - 86400000); // end date is exclusive
		const days = [];
		for (let d = new Date(start.getFullYear(), start.getMonth(), start.getDate(), 12); d <= end || days.length === 0; d = new Date(d.getTime() + 86400000)) {
			days.push(dayKey(d));
			if (days.length > 62) break;
		}
		const tf = new Intl.DateTimeFormat(I18n.locale, { hour: "2-digit", minute: "2-digit" });
		return { title: ev.summary || "(—)", link: ev.htmlLink, allDay, start, end: allDay ? null : end, days, timeText: allDay ? "" : tf.format(start), color: calColor };
	}

	async function icalUrls() {
		return (await chrome.storage.local.get(ICAL_KEY))[ICAL_KEY] || [];
	}
	async function icsText(url) {
		const hit = icsCache.get(url);
		if (hit && Date.now() - hit.at < TTL) return hit.text;
		const res = await fetch(url, { credentials: "omit", cache: "no-store" });
		if (!res.ok) throw new Error("iCal " + res.status);
		const text = await res.text();
		if (!/BEGIN:VCALENDAR/.test(text)) throw new Error("iCal: not a calendar");
		icsCache.set(url, { at: Date.now(), text });
		return text;
	}
	const dayLink = (ev) => {
		const d = new Date(ev.start.dateTime || ev.start.date + "T12:00");
		return `https://calendar.google.com/calendar/r/day/${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
	};
	async function icalEvents(from, to) {
		const urls = await icalUrls();
		const lists = await Promise.all(urls.map(async (u, i) => {
			const text = await icsText(u);
			return ICal.between(text, from, to).map((e) => ({ ...expand(e, ICAL_COLORS[i % ICAL_COLORS.length]), link: dayLink(e) }));
		}));
		return lists.flat();
	}
	async function oauthEvents(from, to) {
		const cals = await get(`${API}/users/me/calendarList?minAccessRole=reader&fields=items(id,selected,backgroundColor)`);
		const chosen = (cals.items || []).filter((c) => c.selected !== false).slice(0, 15);
		const q = `timeMin=${encodeURIComponent(from.toISOString())}&timeMax=${encodeURIComponent(to.toISOString())}&singleEvents=true&orderBy=startTime&maxResults=250&fields=items(summary,htmlLink,start,end,status)`;
		const lists = await Promise.all(chosen.map((c) => get(`${API}/calendars/${encodeURIComponent(c.id)}/events?${q}`).then((r) => (r.items || []).filter((e) => e.status !== "cancelled").map((e) => expand(e, c.backgroundColor))).catch(() => [])));
		return lists.flat();
	}

	const GCal = {
		async isOn() {
			const o = await chrome.storage.local.get([KEY, ICAL_KEY]);
			return !!o[KEY] || !!(o[ICAL_KEY] || []).length;
		},
		async events(from, to) {
			const k = from.toISOString() + to.toISOString();
			const hit = cache.get(k);
			if (hit && Date.now() - hit.at < TTL) return hit.list;
			const oauthOn = !!(await chrome.storage.local.get(KEY))[KEY];
			const parts = await Promise.allSettled([icalEvents(from, to), oauthOn ? oauthEvents(from, to) : Promise.resolve([])]);
			if (parts.every((p) => p.status === "rejected")) throw parts[0].reason;
			const list = parts.flatMap((p) => (p.status === "fulfilled" ? p.value : [])).sort((a, b) => a.start - b.start);
			cache.set(k, { at: Date.now(), list });
			return list;
		},
		async renderSettings() {
			const oauthOn = !!(await chrome.storage.local.get(KEY))[KEY];
			const urls = await icalUrls();
			const on = oauthOn || urls.length > 0;
			$("gcalInfo").textContent = t(on ? "gcalOn" : "gcalOff");
			$("gcalBtn").textContent = oauthOn ? t("disconnect") : t("connectGcal");
			$("gcalBtnWrap").hidden = !(H.oauthReady && H.oauthReady());
			$("icalUrl").value = "";
			$("icalList").replaceChildren(...urls.map((u, i) => {
				const li = document.createElement("li");
				const dot = document.createElement("i");
				dot.className = "ev-c";
				dot.style.background = ICAL_COLORS[i % ICAL_COLORS.length];
				const name = document.createElement("span");
				name.className = "grow";
				name.textContent = GCal.icalName(u, i);
				const rm = document.createElement("button");
				rm.type = "button";
				rm.className = "link-btn";
				rm.textContent = t("disconnect");
				rm.addEventListener("click", async () => {
					await chrome.storage.local.set({ [ICAL_KEY]: urls.filter((x) => x !== u) });
					icsCache.delete(u);
					cache.clear();
					Cal.render();
					GCal.renderSettings();
				});
				li.append(dot, name, rm);
				return li;
			}));
		}
	};

	/** Adds a calendar from its secret iCal address. Returns the message to show (and ok). Used by Settings and the first-run setup. */
	GCal.addIcal = async function (raw) {
		const url = ICal.normalizeUrl(raw);
		if (!url) return { ok: false, msg: t("icalBad") };
		try {
			// Reading calendar.google.com needs the browser's OK once (asked only for that one site).
			const ok = chrome.permissions ? await chrome.permissions.request({ origins: [ICAL_ORIGIN] }).catch(() => false) : true;
			if (!ok) throw new Error(t("icalNoPerm"));
			icsCache.delete(url);
			await icsText(url);
			const urls = await icalUrls();
			if (!urls.includes(url)) await chrome.storage.local.set({ [ICAL_KEY]: [...urls, url] });
			cache.clear();
			Cal.render();
			return { ok: true, msg: t("icalOk") };
		} catch (e) {
			const m = String((e && e.message) || e);
			return { ok: false, msg: /iCal (401|403|404)/.test(m) ? t("icalDenied") : t("connectFailed", { msg: m.slice(0, 120) }) };
		}
	};
	GCal.icalUrls = icalUrls;
	GCal.icalName = (u, i) => (icsCache.get(u) && ICal.name(icsCache.get(u).text)) || t("icalCal", { n: i + 1 });

	$("icalAdd").addEventListener("click", async () => {
		const btn = $("icalAdd");
		btn.disabled = true;
		$("settingsMsg").textContent = (await GCal.addIcal($("icalUrl").value)).msg;
		btn.disabled = false;
		GCal.renderSettings();
	});

	$("gcalBtn").addEventListener("click", async () => {
		const btn = $("gcalBtn");
		btn.disabled = true;
		try {
			if (await GCal.isOn()) {
				try {
					const tok = await token(false);
					await Compat.identity.removeCachedAuthToken({ token: tok });
				} catch {}
				await chrome.storage.local.set({ [KEY]: false });
			} else {
				await token(true);
				await chrome.storage.local.set({ [KEY]: true });
			}
			cache.clear();
			$("settingsMsg").textContent = "";
			Cal.render();
		} catch (e) {
			$("settingsMsg").textContent = H.oauthError(e);
		} finally {
			btn.disabled = false;
			GCal.renderSettings();
		}
	});

	window.GCal = GCal;
})();
