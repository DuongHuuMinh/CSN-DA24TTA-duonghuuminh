// Băm và kiểm tra mật khẩu bằng bcrypt (không bao giờ lưu mật khẩu gốc).
const bcrypt = require('bcrypt');
const COST = 12;
const hash = (pw) => bcrypt.hash(pw, COST);
const verify = (pw, h) => bcrypt.compare(pw, h);
// Hash giả: so sánh cả khi tên đăng nhập không tồn tại, để thời gian phản hồi
// như nhau và kẻ dò không đoán được tên nào có thật.
const DUMMY = bcrypt.hashSync('khong-phai-mat-khau-that', COST);
module.exports = { hash, verify, DUMMY, COST };
