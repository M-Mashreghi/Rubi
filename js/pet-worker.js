/* Sculpts a pet's body away from the page, so a new tab never waits for it (see js/pet-sculpt.js). */
import { sculptKind, lin } from "./pet-sculpt.js";
import { KINDS } from "./pet-kinds.js";

self.onmessage = ({ data: { id, kind } }) => {
	try {
		const { body, parts } = sculptKind(KINDS[kind](lin));
		const list = [body, ...parts], move = [];
		for (const m of list) for (const k in m) if (m[k]?.buffer) move.push(m[k].buffer);
		self.postMessage({ id, body, parts }, move);
	} catch (e) {
		self.postMessage({ id, error: String(e) });
	}
};
