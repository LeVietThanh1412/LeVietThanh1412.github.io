# Chính sách bảo mật

## Phạm vi

[thanhtech.cloud](https://thanhtech.cloud/) là portfolio tĩnh. GitHub Actions tạo danh mục từ metadata của các kho công khai, ghép snapshot vào HTML và đóng gói bản GitHub Pages. Trình duyệt nhận HTML, CSS, JavaScript, dữ liệu danh mục và các tài nguyên công khai. Phạm vi của repo gồm site này, quy trình tạo bản Pages, mã intro và bản Chrome extension trong [swarm-cursors](swarm-cursors/README.md). Dự án được dẫn link từ danh mục có đầu mối tiếp nhận riêng.

| Thành phần | Điều cần bảo vệ |
| --- | --- |
| [Đồng bộ danh mục](scripts/sync_projects.py) | Chỉ đưa repo công khai vào snapshot. Tên, mô tả và URL từ GitHub phải được xử lý như dữ liệu bên ngoài khi tạo HTML và liên kết. |
| [Build Pages](scripts/build_site.py) và [workflow](.github/workflows/deploy.yml) | Chỉ đóng gói tài nguyên dự kiến. Token Actions dùng trong bước máy chủ phải ở ngoài HTML, JSON và artifact công khai. |
| [Danh mục và intro](assets/js/script.js) | Nội dung danh mục, tham số URL và tương tác trong trang phải giữ đúng ranh giới trình duyệt, không dẫn tới thực thi script hoặc điều hướng ngoài ý muốn. |
| [Chrome extension](swarm-cursors/swarm-rebuild/manifest.json) | Việc đọc hoặc chèn mã vào trang nằm trong quyền extension đã công bố và phải phù hợp thao tác người dùng. Báo riêng nếu vấn đề chỉ xuất hiện trong bản tải extension. |

Ưu tiên báo việc lộ token hoặc dữ liệu repo riêng, nội dung bên ngoài có thể làm sai lệch bản triển khai, và hành vi extension ảnh hưởng tới tab hoặc dữ liệu người dùng. Khi chỉ có lỗi hiển thị hoặc link hỏng, có thể dùng issue thông thường.

## Báo cáo riêng

Mở [Security Advisories](https://github.com/LeVietThanh1412/LeVietThanh1412.github.io/security/advisories) và dùng **Report a vulnerability** nếu nút có sẵn. Bạn cũng có thể gửi email cho người duy trì tại [thanhdevuetvnu2024@gmail.com](mailto:thanhdevuetvnu2024@gmail.com). Ghi rõ URL hoặc commit, trình duyệt và phiên bản extension nếu liên quan, điều kiện xảy ra và ảnh hưởng quan sát được. Với lỗi build, gửi tên workflow và phần log đã ẩn thông tin nhạy cảm.

Dùng bản local, tab thử nghiệm và dữ liệu giả khi kiểm tra. Giữ chi tiết sự cố, token và dữ liệu phát sinh ngoài issue, PR và log công khai. Các báo cáo được đối chiếu với nhánh `main` và bản Pages tương ứng khi có thể xác định phiên bản.
