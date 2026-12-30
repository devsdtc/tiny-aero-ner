import assert from 'node:assert/strict';
import test from 'node:test';
import { getLabels } from '../lib/module/camera/labels.js';
import { createPhotoSession } from '../lib/module/camera/photoSession.js';

const setup = () => {
  const deleted = [];
  const session = createPhotoSession((uris) => deleted.push(...uris));
  session.open();
  return { session, deleted };
};

test('closing without submitting deletes every photo of the screen', () => {
  const { session, deleted } = setup();
  session.addFile('a');
  session.addFile('b');
  session.close();
  assert.deepEqual(deleted, ['a', 'b']);
});

test('photos handed to the app are kept, previews and the others are deleted', () => {
  const { session, deleted } = setup();
  ['a', 'a-preview', 'b', 'c'].forEach((uri) => session.addFile(uri));
  session.handOver(['a', 'b']);
  session.close();
  assert.deepEqual(deleted, ['a-preview', 'c']);
});

test('files that arrive after closing are deleted at once', () => {
  const { session, deleted } = setup();
  session.close();
  session.addFile('late');
  assert.deepEqual(deleted, ['late']);
});

test('camera texts follow the language of the app', () => {
  const vi = getLabels();
  const en = getLabels('en');
  assert.equal(getLabels('vi-VN'), vi);
  assert.equal(getLabels('en_US'), en);
  assert.equal(getLabels('ja'), en);
  assert.notEqual(vi.submit, en.submit);
  assert.deepEqual(Object.keys(en), Object.keys(vi));
});

test('photos given to the screen and removed there are deleted after submit', () => {
  const { session, deleted } = setup();
  session.addFile('new');
  session.handOver(['kept', 'new']);
  ['kept', 'replaced'].forEach((uri) => session.addFile(uri));
  session.close();
  assert.deepEqual(deleted, ['replaced']);
});
