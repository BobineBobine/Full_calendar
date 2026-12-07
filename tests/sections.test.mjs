// node tests/sections.test.mjs
import assert from 'node:assert/strict';
import { cells, renderTable, renderMarkdown, headingsOf, findHeading, sectionOf, headingLinkText } from '../js/markdown.js';

// Tableaux
assert.deepEqual(cells('| a | [[Note\\|alias]] | c |'), ['a', '[[Note|alias]]', 'c']);
assert.deepEqual(cells('|x|y|'), ['x', 'y']);
let h = renderTable(['| Réseau | Valeur |', '|:--|--:|', '| Lorient | 12 |', '| Brest |']);
assert.match(h, /<th style="text-align:right">Valeur<\/th>/);
assert.match(h, /<td>Brest<\/td><td style="text-align:right"><\/td>/); // ligne incomplète complétée
assert.match(renderTable(['| A |', '|---|', '| [[Note\\|Dupont]] |']), /<a class="wikilink" data-link="Note">Dupont<\/a>/);
h = renderMarkdown('Avant\n| a | b |\n|---|---|\n| 1 | 2 |\nAprès');
assert.match(h, /<p>Avant<\/p><div class="tbl"><table><thead><tr><th>a<\/th><th>b<\/th><\/tr><\/thead><tbody><tr><td>1<\/td><td>2<\/td><\/tr><\/tbody><\/table><\/div><p>Après<\/p>/);

// Titres et sections
const note = '---\ntitre: x\n---\n# Projet\nintro\n## Budget : 2027\nchiffres\n### Détail\nligne\n```\n# pas un titre\n```\n## Planning\njalons\n# Annexe\nfin';
assert.deepEqual(headingsOf(note).map(x => [x.level, x.text]), [[1, 'Projet'], [2, 'Budget : 2027'], [3, 'Détail'], [2, 'Planning'], [1, 'Annexe']]);
assert.equal(headingLinkText('Budget : 2027'), 'Budget 2027');
assert.equal(findHeading(note, 'budget 2027').text, 'Budget : 2027');
assert.equal(findHeading(note, 'Projet#Planning').text, 'Planning');
assert.equal(findHeading(note, 'detail').text, 'Détail');
assert.equal(findHeading(note, 'Inconnu'), null);
assert.equal(sectionOf(note, 'Budget 2027'), '## Budget : 2027\nchiffres\n### Détail\nligne\n```\n# pas un titre\n```');
assert.equal(sectionOf(note, 'Annexe'), '# Annexe\nfin');
assert.equal(sectionOf(note, 'Rien'), null);

// Liens vers une section : affichés « Note › Titre », ou « Titre » dans la même note
assert.match(renderMarkdown('[[Projet#Budget 2027]] et [[#Planning]]'), />Projet › Budget 2027<\/a> et <a class="wikilink" data-link="#Planning">Planning<\/a>/);
console.log('OK - tableaux et sections');
