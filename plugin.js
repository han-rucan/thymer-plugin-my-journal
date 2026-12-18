/**
 * My Journal: two views grouped by day, one for log lines and one for #on-my-mind.
 * Both open from the Command Palette (Ctrl+P).
 * Read-only: it only uses the SDK's read and navigation methods.
 */

const HASHTAG = '#on-my-mind';
// searchByQuery stops at 100 results unless a limit is passed.
const MAX_RESULTS = 100000;

const VIEWS = [
	{ id: 'my-journal-log', title: 'My Journal: Log', icon: 'ti-clock', load: 'loadLogs' },
	{ id: 'my-journal-on-my-mind', title: 'My Journal: On my mind', icon: 'ti-notebook', load: 'loadMinds' },
];

const CSS = `
.my-journal { height: 100%; overflow-y: auto; box-sizing: border-box; padding: 16px 24px 48px; color: var(--text-default); }
.my-journal-inner { max-width: 820px; margin: 0 auto; }
.my-journal-bar { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.my-journal-status, .my-journal-time { color: var(--text-muted); }
.my-journal-day { margin: 24px 0 6px; font-size: 1.1em; font-weight: 600; }
.my-journal-row { display: flex; gap: 12px; padding: 4px 8px; border-radius: 4px; cursor: pointer; }
.my-journal-row::before { content: "•"; flex: none; color: var(--text-muted); }
.my-journal-row:hover, .my-journal-row:focus-visible { background: var(--bg-hover, var(--sidebar-bg-hover)); }
.my-journal-time { flex: none; font-variant-numeric: tabular-nums; }
.my-journal-text { min-width: 0; overflow-wrap: anywhere; }
`;

/** A valid "YYYYMMDD", otherwise null. */
function validDay(value) {
	return typeof value === 'string' && /^\d{8}$/.test(value) ? value : null;
}

/** Day of a Journal page, taken from the end of its guid (...-20261214). */
function dayFromJournalGuid(guid) {
	const match = /-(\d{8})$/.exec(guid || '');
	return match ? match[1] : null;
}

/** "HHMM" or "HHMMSS" -> "HHMMSS", so times sort correctly. */
function timeKey(time) {
	return time.padEnd(6, '0');
}

function formatTime(time) {
	return `${time.slice(0, 2)}:${time.slice(2, 4)}`;
}

/** "20261214" -> "Monday 14 December 2026" */
function formatDay(day) {
	const date = new Date(Number(day.slice(0, 4)), Number(day.slice(4, 6)) - 1, Number(day.slice(6, 8)));
	const part = (options) => date.toLocaleDateString('en-GB', options);
	return `${part({ weekday: 'long' })} ${part({ day: 'numeric', month: 'long', year: 'numeric' })}`;
}

/** Time ("HHMM[SS]") if the line starts with a time-only datetime, otherwise null. */
function logTime(segments) {
	const first = segments && segments[0];
	if (!first || first.type !== 'datetime' || !first.text || first.text.d) return null;
	const time = first.text.t && first.text.t.t;
	return typeof time === 'string' && /^\d{4}(\d{2})?$/.test(time) ? time : null;
}

/** Readable text of the segments. `names` resolves page and user guids. */
function segmentsToText(segments, names) {
	return segments
		.map(({ type, text }) => {
			if (type === 'ref') {
				const guid = typeof text === 'string' ? text : text && text.guid;
				return (text && text.title) || names.ref(guid) || '(page not found)';
			}
			if (type === 'mention') return `@${names.user(text) || 'user'}`;
			if (type === 'datetime') return (text && text.formatted) || '';
			if (type === 'linkobj') return (text && (text.title || text.link)) || '';
			if (type === 'icon') return '';
			return typeof text === 'string' ? text : '';
		})
		.join('')
		.replace(/\s+/g, ' ')
		.trim();
}

/** Log entry, or null. Only top-level lines of the page count. */
function parseLogLine(line, recordGuid, names) {
	const day = dayFromJournalGuid(recordGuid);
	const time = logTime(line.segments);
	const topLevel = !line.parent_guid || line.parent_guid === recordGuid;
	if (!day || !time || !topLevel) return null;
	return { guid: line.guid, recordGuid, day, time, text: segmentsToText(line.segments.slice(1), names) };
}

/** #on-my-mind entry, or null if the hashtag or the day is missing. */
function parseMindLine(line, recordGuid, names) {
	const segments = line.segments || [];
	const tag = segments.find((s) => s.type === 'hashtag' && s.text === HASHTAG);
	if (!tag) return null;
	const date = segments.find((s) => s.type === 'datetime' && s.text && validDay(s.text.d));
	const day = date ? date.text.d : dayFromJournalGuid(recordGuid);
	if (!day) return null;
	const rest = segments.filter((s) => s !== tag && s !== date);
	const text = segmentsToText(rest, names).replace(/^[\s·]+|[\s·]+$/g, '');
	return { guid: line.guid, recordGuid, day, text };
}

