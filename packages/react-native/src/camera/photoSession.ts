/**
 * Android's `dispose()` recycles the bitmap, and the native views are removed a
 * little after React unmounts them: drawing a recycled bitmap crashes.
 */
const VIEW_REMOVAL_MS = 1000;

/**
 * In development React freezes what it passes to a native view. Nitro frees the
 * bitmap and then fails to detach the frozen JS object, which is safe to ignore.
 */
function release(image: { dispose(): void }) {
  try {
    image.dispose();
  } catch {}
}

/** What one camera screen has written and holds, released when it closes. */
export function createPhotoSession(
  deleteFiles: (uris: string[]) => void,
  later: (task: () => void) => void = (task) => {
    setTimeout(task, VIEW_REMOVAL_MS);
  }
) {
  const files = new Set<string>();
  const handedOver = new Set<string>();
  const images = new Set<{ dispose(): void }>();
  let closed = false;

  const discard = (uris: string[]) => {
    const unused = uris.filter((uri) => !handedOver.has(uri));
    if (unused.length > 0) deleteFiles(unused);
  };

  return {
    get closed() {
      return closed;
    },
    open() {
      closed = false;
    },
    /** A photo file this screen wrote. A late one is deleted at once. */
    addFile(uri: string) {
      files.add(uri);
      if (closed) discard([uri]);
    },
    /** A native image shown on screen. `false` when it came too late. */
    addImage(image: { dispose(): void }) {
      if (closed) image.dispose();
      else images.add(image);
      return !closed;
    },
    /** These files now belong to the app and are never deleted here. */
    handOver(uris: readonly string[]) {
      uris.forEach((uri) => handedOver.add(uri));
    },
    close() {
      closed = true;
      discard([...files]);
      const shown = [...images];
      images.clear();
      if (shown.length > 0) {
        later(() => shown.forEach(release));
      }
    },
  };
}
