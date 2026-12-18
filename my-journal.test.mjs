// Tests for the logic in plugin.js. Run: node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('./plugin.js', import.meta.url), 'utf8');
const { Plugin, parseLogLine, parseMindLine, groupByDay, formatDay } = new Function(
	'AppPlugin',
	`${src}\nreturn { Plugin, parseLogLine, parseMindLine, groupByDay, formatDay };`,
)(class {});

const PAGE = 'S-JOURNAL-P0-0-20261214';
const names = { ref: (guid) => ({ P1: 'Person Name' })[guid] || null, user: () => null };
const time = (t) => ({ type: 'datetime', text: { d: '', t: { t, tz: 37 }, formatted: 'x' } });
const date = (d) => ({ type: 'datetime', text: { d, formatted: 'x' } });
const text = (value) => ({ type: 'text', text: value });
const tag = { type: 'hashtag', text: '#on-my-mind' };
const line = (segments, parent_guid = PAGE, guid = 'L') => ({ guid, parent_guid, segments });

test('log: accepts HHMM and HHMMSS and resolves refs in both forms', () => {
	assert.equal(parseLogLine(line([time('1630'), text(' PM')]), PAGE, names).text, 'PM');
	for (const ref of ['P1', { guid: 'P1' }]) {
		const entry = parseLogLine(line([time('163910'), text(' '), { type: 'ref', text: ref }]), PAGE, names);
		assert.equal(entry.text, 'Person Name');
		assert.equal(entry.day, '20261214');
	}
});

test('log: skips tasks with a due date, nested lines and empty lines', () => {
	assert.equal(parseLogLine(line([text('Call '), date('20261215')]), PAGE, names), null);
	assert.equal(parseLogLine(line([date('20261215'), text(' Call')]), PAGE, names), null);
	assert.equal(parseLogLine(line([time('0900'), text(' x')], 'OTHER'), PAGE, names), null);
	assert.equal(parseLogLine(line([]), PAGE, names), null);
});

test('mind: uses the date in the line and strips hashtag, date and separators', () => {
	const entry = parseMindLine(line([tag, text(' · '), date('20250617'), text(' · Text · rest')], 'X'), 'NOTES', names);
	assert.equal(entry.day, '20250617');
	assert.equal(entry.text, 'Text · rest');
});

test('mind: without a date uses the Journal page, otherwise skips', () => {
	assert.equal(parseMindLine(line([tag, text(' Hello')]), PAGE, names).day, '20261214');
	assert.equal(parseMindLine(line([tag, text(' Hello')]), 'NOTES', names), null);
	assert.equal(parseMindLine(line([text('Hello')]), PAGE, names), null);
});

test('newest day first, earliest time first, page order without times', () => {
	const days = groupByDay([
		{ day: '20250617', guid: 'a' },
		{ day: '20261214', time: '163910', guid: 'c' },
		{ day: '20261214', time: '0903', guid: 'd' },
		{ day: '20261206', guid: 'z' },
		{ day: '20261206', guid: 'b' },
	]);
	assert.deepEqual(days.map((d) => d.day), ['20261214', '20261206', '20250617']);
	assert.deepEqual(days[0].rows.map((e) => e.guid), ['d', 'c']);
	assert.deepEqual(days[1].rows.map((e) => e.guid), ['z', 'b']);
});

test('date in English', () => {
	assert.equal(formatDay('20261214'), 'Monday 14 December 2026');
});

test("on load registers two views and two commands, with no sidebar item and no reads", () => {
	const calls = [];
	const plugin = new Plugin();
	plugin.ui = new Proxy({}, { get: (_, name) => () => calls.push(name) });
	plugin.data = new Proxy({}, { get: (_, name) => assert.fail(`data.${String(name)} read on load`) });
	plugin.onLoad();
	assert.deepEqual(calls, [
		'registerCustomPanelType',
		'addCommandPaletteCommand',
		'registerCustomPanelType',
		'addCommandPaletteCommand',
	]);
});
