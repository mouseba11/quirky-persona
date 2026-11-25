'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const api = require('./index.js');

const quirkyPersona = api;
const explain = api.explain;

function pinned(text, options) {
  const opts = Object.assign({}, options);
  opts.quirks = false;
  opts.config = Object.assign({ quirkFactor: 0 }, opts.config);
  return quirkyPersona(text, opts);
}

// ---------- the two shapes the package is built around ----------

const adams = pinned('', {
  config: {
    templates: ['{manner} {verb} {object} {voice}'],
    manners: ['coherently'],
    verbs: ['discombobulate'],
    objects: ['the themes'],
    voices: [{ id: 'douglas-adams', name: 'Douglas Adams', phrase: 'in the style of Douglas Adams' }],
  },
});
assert.deepStrictEqual(adams, {
  persona: 'Douglas Adams',
  instruction: 'Coherently discombobulate the themes in the style of Douglas Adams',
});

const professional = pinned('', {
  config: {
    templates: ['{verb} {object} {manner} and {voice}'],
    manners: ['succinctly'],
    verbs: ['combine'],
    objects: ['the text'],
    voices: [{ id: 'professional', name: 'Professional', phrase: 'professionally' }],
  },
});
assert.deepStrictEqual(professional, {
  persona: 'Professional',
  instruction: 'Combine the text succinctly and professionally',
});

// A string voice uses the same words for the name and the phrase.
const shorthand = pinned('', {
  config: {
    templates: ['{verb} {object} {manner} and {voice}'],
    manners: ['succinctly'],
    verbs: ['combine'],
    objects: ['the text'],
    voices: ['professionally'],
  },
});
assert.strictEqual(shorthand.persona, 'professionally');
assert.strictEqual(shorthand.instruction, 'Combine the text succinctly and professionally');

// {persona} is the name, {voice} is the phrase, and the first letter is capitalised.
const named = pinned('', {
  config: {
    templates: ['write as {persona}: {manner} {verb} {object}'],
    manners: ['quietly'],
    verbs: ['gather'],
    objects: ['the sources'],
    voices: [{ id: 'editor', name: 'Editor', phrase: 'in the manner of a careful editor' }],
  },
});
assert.deepStrictEqual(named, {
  persona: 'Editor',
  instruction: 'Write as Editor: quietly gather the sources',
});

// Empty slots collapse, and a missing name falls back to the phrase.
const gaps = pinned('', {
  config: {
    templates: ['{manner} {verb} {object} {voice}'],
    manners: ['clearly'],
    verbs: [],
    objects: ['the points'],
    voices: [{ phrase: 'in a neutral tone' }],
  },
});
assert.strictEqual(gaps.persona, 'in a neutral tone');
assert.strictEqual(gaps.instruction, 'Clearly the points in a neutral tone');

// An unknown placeholder is left as written.
const unknown = pinned('', {
  config: {
    templates: ['{manner} {nope}'],
    manners: ['plainly'],
    verbs: ['present'],
    objects: ['the text'],
    voices: [{ id: 'guide', name: 'Guide', phrase: 'as a clear guide' }],
  },
});
assert.strictEqual(unknown.instruction, 'Plainly {nope}');

// ---------- determinism and seed ----------

const sample = 'Lemurs move through the trees. Geometry describes flat space.';
assert.deepStrictEqual(
  quirkyPersona(sample, { seed: 'demo' }),
  quirkyPersona(sample, { seed: 'demo' }),
);
assert.deepStrictEqual(explain(sample, { seed: 0 }), explain(sample, { seed: '0' }));

const varied = new Set();
for (let i = 0; i < 12; i += 1) varied.add(quirkyPersona(sample, { seed: i }).instruction);
assert.ok(varied.size > 1, 'a different seed should be able to change the instruction');

