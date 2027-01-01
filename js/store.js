/* Local data store.
 * Everything is kept in chrome.storage.local first, so the page works offline.
 * Each record carries updatedAt; deletions are kept as tombstones for a while so
 * that merging with the copy in Google Drive never brings a deleted item back. */
(function () {
	"use strict";
	const KEY = "hamyar_data";
	const TOMBSTONE_TTL = 60 * 24 * 3600 * 1000; // 60 days

	const empty = () => ({ schema: 1, items: {}, settings: { name: "", theme: "dark", updatedAt: 0 } });
	const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

	let data = empty();
	const listeners = new Set();

	function normalize(d) {
		const out = empty();
		if (!d || typeof d !== "object") return out;
		if (d.items && typeof d.items === "object") {
			for (const [id, it] of Object.entries(d.items)) {
				if (it && typeof it === "object" && typeof it.type === "string" && typeof it.updatedAt === "number") out.items[id] = { ...it, id };
			}
		}
		if (d.settings && typeof d.settings === "object") out.settings = { ...out.settings, ...d.settings };
		return out;
	}

	/** Merge two copies: for every record the newest edit wins. */
	function merge(a, b) {
		a = normalize(a);
		b = normalize(b);
		const out = empty();
		const ids = new Set([...Object.keys(a.items), ...Object.keys(b.items)]);
		const now = Date.now();
		for (const id of ids) {
			const x = a.items[id], y = b.items[id];
			// On a tie a deletion wins, so that every copy ends up the same.
			const win = !x ? y : !y ? x : y.updatedAt > x.updatedAt || (y.updatedAt === x.updatedAt && y.deleted) ? y : x;
			if (win.deleted && now - win.updatedAt > TOMBSTONE_TTL) continue;
			out.items[id] = win;
		}
		out.settings = mergeSettings(a.settings, b.settings);
		dropSeedCopies(out);
		return out;
	}

	/* Settings merge key by key, so a change made on one device never wipes out a different change made on
	 * another (for example the first settings of a new install against the copy in Drive). Each key's time is
	 * kept in settings._t; older copies without it count every key at their settings.updatedAt. */
	const obj = (x) => (x && typeof x === "object" && !Array.isArray(x) ? x : {});
	const GROWS = {
		// earned badges: every badge from either copy, with the earlier date
		badges: (x, y) => {
			x = obj(x); y = obj(y);
			const out = { ...x };
			for (const [id, at] of Object.entries(y)) out[id] = id in out ? Math.min(out[id], at) : at;
			return out;
		},
		// fun counters (games played, best scores, days…): the larger value; days like "2026-11-28": the later one
		funStats: (x, y) => {
			x = obj(x); y = obj(y);
			const out = { ...x };
			for (const [k, v] of Object.entries(y)) {
				const o = out[k];
				if (o == null) out[k] = v;
				else if (typeof v === "number" && typeof o === "number") out[k] = Math.max(o, v);
				else if (typeof v === "string" && typeof o === "string") out[k] = v > o ? v : o;
			}
			return out;
		},
	};
	const keyTime = (st, k) => (st._t && typeof st._t[k] === "number" ? st._t[k] : k in st ? st.updatedAt || 0 : -1);
	function mergeSettings(a, b) {
		const out = { _t: {} };
		const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
		keys.delete("_t");
		keys.delete("updatedAt");
		for (const k of keys) {
			const ta = keyTime(a, k), tb = keyTime(b, k);
			const src = tb > ta ? b : a;
			if (k in src) out[k] = src[k];
			// Progress only grows: a new install must never wipe the badges or the counts from a backup.
			if (GROWS[k] && k in a && k in b) out[k] = GROWS[k](a[k], b[k]);
			out._t[k] = Math.max(ta, tb, 0);
		}
		out.updatedAt = Math.max(a.updatedAt || 0, b.updatedAt || 0);
		return out;
	}
	// The starter shortcuts of a new install (seed: true) go away when the same site comes from another copy.
	function dropSeedCopies(d) {
		const live = Object.values(d.items).filter((it) => it.type === "bookmark" && !it.deleted);
		for (const it of live) {
			if (!it.seed) continue;
			const same = (o) => o !== it && !d.items[o.id].deleted && (o.url || "").replace(/\/$/, "") === (it.url || "").replace(/\/$/, "");
			// Keep a real shortcut over a starter one; of two starter ones, keep the one with the smaller id.
			if (live.some((o) => same(o) && (!o.seed || o.id < it.id))) d.items[it.id] = { id: it.id, type: "bookmark", deleted: true, updatedAt: it.updatedAt };
		}
	}

	async function load() {
		const r = await chrome.storage.local.get(KEY);
		data = normalize(r[KEY]);
		return data;
	}

	/* Saving: a change is written shortly after it is made, and only when there is a change to write. When the
	 * browser refuses (storage or disk full), the change stays marked as unsaved, the page is told through
	 * onSaveError, and the next change or flush tries again. */
	let saveTimer = null;
	let dirty = false;
	const errorListeners = new Set();
	async function write() {
		clearTimeout(saveTimer);
		saveTimer = null;
		if (!dirty) return true;
		dirty = false;
		try {
			await chrome.storage.local.set({ [KEY]: data });
			return true;
		} catch (e) {
			dirty = true;
			console.error("[Rubi] saving failed", e);
			for (const fn of errorListeners) fn(e);
			return false;
		}
	}
	function persist() {
		dirty = true;
		clearTimeout(saveTimer);
		saveTimer = setTimeout(write, 150);
	}
	function notify(source) {
		// One broken part of the page must not keep the others from seeing the change.
		for (const fn of listeners) {
			try {
				fn(data, source);
			} catch (e) {
				console.error(e);
			}
		}
	}
	let batching = 0, batched = null;
	function emit(source) {
		if (batching) return void (batched = source);
		persist();
		notify(source);
	}
	/** Does copy a hold anything newer than copy b? */
	function hasNewer(a, b) {
		for (const [id, it] of Object.entries(a.items)) if (!b.items[id] || b.items[id].updatedAt < it.updatedAt) return true;
		return Object.keys(a.settings).some((k) => k !== "_t" && k !== "updatedAt" && keyTime(a.settings, k) > keyTime(b.settings, k));
	}

	const Store = {
		uid,
		merge,
		normalize,
		load,
		get: () => data,
		/** Replace the whole data (after a merge with Drive or an import). */
		replace(next, source = "external") {
			data = normalize(next);
			emit(source);
		},
		list(type) {
			return Object.values(data.items)
				.filter((it) => it.type === type && !it.deleted)
				.sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.createdAt - b.createdAt);
		},
		add(type, fields) {
			const now = Date.now();
			const id = uid();
			const order = Math.max(0, ...Store.list(type).map((i) => (i.order ?? 0) + 1));
			data.items[id] = { id, type, createdAt: now, updatedAt: now, order, ...fields };
			emit("local");
			return data.items[id];
		},
		/** Change a record. Returns it, or null when it is gone (for example deleted in another tab meanwhile). */
		update(id, fields) {
			const it = data.items[id];
			if (!it || it.deleted) return null;
			const next = { ...it, ...fields, updatedAt: Date.now() };
			// A starter shortcut that was edited is the person's own now, so merging never drops it as a copy.
			if (next.seed && ["title", "url", "emoji", "folder"].some((k) => k in fields && fields[k] !== it[k])) delete next.seed;
			data.items[id] = next;
			emit("local");
			return next;
		},
		remove(id) {
			const it = data.items[id];
			if (!it || it.deleted) return;
			data.items[id] = { id, type: it.type, deleted: true, updatedAt: Date.now() };
			emit("local");
		},
		setSetting(k, v) {
			const now = Date.now();
			const st = data.settings;
			// First change after an upgrade: give every existing key the time it had so far.
			const times = st._t ? { ...st._t } : Object.fromEntries(Object.keys(st).filter((x) => x !== "updatedAt").map((x) => [x, st.updatedAt || 0]));
			data.settings = { ...st, [k]: v, _t: { ...times, [k]: now }, updatedAt: now };
			emit("local");
		},
		/** Make many changes as one: the page is drawn and the data saved once, after fn has run. */
		batch(fn) {
			batching++;
			try {
				return fn();
			} finally {
				if (!--batching && batched) {
					const source = batched;
					batched = null;
					emit(source);
				}
			}
		},
		/** When a setting was last changed (0 if never). */
		settingTime: (k) => Math.max(0, keyTime(data.settings, k)),
		subscribe(fn) {
			listeners.add(fn);
			return () => listeners.delete(fn);
		},
		/** Called with the error when the browser could not save. */
		onSaveError: (fn) => errorListeners.add(fn),
		/** Write a pending change now (used before the page closes). */
		flush: write
	};

	// Another open new-tab page changed the data: pick it up.
	chrome.storage.onChanged.addListener((changes, area) => {
		if (area !== "local" || !changes[KEY]) return;
		const incoming = normalize(changes[KEY].newValue);
		if (JSON.stringify(incoming) === JSON.stringify(data)) return;
		data = merge(data, incoming);
		// Both tabs changed something at the same moment: write the copy that has both.
		if (hasNewer(data, incoming)) persist();
		notify("other-tab");
	});

	window.Store = Store;
})();
