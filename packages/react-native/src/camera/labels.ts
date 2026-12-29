import type { DocumentCameraLabels, DocumentCameraLanguage } from './types';

// Wording stays neutral: no app, product or booking terms, so any app can use it.
const vi: DocumentCameraLabels = {
  submit: 'Xử lý',
  hint: 'Đặt giấy tờ vừa khung. Thẻ căn cước: mặt trước rồi mặt sau. Hộ chiếu: lấy đủ 2 dòng ký tự cuối trang ảnh. Giữ và kéo ảnh để đổi thứ tự.',
  retakeHint: 'Đặt giấy tờ vừa khung rồi bấm nút chụp. Chạm lại ảnh để xem.',
  pickTitle: 'Chọn ảnh cần chụp lại',
  pickHint: 'Chạm vào một ảnh trong danh sách.',
  retakeTitle: (position) => `Chụp lại ảnh ${position}`,
  captureFailed: 'Không chụp được ảnh, vui lòng thử lại.',
  cameraFailed: 'Camera gặp lỗi, vui lòng mở lại màn chụp.',
  noPermission: 'Chưa có quyền camera. Chạm để mở Cài đặt.',
  noCamera: 'Thiết bị không có camera sau.',
  discardTitle: 'Thoát màn chụp?',
  discardMessage: 'Các thay đổi về ảnh sẽ bị bỏ.',
  discardCancel: 'Ở lại',
  discardConfirm: 'Thoát',
  back: 'Quay lại',
  shoot: 'Chụp',
  closePhoto: 'Đóng ảnh',
  photo: (position) => `Ảnh ${position}`,
  deletePhoto: (position) => `Xoá ảnh ${position}`,
};

const en: DocumentCameraLabels = {
  submit: 'Process',
  hint: 'Fit the document in the frame. ID card: front, then back. Passport: include the 2 code lines at the bottom of the photo page. Hold and drag a photo to reorder.',
  retakeHint:
    'Fit the document in the frame, then tap the shutter. Tap the photo again to view it.',
  pickTitle: 'Choose a photo to retake',
  pickHint: 'Tap a photo in the list.',
  retakeTitle: (position) => `Retake photo ${position}`,
  captureFailed: 'Could not take the photo. Please try again.',
  cameraFailed: 'Camera error. Please reopen this screen.',
  noPermission: 'Camera access is off. Tap to open Settings.',
  noCamera: 'This device has no back camera.',
  discardTitle: 'Leave the camera?',
  discardMessage: 'Changes to the photos will be discarded.',
  discardCancel: 'Stay',
  discardConfirm: 'Leave',
  back: 'Back',
  shoot: 'Take photo',
  closePhoto: 'Close photo',
  photo: (position) => `Photo ${position}`,
  deletePhoto: (position) => `Delete photo ${position}`,
};

/** Vietnamese when no language is given; English for any other than `vi`. */
export function getLabels(
  language?: DocumentCameraLanguage
): DocumentCameraLabels {
  if (!language) return vi;
  return /^vi($|[-_])/i.test(language) ? vi : en;
}