// The text is part of the seed. Words beyond maxWords are not.
const longA = 'alpha beta recipe later-a';
const longB = 'alpha beta geometry later-b';
assert.strictEqual(
  explain(longA, { config: { maxWords: 2 } }).wordsUsed,
  2,
);
assert.strictEqual(explain(longA, { config: { maxWords: 2 } }).wordsIgnored, 2);
assert.deepStrictEqual(
  quirkyPersona(longA, { config: { maxWords: 2 } }),
  quirkyPersona(longB, { config: { maxWords: 2 } }),
);
const far = new Set([longA, longB, 'other words entirely', 'gamma delta epsilon'].map((text) => (
  quirkyPersona(text, {
    config: {
      maxWords: 32,
      manners: Array.from({ length: 32 }, (_, i) => `manner-${i}`),
      templates: ['{manner}'],
    },
  }).instruction
)));
assert.ok(far.size > 1, 'different text should be able to change the instruction');

// A non-number maxWords counts as no words.
assert.strictEqual(explain('one two', { config: { maxWords: 'nope' } }).wordsUsed, 0);

// Empty text still returns a persona and an instruction.
const bare = quirkyPersona('');
assert.ok(bare.persona);
assert.ok(bare.instruction);
assert.strictEqual(bare.instruction[0], bare.instruction[0].toLocaleUpperCase('en'));

// ---------- quirks ----------

const quirkConfig = {
  templates: ['{voice}'],
  voices: [{ id: 'professional', name: 'Professional', phrase: 'professionally' }],
  quirkyVoices: [{ id: 'douglas-adams', name: 'Douglas Adams', phrase: 'in the style of Douglas Adams' }],
  quirkFactor: 1,
};

let quirkyHits = 0;
let plainHits = 0;
for (let i = 0; i < 80; i += 1) {
  const made = explain('a short note', { quirks: true, seed: i, config: quirkConfig });
  if (made.voiceId === 'douglas-adams') quirkyHits += 1;
  if (made.voiceId === 'professional') plainHits += 1;
  assert.strictEqual(made.quirksMode, true);
  assert.strictEqual(made.quirky, true);
}
assert.ok(quirkyHits > 0, 'quirk factor 1 should be able to pick a quirky voice');
assert.ok(plainHits > 0, 'plain voices stay in the pool when the quirk roll hits');

for (let i = 0; i < 40; i += 1) {
  const made = explain('a short note', { quirks: true, seed: i, config: Object.assign({}, quirkConfig, { quirkFactor: 0 }) });
  assert.strictEqual(made.quirky, false);
  assert.strictEqual(made.voiceId, 'professional');
}

// options.quirks overrides the config, and a factor that is not a number counts as 0.
const forcedOff = explain('', { quirks: false, seed: 1, config: Object.assign({ quirks: true }, quirkConfig) });
assert.strictEqual(forcedOff.quirksMode, false);
assert.strictEqual(forcedOff.voiceId, 'professional');
const badFactor = explain('', { quirks: true, seed: 1, config: Object.assign({}, quirkConfig, { quirkFactor: 'often' }) });
assert.strictEqual(badFactor.quirkFactor, 0);
assert.strictEqual(badFactor.quirky, false);

// Quirky templates join the pool only on a quirky roll.
const shapes = {
  templates: ['plain {manner}'],
  quirkyTemplates: ['quirky {manner}'],
  manners: ['briefly'],
  quirkFactor: 1,
};
assert.strictEqual(explain('', { quirks: false, config: shapes }).template, 'plain {manner}');
assert.strictEqual(explain('', { quirks: true, seed: 3, config: shapes }).quirky, true);
const seenShapes = new Set();
for (let i = 0; i < 30; i += 1) seenShapes.add(explain('', { quirks: true, seed: i, config: shapes }).template);
assert.ok(seenShapes.has('plain {manner}'));
assert.ok(seenShapes.has('quirky {manner}'));

// ---------- explain matches the public result ----------

