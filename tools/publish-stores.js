// Sends the built zips to the Chrome Web Store and Firefox Add-ons, if they don't have this version yet.
//   node tools/publish-stores.js <chrome.zip> <firefox.zip>
// Keys come from the environment (see SETUP.md); a store without keys is skipped.
// Run by .github/workflows/stores.yml. Both stores review the version and then publish it by themselves.
const crypto = require("crypto");
const fs = require("fs");

const CWS = process.env.CWS_BASE || "https://chromewebstore.googleapis.com";
const GOOGLE_TOKEN = process.env.GOOGLE_TOKEN_URL || "https://oauth2.googleapis.com/token";
const AMO = process.env.AMO_BASE || "https://addons.mozilla.org/api/v5";
const CWS_ITEM = "ohpaebogaegajgcgeemadkdinfohpemp";
const AMO_ID = process.env.FIREFOX_ID || "rubi@rubi-newtab";
const POLL = Number(process.env.POLL_MS || 8000);

const version = JSON.parse(fs.readFileSync(require("path").join(__dirname, "../manifest.json"), "utf8")).version;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const newer = (a, b) => {
	const x = a.split(".").map(Number), y = b.split(".").map(Number);
	for (let i = 0; i < 4; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
	return false;
};
const b64 = (x) => Buffer.from(typeof x === "string" ? x : JSON.stringify(x)).toString("base64url");
async function call(url, opt = {}) {
	const res = await fetch(url, opt);
	const text = await res.text();
	let body;
	try { body = JSON.parse(text); } catch { body = {}; }
	if (!res.ok) throw Object.assign(new Error(`${opt.method || "GET"} ${new URL(url).pathname}: ${res.status} ${text.slice(0, 600)}`), { status: res.status });
	return body;
}

/* ---------- Chrome Web Store (API v2, service account) ---------- */
async function chrome(zip) {
	const { CWS_PUBLISHER_ID: publisher, CWS_SERVICE_ACCOUNT: account } = process.env;
	if (!publisher || !account) return "skipped: no keys";
	const key = JSON.parse(account), now = Math.floor(Date.now() / 1000);
	const claim = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({ iss: key.client_email, scope: "https://www.googleapis.com/auth/chromewebstore", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 })}`;
	const assertion = `${claim}.${crypto.sign("RSA-SHA256", Buffer.from(claim), key.private_key).toString("base64url")}`;
	const { access_token } = await call(GOOGLE_TOKEN, { method: "POST", body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }) });
	const headers = { Authorization: "Bearer " + access_token };
	const item = `publishers/${publisher}/items/${CWS_ITEM}`;
	const status = () => call(`${CWS}/v2/${item}:fetchStatus`, { headers });
	const versions = (rev) => ((rev && rev.distributionChannels) || []).map((c) => c.crxVersion).filter(Boolean);

	const st = await status(), sub = st.submittedItemRevisionStatus;
	if (versions(st.publishedItemRevisionStatus).some((v) => !newer(version, v))) return `already has ${version}`;
	if (sub && sub.state === "PENDING_REVIEW") return `waiting: ${versions(sub).join(", ") || "a version"} is in review`;
	// Turned down by a reviewer: the same package would be turned down again, so a person has to look at it.
	if (sub && sub.state === "REJECTED" && versions(sub).includes(version)) throw new Error(`${version} was rejected in review; see the Developer Dashboard`);

	let up = (await call(`${CWS}/upload/v2/${item}:upload`, { method: "POST", headers: { ...headers, "Content-Type": "application/zip" }, body: fs.readFileSync(zip) })).uploadState;
	for (let i = 0; /IN_PROGRESS/.test(up) && i < 60; i++) {
		await wait(POLL);
		up = (await status()).lastAsyncUploadState;
	}
	if (!/SUCCEEDED|SUCCESS/.test(up || "")) throw new Error("upload: " + up);
	const done = await call(`${CWS}/v2/${item}:publish`, { method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify({ publishType: "DEFAULT_PUBLISH" }) });
	return `sent ${version} (${done.state})`;
}

/* ---------- Firefox Add-ons (API v5, JWT) ---------- */
async function firefox(zip) {
	const { AMO_JWT_ISSUER: iss, AMO_JWT_SECRET: secret } = process.env;
	if (!iss || !secret) return "skipped: no keys";
	// Mozilla wants a fresh, short-lived token for every request.
	const auth = () => {
		const iat = Math.floor(Date.now() / 1000);
		const claim = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ iss, jti: crypto.randomUUID(), iat, exp: iat + 240 })}`;
		return { Authorization: `JWT ${claim}.${crypto.createHmac("sha256", secret).update(claim).digest("base64url")}` };
	};
	const addon = `${AMO}/addons/addon/${encodeURIComponent(AMO_ID)}`;
	const have = await call(`${addon}/versions/?filter=all_with_unlisted&page_size=50`, { headers: auth() });
	if (have.results.some((v) => !newer(version, v.version))) return `already has ${version}`;

	const form = new FormData();
	form.append("channel", "listed");
	form.append("upload", new Blob([fs.readFileSync(zip)], { type: "application/zip" }), `rubi-${version}.zip`);
	let up = await call(`${AMO}/addons/upload/`, { method: "POST", headers: auth(), body: form });
	for (let i = 0; !up.processed && i < 75; i++) {
		await wait(POLL);
		up = await call(`${AMO}/addons/upload/${up.uuid}/`, { headers: auth() });
	}
	if (!up.valid) throw new Error("validation: " + JSON.stringify(up.validation || up).slice(0, 1500));
	await call(`${addon}/versions/`, { method: "POST", headers: { ...auth(), "Content-Type": "application/json" }, body: JSON.stringify({ upload: up.uuid }) });
	return `sent ${version}`;
}

(async () => {
	const [chromeZip, firefoxZip] = process.argv.slice(2);
	// One store failing doesn't stop the other; the run is still marked as failed.
	for (const [name, run] of [["Chrome Web Store", () => chrome(chromeZip)], ["Firefox Add-ons", () => firefox(firefoxZip)]]) {
		try {
			console.log(`${name}: ${await run()}`);
		} catch (e) {
			console.error(`::error title=${name}::${e.message.replace(/\n/g, " ")}`);
			process.exitCode = 1;
		}
	}
})();
