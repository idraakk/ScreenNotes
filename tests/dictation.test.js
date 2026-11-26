import test from 'node:test';
import assert from 'node:assert/strict';
import '../extension/dictation.js';

const { formatTranscript, matchTopic } = globalThis.ScreenNotesDictation;

test('formats spoken OSI list numbers and preserves item text', () => {
  const expected = '# The 7 layers of OSI model\n1. application layer\n2. presentation layer\n3. session layer\n4. transport layer\n5. network layer\n6. data link layer\n7. physical layer.';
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
    '# Motion.\n1. Speed.\n  1. Units.\n2. Time.');
});

test('dictation reuses the saved topic capitalization', () => {
  assert.equal(matchTopic(['oSI MODEL.'], [{ id: 'osi model', name: 'OSI Model' }]), 'OSI Model');
});