const full = explain(sample, { seed: 'demo', quirks: true });
assert.deepStrictEqual(quirkyPersona(sample, { seed: 'demo', quirks: true }), {
  persona: full.persona,
  instruction: full.instruction,
});
assert.strictEqual(full.lang, 'en');
assert.strictEqual(full.seed, 'demo');
assert.ok(full.template.includes('{'));
assert.ok(full.wordsUsed > 0);

// ---------- languages ----------

for (const lang of ['en', 'de', 'es']) {
  const made = explain(sample, { lang, seed: 'pack' });
  assert.strictEqual(made.lang, lang);
  assert.ok(made.persona, lang);
  assert.ok(made.instruction, lang);
  assert.strictEqual(made.instruction[0], made.instruction[0].toLocaleUpperCase('en'));
}

assert.throws(() => quirkyPersona('', { lang: 'nope' }), /invalid language code/);
assert.throws(() => quirkyPersona('', { lang: 'xx' }), /unknown language/);

// A config file path is read on the call.
const file = path.join(os.tmpdir(), `quirky-persona-${process.pid}.json`);
fs.writeFileSync(file, JSON.stringify({
  templates: ['{verb} {object}'],
  verbs: ['gather'],
  objects: ['the sources'],
  voices: [],
}));
try {
  assert.deepStrictEqual(quirkyPersona('ignored', { config: file }), {
    persona: '',
    instruction: 'Gather the sources',
  });
} finally {
  fs.unlinkSync(file);
}

// No plain template is an error. The defaults are not.
assert.throws(() => quirkyPersona('', { config: { templates: [] } }), /config\.templates/);
assert.throws(() => quirkyPersona('', { config: { templates: ['  '] } }), /config\.templates/);
assert.doesNotThrow(() => quirkyPersona(''));

// ---------- title matching ----------

const matchConfig = {
  patternSpread: 1,
  sharedFactor: 0,
  minScore: 0,
  stopWords: ['the', 'of', 'a', 'an', 'and', 'through'],
  patterns: [
    {
      id: 'history',
      triggers: ['history', 'years'],
      templates: ['{persona}'],
      voices: [{ id: 'historian', name: 'Historian', phrase: 'as a historian' }],
    },
    {
      id: 'comparison',
      triggers: ['compare', 'comparison'],
      templates: ['{persona}'],
      voices: [{ id: 'judge', name: 'Judge', phrase: 'as a judge' }],
    },
    {
      id: 'default',
      triggers: [],
      templates: ['{persona}'],
      voices: [{ id: 'editor', name: 'Editor', phrase: 'as an editor' }],
    },
  ],
  voices: [{ id: 'unused', name: 'Unused', phrase: 'unused' }],
};

assert.strictEqual(explain('The History of Lemurs', { config: matchConfig }).pattern, 'history');
assert.strictEqual(explain('The History of Lemurs', { config: matchConfig }).persona, 'Historian');
assert.strictEqual(explain('The History of Lemurs', { config: matchConfig }).usedFallback, false);
assert.ok(explain('The History of Lemurs', { config: matchConfig }).score > 0);
assert.strictEqual(explain('How Lemurs and Geometry Compare', { config: matchConfig }).pattern, 'comparison');
assert.strictEqual(explain('Lemurs Compared', { config: matchConfig }).pattern, 'comparison');
assert.strictEqual(explain('A short account through the years', { config: matchConfig }).pattern, 'history');
const rewritten = explain('Lemurs are wonderful', { config: matchConfig });
assert.strictEqual(rewritten.usedFallback, true);
assert.strictEqual(rewritten.pattern, 'default');
assert.strictEqual(rewritten.score, 0);
assert.strictEqual(rewritten.persona, 'Editor');

// A custom pattern set does not keep the pack's shared templates unless they are passed.
const onlyHistory = explain('The History of Lemurs', {
  config: {
    sharedFactor: 1,
    patterns: [{
      id: 'history',
      triggers: ['history'],
      templates: ['pattern {persona}'],
      voices: [{ id: 'historian', name: 'Historian', phrase: 'as a historian' }],
    }],
  },
});
assert.strictEqual(onlyHistory.template, 'pattern {persona}');
assert.strictEqual(onlyHistory.sharedTemplate, false);
assert.strictEqual(onlyHistory.persona, 'Historian');

