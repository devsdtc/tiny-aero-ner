import type { DocumentCameraLabels } from './types';

export const DEFAULT_LABELS: DocumentCameraLabels = {
  submit: 'Xử lý',
  hint: 'Đặt giấy tờ vừa khung. CCCD: mặt trước rồi mặt sau. Hộ chiếu: lấy đủ 2 dòng chữ cuối trang ảnh. Giữ và kéo ảnh để đổi thứ tự.',
  retakeHint: 'Đặt giấy tờ vừa khung rồi bấm nút chụp. Chạm lại ảnh để xem.',
  pickTitle: 'Chọn ảnh cần chụp lại',
  pickHint: 'Chạm vào một ảnh trong danh sách.',
  retakeTitle: (position) => `Chụp lại ảnh ${position}`,
  captureFailed: 'Không chụp được ảnh, vui lòng thử lại.',
  cameraFailed: 'Camera gặp lỗi, hãy mở lại màn chụp.',
  noPermission: 'Chưa có quyền camera. Chạm để mở Cài đặt.',
  noCamera: 'Máy này không có camera sau.',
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
