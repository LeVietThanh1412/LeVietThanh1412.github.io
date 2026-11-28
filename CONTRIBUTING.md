# Đóng góp cho thanhtech.cloud

## Chạy bản local

Workflow Pages dùng Python 3.13. Từ thư mục gốc, dùng snapshot đã lưu để kiểm tra giao diện mà không cần xác thực GitHub.

```bash
python scripts/sync_projects.py --offline
python -m unittest discover -s tests -v
python scripts/build_site.py
python -m http.server 4173 --directory _site
```

Mở `http://localhost:4173`. Thư mục `_site` mô phỏng artifact Pages để kiểm tra các đường dẫn CSS, JavaScript, icon, ảnh và CV. Lệnh đồng bộ có thể cập nhật HTML do script tạo. Kiểm tra diff trước khi commit và chỉ đưa snapshot vào PR khi thay đổi liên quan tới danh mục.

## Chọn đúng nơi để sửa

| Thay đổi | Điểm bắt đầu | Cách kiểm tra |
| --- | --- | --- |
| Nội dung và giao diện | [index.html](index.html), [assets/css](assets/css), [assets/js](assets/js) | Xem trên desktop và mobile. Dùng Tab qua liên kết, tắt JavaScript để xem phần nội dung tĩnh. |
| Thứ tự, bộ lọc và metadata dự án | [projects.config.json](scripts/projects.config.json), [sync_projects.py](scripts/sync_projects.py) | Chạy chế độ offline với snapshot và bộ test. Khi đụng đến API, kiểm tra phân trang, loại trừ repo và cách xử lý demo không truy cập được. |
| Màn giới thiệu | [swarm-cursors](swarm-cursors/README.md) | Thử nút Bỏ qua, Escape, Tab, đường dẫn có fragment, chế độ giảm chuyển động và thay đổi kích thước cửa sổ. |
| Đóng gói và triển khai | [build_site.py](scripts/build_site.py), [deploy.yml](.github/workflows/deploy.yml) | Kiểm tra danh sách file trong `_site`, custom domain và tài nguyên cần chạy. |

Khi sửa Swarm, giữ phần ghi công và điều khoản của nguồn tương ứng. Chỉ bổ sung ảnh, icon hoặc nội dung web có quyền công bố.

## Gửi pull request

Tạo nhánh từ `main`. Ghi trang hoặc khu vực thay đổi, lệnh đã chạy, kết quả và kích thước viewport đã thử nếu có sửa giao diện. Với lỗi đồng bộ, kèm cấu hình rút gọn và kết quả danh mục trước/sau. Giữ token, log chứa dữ liệu cá nhân và cấu hình máy ngoài commit. Sự cố bảo mật gửi theo [SECURITY.md](SECURITY.md). Điều khoản đối với phần mã của portfolio nằm trong [LICENSE](LICENSE).