// Passing templates beside patterns makes those templates the shared pool.
const sharedHit = explain('The History of Lemurs', {
  seed: 'shared',
  config: {
    sharedFactor: 1,
    templates: ['shared {persona}'],
    patterns: [{
      id: 'history',
      triggers: ['history'],
      templates: ['pattern {persona}'],
    }],
    voices: [{ id: 'editor', name: 'Editor', phrase: 'as an editor' }],
  },
});
assert.strictEqual(sharedHit.sharedTemplate, true);
assert.strictEqual(sharedHit.template, 'shared {persona}');
assert.strictEqual(sharedHit.persona, 'Editor');

// Supplying patterns with an empty template list is an error. An empty pattern list is too.
assert.throws(() => quirkyPersona('History', { config: { patterns: [{ id: 'history', templates: [] }] } }), /patterns\[0\]/);
assert.throws(() => quirkyPersona('History', { config: { patterns: [] } }), /config\.patterns/);

// The shipped packs follow a slugger-style title onto the matching stance.
assert.strictEqual(explain('The History of Lemurs', { config: { patternSpread: 1, sharedFactor: 0 } }).pattern, 'history');
assert.strictEqual(explain('How Do Lemurs and Geometry Compare?', { config: { patternSpread: 1, sharedFactor: 0 } }).pattern, 'comparison');
assert.strictEqual(explain('A Beginner\'s Guide to Lemurs', { config: { patternSpread: 1, sharedFactor: 0 } }).pattern, 'howto');
const edited = explain('A short account of lemurs through the years', { config: { patternSpread: 1, sharedFactor: 0 } });
assert.strictEqual(edited.pattern, 'history');
const plainTitle = explain('Lemurs', { config: { patternSpread: 1, sharedFactor: 0 } });
assert.strictEqual(plainTitle.usedFallback, true);
assert.strictEqual(plainTitle.pattern, 'default');
assert.strictEqual(explain('Die Geschichte von Lemuren', { lang: 'de', config: { patternSpread: 1, sharedFactor: 0 } }).pattern, 'history');
assert.strictEqual(explain('La historia de los lémures', { lang: 'es', config: { patternSpread: 1, sharedFactor: 0 } }).pattern, 'history');
assert.strictEqual(explain('Lemuren Vergleich', { lang: 'de', config: { patternSpread: 1, sharedFactor: 0 } }).pattern, 'comparison');
assert.strictEqual(explain('Comparación de lémures', { lang: 'es', config: { patternSpread: 1, sharedFactor: 0 } }).pattern, 'comparison');

// ---------- default packs ----------

const en = require('./langs/en.json');
const de = require('./langs/de.json');
const es = require('./langs/es.json');

function voicesOk(list, label) {
  assert.ok(Array.isArray(list) && list.length, label);
  list.forEach((voice) => {
    assert.ok(voice.id && voice.name && voice.phrase, `${label} ${JSON.stringify(voice)}`);
  });
}

function templatesOf(pack) {
  const lists = [].concat(pack.templates || [], pack.quirkyTemplates || []);
  (pack.patterns || []).forEach((pattern) => {
    lists.push.apply(lists, pattern.templates || []);
    lists.push.apply(lists, pattern.quirkyTemplates || []);
  });
  return lists;
}

