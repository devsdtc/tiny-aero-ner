import { useEffect, useRef, useState } from 'react';
import type { Image } from 'react-native-nitro-image';
import type { CameraPhotoOutput, Photo } from 'react-native-vision-camera';
import { SHOT } from './CameraLayer';
import { cropToFrame, saveCard, type Rect, type Size } from './cropCard';
import { createPhotoSession } from './photoSession';
import { photoStore } from './photoStore';
import type { DocumentPhoto, StripPhoto } from './types';

let photoSequence = 0;
const nextPhotoId = (): string => `photo-${(photoSequence += 1)}`;

const toPhoto = ({ uri, width, height }: StripPhoto): DocumentPhoto => ({
  uri: uri!,
  width,
  height,
});

/** The photo list: shooting into it, editing it and handing it over. */
export function useShots(
  initial: readonly DocumentPhoto[],
  onFail: () => void
) {
  const [initialPhotos] = useState<readonly StripPhoto[]>(() =>
    initial.map((p) => ({ ...p, id: nextPhotoId() }))
  );
  const [photos, setPhotos] = useState(initialPhotos);
  /** The next shot replaces this photo instead of being appended. */
  const [replacingId, setReplacingId] = useState<string | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const saves = useRef(new Map<string, Promise<StripPhoto | null>>());
  const lastSave = useRef<Promise<unknown>>(Promise.resolve());
  const [session] = useState(() =>
    createPhotoSession((uris) => photoStore().deleteCameraPhotos(uris))
  );

  // Closing the screen deletes what was not submitted, previews included.
  useEffect(() => {
    session.open();
    return () => session.close();
  }, [session]);

  const patchPhoto = (id: string, next: Partial<StripPhoto>) => {
    setPhotos((all) => all.map((p) => (p.id === id ? { ...p, ...next } : p)));
  };

  // The slot appears at once; the file is cropped and saved in the background.
  const shoot = async (output: CameraPhotoOutput, frame: Rect, view: Size) => {
    setCapturing(true);
    const id = nextPhotoId();
    const old = photos.find((p) => p.id === replacingId);
    setPhotos((all) =>
      old ? all.map((p) => (p.id === old.id ? { id } : p)) : [...all, { id }]
    );
    setReplacingId(null);
    const undo = () => {
      setPhotos((all) =>
        old
          ? all.map((p) => (p.id === id ? old : p))
          : all.filter((p) => p.id !== id)
      );
      onFail();
    };
    try {
      const photo = await output.capturePhoto(SHOT, {
        onPreviewImageAvailable: (preview) => {
          savePreview(id, preview, frame, view);
        },
      });
      // One at a time: a decoded 12 MP photo takes about 48 MB.
      const saved = lastSave.current.then(() =>
        save(id, photo, frame, view, undo)
      );
      lastSave.current = saved;
      saves.current.set(id, saved);
    } catch {
      undo();
    } finally {
      setCapturing(false);
    }
  };

  /** Writes the small preview, shown while the full photo is being saved. */
  const savePreview = async (
    id: string,
    preview: Image,
    frame: Rect,
    view: Size
  ) => {
    let thumb: Image | null = null;
    try {
      thumb = await cropToFrame(preview, frame, view);
      if (!thumb) return;
      const path = photoStore().createCameraPhotoPath();
      const thumbUri = `file://${path}`;
      try {
        await thumb.saveToFileAsync(path, 'jpg', 80);
        patchPhoto(id, { thumbUri });
      } finally {
        // Also after a failure: it can leave a partial file.
        session.addFile(thumbUri);
      }
    } catch {
      // The full photo still provides the thumbnail.
    } finally {
      thumb?.dispose();
      preview.dispose();
    }
  };

  const save = async (
    id: string,
    photo: Photo,
    frame: Rect,
    view: Size,
    undo: () => void
  ): Promise<StripPhoto | null> => {
    try {
      let path: string;
      try {
        path = photoStore().createCameraPhotoPath();
      } catch (error) {
        // `saveCard` disposes the photo, but it is never reached here.
        photo.dispose();
        throw error;
      }
      const uri = `file://${path}`;
      try {
        const file = { uri, ...(await saveCard(photo, frame, view, path)) };
        patchPhoto(id, file);
        return { id, ...file };
      } finally {
        // Also after a failure: it can leave a partial file.
        session.addFile(uri);
      }
    } catch {
      undo();
      return null;
    }
  };

  /** Waits for pending saves. `null` when one failed or the screen closed. */
  const submit = async (): Promise<DocumentPhoto[] | null> => {
    setSubmitting(true);
    const done = await Promise.all(
      photos.map((p) => (p.uri ? p : (saves.current.get(p.id) ?? null)))
    );
    setSubmitting(false);
    const ready = done.filter((p) => p !== null);
    // A failed save already removed its slot and showed the error.
    if (session.closed || ready.length !== photos.length) return null;
    const result = ready.map(toPhoto);
    session.handOver(result.map((p) => p.uri));
    // Photos given to the screen and since removed or retaken are deleted on close.
    initialPhotos.forEach((p) => session.addFile(p.uri!));
    return result;
  };

  const reorder = (from: number, to: number) => {
    setPhotos((current) => {
      const next = [...current];
      const [moved] = next.splice(from, 1);
      if (!moved) return current;
      next.splice(to, 0, moved);
      return next;
    });
  };

  const remove = (id: string) => {
    if (submitting) return;
    setPhotos((current) => current.filter((p) => p.id !== id));
    if (id === replacingId) setReplacingId(null);
  };

  const changed =
    photos.length !== initialPhotos.length ||
    photos.some((p, i) => p.id !== initialPhotos[i]?.id);

  return {
    photos,
    replacingId,
    setReplacingId,
    capturing,
    submitting,
    changed,
    shoot,
    submit,
    reorder,
    remove,
  };
}
