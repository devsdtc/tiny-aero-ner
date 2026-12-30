/** The files one camera screen has written, deleted when it closes. */
export function createPhotoSession(deleteFiles: (uris: string[]) => void) {
  const files = new Set<string>();
  const handedOver = new Set<string>();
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
    /** These files now belong to the app and are never deleted here. */
    handOver(uris: readonly string[]) {
      uris.forEach((uri) => handedOver.add(uri));
    },
    close() {
      closed = true;
      discard([...files]);
    },
  };
}
