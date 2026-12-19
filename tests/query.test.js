import test from 'node:test';
import assert from 'node:assert/strict';
import { asks, fold, matcher, parse } from '../public/js/query.js';
const hit = (q, text, all) => matcher(q, all)(fold(text));

test('words, commas and quotes', () => {
  assert.ok(hit('club book', 'Book club at Nora’s'));
  assert.ok(hit('dentist, doctor', 'Doctor visit') && hit('dentist, doctor', 'Dentist') && !hit('dentist, doctor', 'Yoga'));
  assert.ok(!hit('dentist, doctor', 'Doctor visit', true) && hit('dentist, doctor', 'Doctor and dentist', true));
  assert.ok(hit('"book club"', 'The BOOK  club') && !hit('"book club"', 'Club book') && !hit('"art"', 'Party') && hit('art', 'Party'));
  assert.ok(hit('“book club”', 'Book club'), 'curly quotes');
  assert.ok(hit('"Elm St, Cambridge"', '4 Elm St, Cambridge, MA') && !hit('"Elm St, Cambridge"', 'Elm St, Boston'));
  assert.ok(hit('"c++ (night)"', 'Learn C++ (night) class') && hit('"díaz"', 'Nora Diaz'));
});
test('unfinished and empty input', () => {
  assert.deepEqual([parse(''), parse(' , ,'), parse('""')], [[], [], []]);
  assert.ok(hit('"book cl', 'book cl ub') && hit(',', 'anything') && hit('dentist,', 'Dentist') && !hit('dentist,', 'Yoga'));
});
test('what Google is asked', () => {
  const f = (o, ...r) => asks({ text: '', who: '', place: '', notes: '', ...o }, ...r);
  assert.deepEqual(f({ text: 'dentist, "eye doctor"' }), ['dentist', 'eye doctor']);
  assert.deepEqual(f({ text: 'a, b', place: 'x' }), ['a x', 'b x']);
  assert.deepEqual(f({ text: 'a, b', place: 'x' }, true), ['a b x']);
  assert.deepEqual(f({ who: 'nora, jon' }, false, (t) => (t[0].value === 'jon' ? ['jon@x'] : [])), ['nora', 'jon', 'jon@x']);
  assert.deepEqual(f({ who: 'nora, jon' }, true, (t) => (t[0].value === 'jon' ? ['jon@x'] : [])), ['nora jon', 'nora jon@x']);
  assert.deepEqual(f({ text: 'a,b,c,d', place: 'v,w,x', notes: 'n' }), ['v n', 'w n', 'x n'], 'drops the longest list');
});
