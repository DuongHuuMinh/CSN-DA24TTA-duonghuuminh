// Nhận diện lỗi CSDL thường gặp để báo cho người dùng bằng lời dễ hiểu.
// MySQL 8 và MariaDB trả mã khác nhau cho cùng một loại lỗi nên so cả code lẫn errno.
const has = (err, codes, errnos = []) => !!err && (codes.includes(err.code) || errnos.includes(err.errno));

module.exports = {
  isDuplicate: (err) => has(err, ['ER_DUP_ENTRY']),
  // Xóa/sửa bản ghi đang được bảng khác tham chiếu
  isReferenced: (err) => has(err, ['ER_ROW_IS_REFERENCED_2', 'ER_ROW_IS_REFERENCED']),
  // Ghi bản ghi trỏ tới khóa ngoại không tồn tại
  isMissingRef: (err) => has(err, ['ER_NO_REFERENCED_ROW_2', 'ER_NO_REFERENCED_ROW']),
  isCheckFailed: (err) => has(err, ['ER_CHECK_CONSTRAINT_VIOLATED'], [3819, 4025]),
  // Tên ràng buộc UNIQUE bị trùng, ví dụ 'uq_tk_email'
  dupKey: (err) => {
    const m = /for key '(?:[^.']*\.)?([^']+)'/.exec(err && err.sqlMessage || '');
    return m ? m[1] : '';
  },
};
