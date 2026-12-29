/**
 * `@datacomvn/tiny-aero-ner/camera`: the document camera screen. A separate
 * entry point, so apps that do not use it need no camera packages.
 */
export { DocumentCamera, type DocumentCameraProps } from './DocumentCamera';
export { deleteDocumentPhotos } from './photoStore';
export type {
  DocumentCameraLabels,
  DocumentCameraLanguage,
  DocumentPhoto,
} from './types';
