import { useRef, useState } from 'react';
import type { CameraPhotoOutput } from 'react-native-vision-camera';
import { SHOT } from './CameraLayer';
import { cropToFrame, saveCard, type Rect, type Size } from './cropCard';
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
          cropToFrame(preview, frame, view).then(
            (thumb) => {
              if (thumb) patchPhoto(id, { thumb });
            },
            // The saved file still provides the thumbnail.
            () => {}
          );
        },
      });
      saves.current.set(
        id,
        saveCard(photo, frame, view).then(
          (file) => {
            patchPhoto(id, file);
            return { id, ...file };
          },
          () => {
            undo();
            return null;
          }
        )
      );
    } catch {
      undo();
    } finally {
      setCapturing(false);
    }
  };

  /** Waits for pending saves. `null` when one of them failed. */
  const submit = async (): Promise<DocumentPhoto[] | null> => {
    setSubmitting(true);
    const done = await Promise.all(
      photos.map((p) => (p.uri ? p : (saves.current.get(p.id) ?? null)))
    );
    setSubmitting(false);
    const ready = done.filter((p) => p !== null);
    // A failed save already removed its slot and showed the error.
    return ready.length === photos.length ? ready.map(toPhoto) : null;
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
