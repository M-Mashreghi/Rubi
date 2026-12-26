// Turns Rubi's Chrome manifest into the Firefox one (used by tools/build-firefox.sh).
//   node tools/firefox-manifest.js <path to manifest.json>
// FIREFOX_CLIENT_ID can give a Google OAuth client of type "Web application" whose redirect URI is the
// add-on's identity.getRedirectURL() (https://<hash>.extensions.allizom.org/). Without it, the add-on has no
// Google sign-in (no Drive backup; Google Calendar connects with its secret link); everything else works.
const fs = require("fs");
const file = process.argv[2];
const m = JSON.parse(fs.readFileSync(file, "utf8"));
// Firefox runs a background page (event page): it has no importScripts and needs no offscreen document,
// so the helpers and the sound player load right here.
m.background = { scripts: ["js/i18n-bg.js", "js/events-core.js", "js/site-flag.js", "js/sound-engine.js", "js/chimes.js", "js/offscreen.js", "js/background.js"] };
// Chrome-only permissions
m.permissions = m.permissions.filter((p) => !["favicon", "offscreen", "identity.email"].includes(p));
m.browser_specific_settings = {
	gecko: {
		id: process.env.FIREFOX_ID || "rubi@rubi-newtab",
		// 140 is the first Firefox that knows data_collection_permissions (Android: 142)
		strict_min_version: "140.0",
		data_collection_permissions: { required: ["none"] },
	},
	gecko_android: { strict_min_version: "142.0" },
};
// The Chrome client can't sign in from Firefox, so without a Firefox one the sign-in buttons are left out
// (Google Calendar still connects with its secret link).
if (process.env.FIREFOX_CLIENT_ID && m.oauth2) m.oauth2.client_id = process.env.FIREFOX_CLIENT_ID;
else delete m.oauth2;
fs.writeFileSync(file, JSON.stringify(m, null, 2) + "\n");
console.log("Firefox manifest:", m.version, m.browser_specific_settings.gecko.id);
