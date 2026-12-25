/* Small differences between browsers, kept in one place so the rest of Rubi reads the same everywhere.
 * In Chrome and Edge this does almost nothing. In Firefox:
 *  - Google sign-in (Drive backup, Google Calendar) goes through identity.launchWebAuthFlow, because Firefox
 *    has no getAuthToken; the token is kept only for this browser session.
 *  - Site icons come from the site itself (its /favicon.ico), because Firefox has no favicon service for
 *    add-ons. No other site is asked. */
(function () {
	"use strict";
	const c = globalThis.chrome;
	const isFirefox = /Firefox\//.test(navigator.userAgent);
	const isEdge = /Edg\//.test(navigator.userAgent);

	/* ---------- Google sign-in ---------- */
	const id = c?.identity;
	let RubiId = id && id.getAuthToken
		? { getAuthToken: (o) => id.getAuthToken(o), removeCachedAuthToken: (o) => id.removeCachedAuthToken(o), getProfileUserInfo: (o) => id.getProfileUserInfo ? id.getProfileUserInfo(o) : Promise.resolve({ email: "", id: "" }) }
		: null;
	if (!RubiId && id && id.launchWebAuthFlow) {
		const KEY = "rubi_auth_tokens";
		const area = c.storage.session || c.storage.local;
		const o = c.runtime.getManifest().oauth2 || {};
		const read = async () => ((await area.get(KEY))[KEY]) || {};
		RubiId = {
			async getAuthToken({ interactive = false, scopes } = {}) {
				const sc = [...new Set([...(o.scopes || []), ...(scopes || [])])].sort().join(" ");
				const all = await read();
				const hit = all[sc];
				if (hit && hit.exp > Date.now() + 60000) return { token: hit.token };
				const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
				u.search = new URLSearchParams({ client_id: o.client_id || "", response_type: "token", redirect_uri: id.getRedirectURL(), scope: sc, include_granted_scopes: "true", ...(interactive ? {} : { prompt: "none" }) });
				const back = await id.launchWebAuthFlow({ url: u.href, interactive });
				const p = new URLSearchParams(new URL(back).hash.slice(1));
				const token = p.get("access_token");
				if (!token) throw new Error(p.get("error") || "no-token");
				all[sc] = { token, exp: Date.now() + (Number(p.get("expires_in")) || 3600) * 1000 };
				await area.set({ [KEY]: all });
				return { token };
			},
			async removeCachedAuthToken({ token }) {
				const all = await read();
				for (const k of Object.keys(all)) if (all[k].token === token) delete all[k];
				await area.set({ [KEY]: all });
			},
			async getProfileUserInfo() { return { email: "", id: "" }; },
		};
	}
	if (!RubiId) RubiId = { getAuthToken: () => Promise.reject(new Error("no-identity")), removeCachedAuthToken: async () => {}, getProfileUserInfo: async () => ({ email: "", id: "" }) };

	/* ---------- site icons ---------- */
	function favicon(url, size = 64) {
		try {
			if (isFirefox) return new URL("/favicon.ico", url).href;
			const u = new URL(c.runtime.getURL("/_favicon/"));
			u.searchParams.set("pageUrl", url);
			u.searchParams.set("size", String(size));
			return u.toString();
		} catch { return ""; }
	}
	globalThis.Compat = { isFirefox, isEdge, favicon, identity: RubiId };
})();

/* Date and number formatters are slow to make (a fraction of a millisecond each) and Rubi asks for the same few
 * thousands of times while drawing calendars, countdowns and badges. A formatter never changes once made, so each
 * one is made once per page and shared. Behaviour is the same: same arguments, same formatter, same output. */
(function () {
	"use strict";
	for (const name of ["DateTimeFormat", "NumberFormat"]) {
		const Real = Intl[name];
		const made = new Map();
		const cached = new Proxy(Real, {
			construct(target, args) {
				let key;
				try { key = JSON.stringify(args); } catch { return new Real(...args); }
				let f = made.get(key);
				if (!f) {
					f = new Real(...args);
					if (made.size > 500) made.clear();
					made.set(key, f);
				}
				return f;
			},
			apply(target, self, args) { return Reflect.construct(cached, args); }
		});
		Intl[name] = cached;
	}
})();