for (const [pack, label] of [[en, 'en'], [de, 'de'], [es, 'es']]) {
  assert.ok(pack.templates.length >= 1, label);
  assert.ok(Array.isArray(pack.patterns) && pack.patterns.length >= 2, label);
  assert.ok(pack.patterns.some((pattern) => !pattern.triggers || pattern.triggers.length === 0), `${label} generic`);
  assert.ok(pack.manners.length >= 4, label);
  assert.ok(pack.verbs.length >= 4, label);
  assert.ok(pack.objects.length >= 3, label);
  voicesOk(pack.voices, label);
  voicesOk(pack.quirkyVoices, label);
  pack.patterns.forEach((pattern) => {
    assert.ok(pattern.id, label);
    assert.ok(pattern.templates && pattern.templates.length, `${label} ${pattern.id}`);
    if (pattern.voices) voicesOk(pattern.voices, `${label} ${pattern.id}`);
    if (pattern.quirkyVoices) voicesOk(pattern.quirkyVoices, `${label} ${pattern.id}`);
  });
  templatesOf(pack).forEach((template) => {
    const unknown = (template.match(/\{[^}]+\}/g) || []).filter((token) => !/^\{(manner|verb|object|voice|persona)\}$/.test(token));
    assert.deepStrictEqual(unknown, [], `${label} ${template}`);
  });
}

// With the quirk roll held off, a quirky-only voice never appears.
const plainIds = new Set(en.voices.map((voice) => voice.id));
for (let i = 0; i < 200; i += 1) {
  const made = explain(sample, { quirks: true, seed: i, config: { quirkFactor: 0 } });
  assert.ok(plainIds.has(made.voiceId), made.voiceId);
  assert.strictEqual(made.quirky, false);
}

// With the quirk roll always on, both pools show up, and the instructions vary.
const quirkyIds = new Set(en.quirkyVoices.map((voice) => voice.id));
let sawPlain = false;
let sawQuirky = false;
const instructions = new Set();
for (let i = 0; i < 300; i += 1) {
  const made = explain(sample, { quirks: true, seed: `survey-${i}`, config: { quirkFactor: 1 } });
  instructions.add(made.instruction);
  if (plainIds.has(made.voiceId)) sawPlain = true;
  if (quirkyIds.has(made.voiceId)) sawQuirky = true;
  assert.strictEqual(made.quirky, true);
}
assert.ok(sawPlain);
assert.ok(sawQuirky);
assert.ok(instructions.size >= 150, `expected variety, got ${instructions.size}`);

// README quick start. These are real output of the default English pack.
const quickText = 'Lemurs are primates from Madagascar. They move through the trees by grasping and leaping.';
assert.deepStrictEqual(quirkyPersona(quickText), {
  persona: 'Reporter',
  instruction: 'Present the paragraphs succinctly and in a neutral tone',
});
assert.deepStrictEqual(quirkyPersona(quickText, { quirks: true, seed: 2 }), {
  persona: 'Footnote',
  instruction: 'Connect the text quietly and as a footnote that got ideas',
});
assert.deepStrictEqual(
  {
    persona: explain(quickText, { seed: 'demo' }).persona,
    instruction: explain(quickText, { seed: 'demo' }).instruction,
    pattern: explain(quickText, { seed: 'demo' }).pattern,
    usedFallback: explain(quickText, { seed: 'demo' }).usedFallback,
  },
  {
    persona: 'Editor',
    instruction: 'Quietly summarise the points in the manner of a careful editor',
    pattern: 'default',
    usedFallback: true,
  },
);

// A slugger-style title selects the matching stance. An edit that keeps a framing word still matches.
const historyTitle = 'The History of Lemurs';
assert.deepStrictEqual(quirkyPersona(historyTitle), {
  persona: 'Historian',
  instruction: 'Recount the history this title names carefully and as a historian',
});
assert.deepStrictEqual(quirkyPersona(historyTitle, { quirks: true, seed: 2 }), {
  persona: 'Nature documentary',
  instruction: 'Follow the years this title spans quietly and as a nature documentary',
});
const historyDemo = explain(historyTitle, { seed: 'demo' });
assert.strictEqual(historyDemo.pattern, 'history');
assert.strictEqual(historyDemo.usedFallback, false);
assert.strictEqual(historyDemo.sharedTemplate, true);
assert.strictEqual(historyDemo.persona, 'Historian');
assert.strictEqual(historyDemo.instruction, 'Recount the history this title names plainly and as a historian');
assert.strictEqual(historyDemo.object, 'the history this title names');
assert.ok(historyDemo.score > 0);
assert.ok(historyDemo.scores[0].id === 'history');

