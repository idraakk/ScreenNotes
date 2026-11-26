import test from 'node:test';
import assert from 'node:assert/strict';
import '../extension/dictation.js';

const { formatTranscript, formatQuestion, matchTopic, polishNote, formatDictatedNote } = globalThis.ScreenNotesDictation;

test('formats spoken OSI list numbers and preserves item text', () => {
  const expected = '# The 7 layers of OSI model:\n1. Application layer.\n2. Presentation layer.\n3. Session layer.\n4. Transport layer.\n5. Network layer.\n6. Data link layer.\n7. Physical layer.';
  const transcript = 'The 7 layers of OSI model 0.1 application layer 0.2 presentation layer 0.3 session layer 0.4 transport layer 0.5 network layer 0.6 data link layer 0.7 physical layer.';
  assert.equal(formatTranscript(transcript, 4000), expected);
  const spoken = transcript.replace(/0\.(\d+)/g, (_, digit) =>
    'zero dot ' + ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven'][Number(digit)] + '.');
  assert.equal(formatTranscript(spoken, 4000), expected);
  assert.equal(formatTranscript(expected, 4000), expected);
});

test('keeps decimal measurements and recognizes explicit nested commands', () => {
  for (const plain of ['The margin is zero point one.', 'The values are 0.1 metres and 0.2 metres.', 'It ranges from 0.1 to 0.2.']) {
    assert.equal(formatTranscript(plain, 4000), plain);
  }
  assert.equal(formatTranscript('Heading one Motion. Point one Speed. Pointer inside one Units. Point two Time.', 4000),
    '# Motion:\n1. Speed:\n  1. Units.\n2. Time.');
});

test('dictation reuses the saved topic capitalization', () => {
  assert.equal(matchTopic(['oSI MODEL.'], [{ id: 'osi model', name: 'OSI Model' }]), 'OSI Model');
});

test('polishes punctuation and acronym casing without rewriting equations, links, or decimals', () => {
  assert.equal(polishNote('protocols insert colon tcp comma udp comma and dns'), 'Protocols: TCP, UDP, and DNS.');
  assert.equal(polishNote('for example tcp is reliable. udp is connectionless'), 'For example, TCP is reliable. UDP is connectionless.');
  assert.equal(polishNote('look at https://example.com/path?tag=osi'), 'Look at https://example.com/path?tag=osi');
  assert.equal(polishNote('x = 0.25'), 'x = 0.25.');
  assert.equal(formatQuestion('what does api stand for'), 'What does API stand for?');
  assert.equal(formatQuestion('why is that question mark'), 'Why is that?');
  assert.equal(formatQuestion('what does an ip address identify.'), 'What does an IP address identify?');
});

test('infers ordering, counted sublists and named sections from natural speech', () => {
  assert.equal(formatDictatedNote('Three network layers: first application. Second transport. Finally, network.'),
    '# Three network layers:\n1. Application.\n2. Transport.\n3. Network.');
  assert.equal(formatDictatedNote('Three network layers. One, application. Two, transport. Three, network.'),
    '# Three network layers:\n1. Application.\n2. Transport.\n3. Network.');
  assert.equal(formatDictatedNote('There are three layers one application two transport three network'),
    '# There are three layers:\n1. Application.\n2. Transport.\n3. Network.');
  assert.equal(formatDictatedNote('The main idea is that force changes momentum. To sum up check the direction.'),
    '## Main idea\n\nForce changes momentum.\n\n## Summary\n\nCheck the direction.');
  assert.equal(formatDictatedNote('First transport has two protocols: TCP and UDP. Second network handles routing.'),
    '1. Transport has two protocols:\n  - TCP.\n  - UDP.\n2. Network handles routing.');
  assert.equal(formatDictatedNote('Definition of inertia: resistance to change. For example, a book stays at rest.'),
    '## Definition of inertia\n\nResistance to change.\n\n## Example\n\nA book stays at rest.');
  assert.equal(formatDictatedNote('The first law describes inertia. The second law relates force to acceleration.'),
    'The first law describes inertia. The second law relates force to acceleration.');
  assert.equal(formatDictatedNote('Start by opening the editor, then write a note, and finally save it.'),
    '1. Start by opening the editor.\n2. Write a note.\n3. Save it.');
});

test('uses repeated vocabulary to group long prose across a strong topic shift', () => {
  const mechanics = 'The spring stretches when a force pulls on the spring. The spring stores elastic energy during extension. Stretching the spring changes its length.';
  const networks = 'A router forwards network packets between different addresses. Network packets carry destination addresses across the router. A routing table tells the router where to send each packet.';
  assert.equal(formatDictatedNote(mechanics + ' ' + networks), mechanics + '\n\n' + networks);
});