/** Newest day first; within a day, earliest time first (without times: page order). */
function groupByDay(entries) {
	const days = new Map();
	for (const entry of entries) {
		if (!days.has(entry.day)) days.set(entry.day, []);
		days.get(entry.day).push(entry);
	}
	return [...days.entries()]
		.sort(([a], [b]) => b.localeCompare(a))
		.map(([day, rows]) => ({
			day,
			rows: rows.sort((a, b) => timeKey(a.time || '').localeCompare(timeKey(b.time || ''))),
		}));
}

class Plugin extends AppPlugin {
	onLoad() {
		for (const view of VIEWS) {
			this.ui.registerCustomPanelType(view.id, (panel) => this.openView(panel, view));
			this.ui.addCommandPaletteCommand({
				label: view.title,
				icon: view.icon,
				onSelected: () => this.showPanel(view.id),
			});
		}
	}

	async showPanel(viewId) {
		const panel = this.ui.getActivePanel() || (await this.ui.createPanel());
		if (panel) panel.navigateToCustomType(viewId);
	}

	openView(panel, view) {
		const root = panel.getElement();
		if (!root) return;
		if (!this.cssInjected) {
			this.ui.injectCSS(CSS);
			this.cssInjected = true;
		}
		panel.setTitle(view.title);

		const container = this.el('div', 'my-journal');
		const inner = this.el('div', 'my-journal-inner');
		const bar = this.el('div', 'my-journal-bar');
		const status = this.el('span', 'my-journal-status');
		const list = this.el('div', 'my-journal-list');
		let loading = false;

		const refresh = async () => {
			if (loading) return;
			loading = true;
			status.textContent = 'Loading…';
			const start = performance.now();
			try {
				const entries = await this[view.load](this.nameResolver());
				this.renderDays(list, groupByDay(entries), panel);
				const ms = Math.round(performance.now() - start);
				status.textContent = `${entries.length} lines · read in ${ms} ms`;
			} catch (error) {
				console.error('[My Journal]', error);
				status.textContent = `Could not read the lines: ${error.message || error}`;
			} finally {
				loading = false;
			}
		};

		bar.append(status, this.ui.createButton({ icon: 'ti-refresh', label: 'Refresh', onClick: refresh }));
		inner.append(bar, list);
		container.append(inner);
		root.replaceChildren(container);
		refresh();
	}

	async loadLogs(names) {
		const collections = await this.data.getAllCollections();
		const journal = collections.find((collection) => collection.isJournalPlugin());
		if (!journal) throw new Error('Journal collection not found');
		const records = await journal.getAllRecords();
		const pages = await Promise.all(
			records.map(async (record) => {
				// false: do not follow references to other pages.
				const lines = await record.getLineItems(false);
				return lines.map((line) => parseLogLine(line, record.guid, names));
			}),
		);
		return pages.flat().filter(Boolean);
	}

	async loadMinds(names) {
		const result = await this.data.searchByQuery(HASHTAG, MAX_RESULTS);
		if (result.error) throw new Error(result.error);
		// Search only tells us which pages to read: its order is not the order of the lines on the page.
		const records = new Map();
		for (const line of result.lines) {
			const record = line.getRecord();
			if (record) records.set(record.guid, record);
		}
		const pages = await Promise.all(
			[...records.values()].map(async (record) => {
				const lines = await record.getLineItems(false);
				return lines.map((line) => parseMindLine(line, record.guid, names));
			}),
		);
		return pages.flat().filter(Boolean);
	}

	nameResolver() {
		let users = null;
		return {
			ref: (guid) => (guid && this.data.getRecord(guid)?.getName()) || null,
			user: (guid) => {
				users = users || this.data.getActiveUsers();
				return users.find((user) => user.guid === guid)?.getDisplayName() || null;
			},
		};
	}

	renderDays(list, days, panel) {
		const nodes = [];
		for (const { day, rows } of days) {
			nodes.push(this.el('div', 'my-journal-day', formatDay(day)));
			for (const entry of rows) nodes.push(this.renderRow(entry, panel));
		}
		if (!nodes.length) nodes.push(this.el('p', 'my-journal-status', 'No lines found.'));
		list.replaceChildren(...nodes);
	}

	renderRow(entry, panel) {
		const row = this.el('div', 'my-journal-row');
		row.tabIndex = 0;
		row.setAttribute('role', 'link');
		if (entry.time) row.append(this.el('span', 'my-journal-time', formatTime(entry.time)));
		row.append(this.el('span', 'my-journal-text', entry.text));
		row.addEventListener('click', () => this.openSource(entry, panel));
		row.addEventListener('keydown', (event) => {
			if (event.key === 'Enter') this.openSource(entry, panel);
		});
		return row;
	}

	/** Opens the source page at the line; if the line is not found, opens the page. */
	async openSource(entry, panel) {
		const found = await panel.navigateTo({ itemGuid: entry.guid, highlight: true });
		if (found === false) {
			panel.navigateTo({
				type: 'edit_panel',
				rootId: entry.recordGuid,
				subId: null,
				workspaceGuid: this.getWorkspaceGuid(),
			});
		}
	}

	el(tag, className, text) {
		const node = document.createElement(tag);
		node.className = className;
		if (text) node.textContent = text;
		return node;
	}
}