// A slugger {n} string selects the list. 7, 101 and a year are not in that list.
const counted = explain("3 Things You Didn't Know About Lemurs");
assert.strictEqual(counted.pattern, 'list');
assert.strictEqual(counted.usedFallback, false);
assert.strictEqual(counted.score, 1);
assert.strictEqual(counted.persona, 'List editor');
assert.strictEqual(counted.instruction, 'Line up the items this title lines up briefly and as a list editor');
assert.strictEqual(explain("Two Things You Didn't Know About Lemurs").pattern, 'list');
assert.strictEqual(explain("Three Things You Didn't Know About Lemurs").pattern, 'list');
assert.strictEqual(explain("Five Things You Didn't Know About Lemurs").pattern, 'list');
assert.strictEqual(explain("7 Things You Didn't Know About Lemurs").usedFallback, true);
assert.strictEqual(explain('Lemurs 101').pattern, 'essentials');
assert.strictEqual(explain('Lemurs in 1920').usedFallback, true);

// A "how to ... in 3 easy steps" title has a count, and still gets the instructor. The howto pattern is
// marked outranksCount, so a match on one of its triggers keeps the count from selecting the list.
['How to Master Lemurs in 3 Easy Steps', 'Lemurs in Two Easy Steps', '3 Easy Steps to Getting Started with Lemurs',
  'How to Get Started with Lemurs in 5 Steps', 'How to Pair Lemurs with Geometry in 3 Easy Steps'].forEach((title) => {
  const steps = explain(title);
  assert.strictEqual(steps.pattern, 'howto', title);
  assert.strictEqual(steps.persona, 'Instructor', title);
  assert.strictEqual(steps.usedFallback, false, title);
  assert.ok(steps.score > 0 && steps.score < 1, `${title}: score ${steps.score}`);
});
// "easy" is a tips trigger. With a count, only the outranking pattern competes, so tips cannot take the title.
for (let i = 0; i < 100; i++) {
  assert.strictEqual(explain('Lemurs in 3 Easy Steps', { seed: 's' + i }).pattern, 'howto');
}
// Without a how-to word the count still selects the list, and without a count nothing changes.
assert.strictEqual(explain('5 Tips for Lemurs').pattern, 'list');
assert.strictEqual(explain('Top 5 Lemurs Picks').pattern, 'list');
assert.strictEqual(explain('How to Master Lemurs').pattern, 'howto');
assert.strictEqual(explain('How to Master Lemurs').score < 1, true);
// German and Spanish titles that slugger writes for the same frame.
assert.strictEqual(explain('Lemuren meistern in 3 einfachen Schritten', { lang: 'de' }).pattern, 'howto');
assert.strictEqual(explain('3 einfache Schritte zum Einstieg in Lemuren', { lang: 'de' }).pattern, 'howto');
assert.strictEqual(explain('Como dominar lemures en 3 sencillos pasos', { lang: 'es' }).pattern, 'howto');
assert.strictEqual(explain('3 cosas que saber sobre lemures', { lang: 'es' }).pattern, 'list');
// The scientific and academic title families quirky-slugger writes each have a stance.
const academic = {
  method: ['A Method for Lemurs', 'Lemurs: The Method', 'Measuring Lemurs', 'The Protocol for Lemurs', 'Methods in Lemurs'],
  finding: ['The Findings on Lemurs', 'Lemurs: The Results', 'Evidence for Lemurs', 'What Was Found: Lemurs', 'Lemurs: The Outcome'],
  survey: ['A Survey of Lemurs', 'Lemurs: The Literature', 'A Survey of the Literature on Lemurs', 'Lemurs: What Has Been Published', 'Surveying Lemurs'],
  case: ['A Clinical Study of Lemurs', 'Lemurs: A Clinical Note', 'The Clinical Profile of Lemurs', 'Lemurs: Presentation and Course', 'Clinical Notes: Lemurs'],
  opinion: ['The Case for Lemurs'],
  definition: ['Lemurs: What It Means', 'Lemurs: A Definition', 'Defining Lemurs', 'The Meaning of Lemurs']
};
Object.entries(academic).forEach(([id, titles]) => {
  titles.forEach((title) => {
    for (let i = 0; i < 20; i++) assert.strictEqual(explain(title, { seed: 's' + i }).pattern, id, title);
  });
});
assert.strictEqual(explain('A Clinical Study of Lemurs').persona, 'Clinician');
assert.strictEqual(explain('Defining Lemurs').persona, 'Lexicographer');
assert.strictEqual(explain('The Findings on Lemurs').persona, 'Researcher');
assert.strictEqual(explain('A Survey of Lemurs').persona, 'Scholar');
assert.strictEqual(explain('A Method for Lemurs').persona, 'Methodologist');
// A product review is still a review, and a literature title is a survey.
assert.strictEqual(explain('Lemurs Review', { config: { patternSpread: 1 } }).pattern, 'review');
assert.strictEqual(explain('A Survey of the Literature on Lemurs', { config: { patternSpread: 1 } }).pattern, 'survey');
assert.strictEqual(explain('Lemurs: Is It Worth It?', { config: { patternSpread: 1 } }).pattern, 'review');
assert.strictEqual(explain('The Mechanism of Lemurs', { config: { patternSpread: 1 } }).pattern, 'science');
assert.strictEqual(explain('Lemurs: A Quantitative Look', { config: { patternSpread: 1 } }).pattern, 'statistics');
assert.strictEqual(explain('A Brief Introduction to Lemurs', { config: { patternSpread: 1 } }).pattern, 'essentials');
// German and Spanish titles in the same families.
assert.strictEqual(explain('Eine Fallstudie zu Lemuren', { lang: 'de' }).pattern, 'case');
assert.strictEqual(explain('Lemuren: Die Ergebnisse', { lang: 'de' }).pattern, 'finding');
assert.strictEqual(explain('Lemuren: Eine Definition', { lang: 'de' }).pattern, 'definition');
assert.strictEqual(explain('Lemuren: Die Literatur', { lang: 'de' }).pattern, 'survey');
assert.strictEqual(explain('Un estudio de caso sobre lemures', { lang: 'es' }).pattern, 'case');
assert.strictEqual(explain('Lemures: Los resultados', { lang: 'es' }).pattern, 'finding');
assert.strictEqual(explain('Definiendo lemures', { lang: 'es' }).pattern, 'definition');
assert.strictEqual(explain('Un panorama de lemures', { lang: 'es' }).pattern, 'survey');
// The flag is configurable: a custom pattern can opt in, and one that does not keeps the old behaviour.
{
  const cfg = (outranksCount) => ({
    patterns: [
      { id: 'steps', triggers: ['steps'], templates: ['{verb} {object} {voice}'], verbs: ['teach'], objects: ['the steps'], voices: [{ id: 'i', name: 'Instructor', phrase: 'as an instructor' }], outranksCount },
      { id: 'counted', numbered: true, triggers: ['best'], templates: ['{verb} {object} {voice}'], verbs: ['rank'], objects: ['the items'], voices: [{ id: 'l', name: 'Lister', phrase: 'as a lister' }] },
      { id: 'other', triggers: [], templates: ['{verb} {object} {voice}'], verbs: ['read'], objects: ['it'], voices: [{ id: 'o', name: 'Reader', phrase: 'as a reader' }] }
    ]
  });
  assert.strictEqual(explain('Lemurs in 3 Steps', { config: cfg(true) }).pattern, 'steps');
  assert.strictEqual(explain('Lemurs in 3 Steps', { config: cfg(undefined) }).pattern, 'counted');
  assert.strictEqual(explain('Lemurs in 3 Steps', { config: cfg('yes') }).pattern, 'counted');
}

console.log('all tests passed');
