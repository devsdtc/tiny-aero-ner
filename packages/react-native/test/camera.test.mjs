import assert from 'node:assert/strict';
import test from 'node:test';
import { getLabels } from '../lib/module/camera/labels.js';
import { createPhotoSession } from '../lib/module/camera/photoSession.js';

const setup = () => {
  const deleted = [];
  const disposed = [];
  const session = createPhotoSession(
    (uris) => deleted.push(...uris),
    (task) => task()
  );
  const image = (name) => ({ dispose: () => disposed.push(name) });
  session.open();
  return { session, deleted, disposed, image };
};

test('closing without submitting deletes every photo of the screen', () => {
  const { session, deleted, disposed, image } = setup();
  session.addFile('a');
  session.addFile('b');
  session.addImage(image('thumb'));
  session.close();
  assert.deepEqual(deleted, ['a', 'b']);
  assert.deepEqual(disposed, ['thumb']);
});

test('photos handed to the app are kept, the others are deleted', () => {
  const { session, deleted } = setup();
  ['a', 'b', 'c'].forEach((uri) => session.addFile(uri));
  session.handOver(['a', 'b']);
  session.close();
  assert.deepEqual(deleted, ['c']);
});

test('results that arrive after closing are released at once', () => {
  const { session, deleted, disposed, image } = setup();
  session.close();
  session.addFile('late');
  assert.equal(session.addImage(image('late thumb')), false);
  assert.deepEqual(deleted, ['late']);
  assert.deepEqual(disposed, ['late thumb']);
});

test('a frozen image that throws does not stop the others being freed', () => {
  const { session, disposed, image } = setup();
  session.addImage({
    dispose: () => {
      throw new Error('failed to define internal native state property');
    },
  });
  session.addImage(image('next'));
  session.close();
  assert.deepEqual(disposed, ['next']);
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
