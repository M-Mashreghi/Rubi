/* Page size: on big screens Rubi grows with the window so it never looks lost in a corner, and anyone can pick
 * their own size. It uses the browser's own page zoom for Rubi's tabs, so everything (menus, the pet, effects)
 * stays in step. If the person zooms Rubi themselves with Ctrl + / -, that choice is kept and not fought.
 * The choice is kept on this computer only, because it belongs to this screen. */
(function () {
	"use strict";
	var KEY = "rubi_scale", SET = "rubi_scale_set";
	var tabs = globalThis.chrome && chrome.tabs && chrome.tabs.setZoom ? chrome.tabs : null;
	var tabId = null, zoom = 1;
	// The layout is drawn for about 1440×860 CSS pixels; above that it grows, up to twice as big.
	function autoFor(w, h) {
		var s = Math.min(w / 1440, h / 860);
		return s > 1.12 ? Math.min(2, Math.round(s * 20) / 20) : 1;
	}
	function pref() { try { return localStorage.getItem(KEY) || "auto"; } catch (e) { return "auto"; } }
	function lastSet() { try { return parseFloat(localStorage.getItem(SET)) || 1; } catch (e) { return 1; } }
	// the window's size at 100 %
	function base() { return [innerWidth * zoom, innerHeight * zoom]; }
	function auto() { var b = base(); return autoFor(b[0], b[1]); }
	function want() { var p = pref(); return p === "auto" ? auto() : Math.max(0.5, Math.min(2.5, parseFloat(p) || 1)); }
	function setZoom(z) {
		if (!tabs || tabId == null || Math.abs(z - zoom) < 0.01) return;
		tabs.setZoom(tabId, z, function () { void chrome.runtime.lastError; });
		zoom = z;
		try { localStorage.setItem(SET, String(z)); } catch (e) {}
		document.documentElement.dataset.scale = String(z);
		dispatchEvent(new Event("rubi-scale"));
	}
	function apply(force) {
		if (!tabs || tabId == null) return;
		// Ctrl + / - by the person wins over "automatic" until they pick a size here again.
		if (!force && pref() === "auto" && Math.abs(zoom - lastSet()) > 0.01) return;
		setZoom(want());
	}
	if (tabs && tabs.getCurrent) {
		tabs.getCurrent(function (tab) {
			if (chrome.runtime.lastError || !tab) return;
			tabId = tab.id;
			tabs.getZoom(tabId, function (z) {
				if (chrome.runtime.lastError) return;
				zoom = z || 1;
				document.documentElement.dataset.scale = String(zoom);
				apply(false);
			});
			if (tabs.onZoomChange) tabs.onZoomChange.addListener(function (info) {
				if (info.tabId !== tabId) return;
				zoom = info.newZoomFactor;
				document.documentElement.dataset.scale = String(zoom);
				dispatchEvent(new Event("rubi-scale"));
			});
		});
	}
	var t = 0;
	addEventListener("resize", function () { clearTimeout(t); t = setTimeout(function () { apply(false); }, 250); });
	window.UiScale = {
		get: pref,
		set: function (v) { try { if (v === "auto") localStorage.removeItem(KEY); else localStorage.setItem(KEY, String(v)); } catch (e) {} apply(true); },
		get current() { return zoom; },
		auto: auto,
		autoFor: autoFor,
	};
})();
