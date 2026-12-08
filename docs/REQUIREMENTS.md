# Photohub – Product Vision & Requirements

> Tài liệu này là **nguồn sự thật** về mục tiêu sản phẩm, nhu cầu nghiệp vụ và trải nghiệm mong muốn. Đây không phải bản đặc tả kiến trúc bắt buộc. Phiên bản này đã hợp nhất yêu cầu **Tùy chỉnh thương hiệu (Brand Customization)** vào các mục liên quan.

## 1. Tổng quan dự án

Photohub là một ứng dụng quản lý tiếp nhận hình ảnh, thư viện ảnh và khách hàng dành cho cửa hàng chụp ảnh, được triển khai trực tiếp trên máy tính Windows.

Hiện tại, cửa hàng sử dụng Zalo để nhận ảnh từ khách hàng. Phương thức này gây ra nhiều bất tiện như trôi tin nhắn, khó tìm kiếm, khó phân loại hình ảnh và mất thời gian quản lý.

Photohub được xây dựng để giải quyết những vấn đề này bằng một hệ thống tập trung, tự động hóa quy trình tiếp nhận và tổ chức hình ảnh thông qua mạng nội bộ.

Hệ thống gồm hai giao diện chính:

- **Admin Desktop:** Ứng dụng Windows dành cho người quản lý cửa hàng.
- **Customer Web:** Website dành cho khách hàng gửi ảnh thông qua trình duyệt.

Toàn bộ hình ảnh và dữ liệu được lưu trữ, xử lý trực tiếp trên máy tính của cửa hàng.

## 2. Định hướng phát triển

- Local-first.
- Đơn giản trong vận hành.
- Hiệu năng tốt và ổn định.
- Dễ cài đặt, nâng cấp và bảo trì.
- Hạn chế phụ thuộc dịch vụ bên ngoài.
- Ưu tiên công nghệ miễn phí hoặc mã nguồn mở phù hợp.
- Không over-engineering.
- Có khả năng mở rộng khi phát sinh nhu cầu thực tế.
- Tự động hóa những thao tác lặp lại của người dùng.

Không giới hạn cứng ngôn ngữ lập trình, framework, thư viện hoặc kiến trúc. Hãy chủ động nghiên cứu, đánh giá và lựa chọn phương án phù hợp nhất với sản phẩm.

## 3. Nhận diện thương hiệu và yêu cầu thiết kế

Tên sản phẩm mặc định: **Photohub**

- Chữ **Photo** màu đen (mặc định).
- Hậu tố **hub** màu vàng.
- Màu nhận diện chủ đạo: đen, vàng và trắng.
- Có thể sử dụng các màu bổ trợ phù hợp.
- Giao diện chính sử dụng tiếng Việt.

**Chất lượng thiết kế giao diện là một trong những yêu cầu quan trọng nhất của dự án.**

Sản phẩm phải mang lại cảm giác của một phần mềm thương mại được thiết kế chuyên nghiệp, không phải một công cụ nội bộ hoặc một ứng dụng demo kỹ thuật.

Định hướng trải nghiệm:

- Modern UI/UX.
- Tinh tế, hiện đại và có bản sắc riêng.
- Bố cục rõ ràng, cân đối, có khoảng trắng hợp lý.
- Typography đẹp, dễ đọc, hỗ trợ tốt tiếng Việt có dấu.
- Icon đồng nhất.
- Biểu đồ trực quan.
- Hiệu ứng chuyển động nhẹ nhàng, có mục đích.
- Phản hồi trực quan khi người dùng thực hiện thao tác.
- Hỗ trợ Light Mode và Dark Mode nếu phù hợp.
- Đồng nhất ngôn ngữ thiết kế giữa Desktop, Customer Web và bảng QR.
- Giao diện thích ứng với các kích thước màn hình phổ biến.

Không chỉ làm cho giao diện hoạt động được. Hãy đầu tư vào bố cục, thẩm mỹ, trải nghiệm tương tác và sự thuận tiện trong quy trình làm việc.

Agent được chủ động sáng tạo về thiết kế, không bị giới hạn bởi một layout hoặc bộ UI component cụ thể.

### 3.1. Tùy chỉnh thương hiệu (Brand Customization)

Tên mặc định của ứng dụng là **Photohub**, trong đó:

- **Photo:** thành phần tên thương hiệu **có thể thay đổi** trong Settings, mặc định màu đen.
- **hub/HUB:** hậu tố nhận diện **cố định**, màu vàng, không cho chỉnh sửa.

Yêu cầu:

- Người quản trị thay đổi tên thương hiệu trực tiếp trong giao diện Settings, **không cần chỉnh sửa source code hoặc build lại** ứng dụng.
- Thay đổi được áp dụng đồng bộ trên:
  - Giao diện Admin Desktop.
  - Customer Web.
  - Tiêu đề cửa sổ ứng dụng.
  - Màn hình khởi động (splash screen).
  - Bảng hướng dẫn và QR Code (bản xem trước và file xuất ảnh/PDF).
  - Thông báo và mọi nội dung hiển thị thương hiệu khác.
- Có **bản xem trước thương hiệu (live preview)** ngay trong Settings trước khi lưu, thể hiện đúng cách thương hiệu hiển thị ở các ngữ cảnh chính: header desktop, trang khách trên điện thoại, bảng QR.
- Cấu hình được lưu bền vững và còn nguyên sau khi khởi động lại.
- Có nút **"Khôi phục mặc định"**.
- Việc thay đổi tên thương hiệu **không được ảnh hưởng** đến database, hình ảnh đã lưu, thư mục lưu trữ, địa chỉ truy cập (URL/IP/domain), chứng chỉ HTTPS hoặc hoạt động của hệ thống. Tên thương hiệu không được dùng làm khóa, đường dẫn hay định danh kỹ thuật ở bất kỳ đâu.
- Một nguồn cấu hình thương hiệu duy nhất (single source of truth) cấp cho mọi giao diện; không hard-code chuỗi tên thương hiệu trong mã nguồn hoặc giao diện.
- Customer Web cập nhật tên mới chậm nhất ở lần tải hoặc làm mới trang kế tiếp.
- Xử lý các trường hợp biên:
  - Kiểm tra độ dài và ký tự hợp lệ.
  - Chống XSS khi hiển thị trên Customer Web.
  - Hỗ trợ tiếng Việt có dấu.
  - Tên rất dài không làm vỡ bố cục.
  - Tên rỗng thì quay về giá trị mặc định.
- Wordmark (logo chữ) phải đẹp, cân đối giữa phần đổi được và hậu tố "HUB/hub" màu vàng, đảm bảo độ tương phản và dễ đọc ở cả Light Mode và Dark Mode (ví dụ: phần tên màu đen tự chuyển sang trắng trên nền tối).

Agent được chủ động thiết kế cách triển khai phù hợp, đảm bảo tính thẩm mỹ và đồng nhất nhận diện.

## 4. Trải nghiệm khách hàng

Khách hàng không cần cài đặt bất kỳ ứng dụng nào.

Quy trình mong muốn:

1. Quét mã QR kết nối Wi-Fi của cửa hàng.
2. Quét mã QR truy cập website của cửa hàng.
3. Nhập số điện thoại.
4. Xác nhận hoặc bổ sung thông tin cá nhân.
5. Chọn ảnh cần gửi.
6. Gửi ảnh và nhận thông báo thành công.

### Nhận diện khách hàng

Sử dụng số điện thoại để tra cứu hồ sơ khách hàng.

- Nếu khách hàng chưa tồn tại, yêu cầu nhập tên và cho phép bổ sung email.
- Nếu khách hàng đã tồn tại, hiển thị lời chào cá nhân hóa và cho phép tiếp tục gửi ảnh.
- Hạn chế việc nhập lại thông tin trong những lần sử dụng sau.
- Chuẩn hóa số điện thoại để tránh tạo hồ sơ trùng lặp.
- Bảo vệ thông tin cá nhân khi hiển thị trên website.

Số điện thoại chỉ phục vụ nhận diện hồ sơ, không được xem là phương thức xác thực để cấp quyền truy cập dữ liệu riêng tư.

### Gửi hình ảnh

- Cho phép gửi một hoặc nhiều ảnh cùng lúc.
- Có thể xem trước và loại bỏ ảnh chọn nhầm.
- Hiển thị tiến trình gửi ảnh rõ ràng.
- Giữ nguyên chất lượng của file ảnh nhận được.
- Hỗ trợ các định dạng ảnh phổ biến, bao gồm ảnh từ iPhone (HEIC).
- Có cơ chế xử lý lỗi và thử lại khi gửi thất bại.
- Hiển thị kết quả sau khi hoàn tất.
- Mỗi lượt gửi có một mã định danh riêng.

Giao diện khách hàng cần đặc biệt đơn giản, đẹp và tối ưu cho điện thoại. Ngay cả người không am hiểu công nghệ cũng có thể sử dụng mà không cần nhân viên hướng dẫn nhiều.

## 5. Admin Desktop – Ứng dụng quản trị Windows

Đây là giao diện làm việc chính của nhân viên cửa hàng.

### 5.1. Dashboard

Cung cấp cái nhìn tổng quan về hoạt động của cửa hàng.

- Số lượng ảnh tiếp nhận.
- Số lượt gửi ảnh.
- Số lượng khách hàng.
- Khách hàng mới và khách hàng quay lại.
- Các lượt gửi chưa xử lý.
- Biểu đồ thống kê theo ngày, tuần, tháng và khoảng thời gian tùy chọn.
- Hoạt động gần đây.
- Dung lượng lưu trữ.
- Trạng thái hệ thống, mạng và HTTPS.
- Trạng thái đồng bộ thư viện.

Dashboard cần đẹp, dễ quan sát và ưu tiên những thông tin hữu ích trong công việc hằng ngày.

### 5.2. Thông báo thời gian thực

Khi khách hàng gửi ảnh, ứng dụng cần thông báo cho nhân viên.

- Popup hiển thị ảnh mới.
- Thumbnail hình ảnh.
- Tên và số điện thoại khách hàng.
- Số lượng ảnh.
- Thời gian tiếp nhận.
- Âm thanh thông báo có thể tùy chỉnh.
- Bấm vào thông báo để xem nhanh hình ảnh hoặc lượt gửi.
- Có lịch sử thông báo để tránh bỏ sót.

Ưu tiên trải nghiệm thông báo không gây gián đoạn hoặc làm phiền quá mức.

### 5.3. Quản lý lượt gửi

Mỗi lần khách hàng gửi ảnh được xem là một phiên tiếp nhận riêng biệt.

- Quản lý hình ảnh theo từng lượt gửi.
- Hiển thị thông tin khách hàng liên quan.
- Tìm kiếm và lọc.
- Thêm ghi chú nội bộ.
- Theo dõi trạng thái xử lý.

Các trạng thái cơ bản:

- Mới tiếp nhận.
- Đang xử lý.
- Hoàn thành.

Mục đích là giúp nhân viên tránh bỏ sót ảnh và phân biệt các lượt gửi khác nhau của cùng một khách hàng.

### 5.4. Thư viện ảnh

Xây dựng một giao diện quản lý hình ảnh trực quan, hiện đại.

- Hiển thị thumbnail.
- Xem nhanh hình ảnh.
- Tìm kiếm theo tên, số điện thoại, tên file hoặc mã lượt gửi.
- Lọc theo ngày, khách hàng và định dạng ảnh.
- Sắp xếp hình ảnh.
- Chọn và thao tác nhiều ảnh cùng lúc.
- Mở ảnh bằng phần mềm bên ngoài.
- Mở thư mục chứa ảnh trong Windows Explorer.
- Sao chép, xuất và xóa ảnh.
- Có cơ chế hạn chế mất dữ liệu do xóa nhầm (ví dụ: thùng rác).

Ưu tiên tốc độ hiển thị và thao tác, kể cả khi thư viện có số lượng ảnh lớn.

Không cần xây dựng công cụ chỉnh sửa ảnh chuyên nghiệp.

### 5.5. Quản lý khách hàng – Mini CRM

Hệ thống quản lý danh sách khách hàng và lịch sử sử dụng dịch vụ.

- Tự động tạo hồ sơ khách hàng.
- Quản lý tên, số điện thoại và email.
- Mỗi khách hàng có mã định danh nội bộ.
- Xem lịch sử gửi ảnh.
- Thống kê số lượt gửi và tổng số ảnh.
- Ghi nhận lần đầu và lần gần nhất sử dụng dịch vụ.
- Phân loại khách hàng mới, khách quay lại và khách hàng thân thiết.
- Thêm ghi chú.
- Tìm kiếm và lọc khách hàng.
- Chỉnh sửa thông tin trực quan.
- Xử lý và hợp nhất hồ sơ trùng lặp.
- Xuất danh sách khách hàng khi cần.

Người quản trị có thể quản lý dữ liệu trực tiếp thông qua giao diện mà không cần sử dụng công cụ chỉnh sửa database.

## 6. Lưu trữ hình ảnh

Cho phép người quản trị lựa chọn thư mục hoặc ổ đĩa lưu trữ trong phần cài đặt.

Hình ảnh được tổ chức tự động theo:

- Ngày tiếp nhận.
- Tên và số điện thoại khách hàng.
- Từng lượt gửi ảnh.

Ví dụ:

```
D:\HungHUB\Photos\
    2026-12-07\
        NguyenVanAn_0901234567\
            HH0001\
                IMG_001.jpg
                IMG_002.heic
            HH0002\
                IMG_003.png
```

Đây là cấu trúc tham khảo, có thể cải thiện nếu tìm được phương án hợp lý hơn mà vẫn đảm bảo nhân viên dễ dàng quản lý bằng Windows Explorer. Thư mục lượt chỉ dùng mã `HHxxxx`, không có giờ phút giây, để ảnh trong cùng một lượt không bị tách khi thời gian gửi lệch nhau. Tên thư mục và mã lượt gửi không phụ thuộc vào tên thương hiệu tùy chỉnh (xem mục 3.1).

Các yêu cầu:

- Lưu hình ảnh dưới dạng file thông thường.
- Không ghi đè khi trùng tên file.
- Có khả năng nhận diện ảnh trùng lặp.
- Không tự ý loại bỏ ảnh trùng nội dung nếu chưa có sự cho phép.
- Tối ưu thumbnail và bộ nhớ đệm.
- Theo dõi dung lượng ổ cứng.
- Cảnh báo khi dung lượng lưu trữ thấp.
- Bảo vệ dữ liệu khi quá trình truyền ảnh bị gián đoạn.

## 7. Cơ sở dữ liệu

Ưu tiên sử dụng SQLite vì tính đơn giản, hiệu năng và khả năng triển khai local.

Cơ sở dữ liệu phục vụ:

- Hồ sơ khách hàng.
- Lịch sử lượt gửi.
- Metadata hình ảnh.
- Liên kết giữa khách hàng và ảnh.
- Trạng thái xử lý.
- Thông báo.
- Nhật ký hoạt động.
- Cấu hình hệ thống (bao gồm cấu hình thương hiệu).

Không cần lưu nội dung file ảnh trực tiếp trong database.

Agent được chủ động thiết kế schema, index, transaction, cơ chế migration và tổ chức dữ liệu phù hợp.

Cần có cơ chế sao lưu, khôi phục và bảo vệ tính toàn vẹn dữ liệu.

## 8. Đồng bộ thư viện ảnh

Nhân viên cửa hàng vẫn có thể sử dụng Windows Explorer để quản lý ảnh trực tiếp như thói quen hiện tại.

Photohub cần phát hiện và đồng bộ những thay đổi bên ngoài ứng dụng:

- Thêm ảnh.
- Xóa ảnh.
- Đổi tên file.
- Di chuyển file.
- Thêm hoặc thay đổi thư mục.

Hỗ trợ:

- Đồng bộ tự động.
- Kiểm tra lại thư viện khi khởi động.
- Đồng bộ thủ công bằng nút bấm.
- Hiển thị trạng thái và kết quả đồng bộ.
- Xử lý ảnh chưa xác định được chủ sở hữu.
- Phát hiện các file bị thiếu hoặc thay đổi.

Không tự động xóa hồ sơ khách hàng hoặc lịch sử tiếp nhận khi phát hiện file không còn tồn tại.

Mục đích là để ứng dụng thích nghi với quy trình làm việc hiện tại của cửa hàng, thay vì bắt buộc nhân viên thay đổi toàn bộ thói quen.

## 9. Kết nối mạng và QR Code

Ứng dụng không cần điều khiển hoặc quản lý Windows Mobile Hotspot.

Người quản trị tự thiết lập, bật hoặc tắt Wi-Fi bằng Windows hoặc thiết bị mạng hiện có.

Photohub chỉ cần:

- Phát hiện trạng thái kết nối mạng.
- Phát hiện trạng thái Hotspot nếu hệ thống hỗ trợ.
- Hiển thị địa chỉ IP và địa chỉ truy cập website.
- Thông báo khi mạng hoặc dịch vụ không khả dụng.
- Phát hiện thay đổi địa chỉ mạng có thể ảnh hưởng đến việc truy cập.
- Kiểm tra trạng thái hoạt động của Customer Web.
- Cho phép tạm dừng và tiếp tục tiếp nhận ảnh.

### QR Code Generator

Cung cấp giao diện tạo bảng QR dành cho khách hàng.

**QR 1 – Kết nối Wi-Fi**

Người quản trị nhập thủ công:

- SSID.
- Mật khẩu Wi-Fi.
- Kiểu bảo mật nếu cần.

Ứng dụng tự tạo QR Code tương ứng.

**QR 2 – Truy cập website tiếp nhận ảnh**

Ứng dụng tạo QR Code dẫn đến địa chỉ HTTPS của Customer Web.

Hai mã QR được bố trí trên một bảng hướng dẫn đẹp, đồng nhất nhận diện thương hiệu (theo tên thương hiệu đang được cấu hình, xem mục 3.1).

Có thể tùy chỉnh logo, tiêu đề, nội dung hướng dẫn và xuất thành ảnh hoặc PDF để in.

Ưu tiên địa chỉ truy cập ổn định để không phải thường xuyên in lại bảng QR. Đổi tên thương hiệu không làm thay đổi địa chỉ truy cập, nên mã QR cũ vẫn dùng được.

## 10. HTTPS và bảo mật

**Customer Web bắt buộc sử dụng HTTPS với chứng chỉ TLS hợp lệ và được các thiết bị khách hàng tin cậy.**

Mục tiêu:

- Hoạt động tốt trên Safari của iPhone.
- Không xuất hiện cảnh báo chứng chỉ không đáng tin cậy.
- Không yêu cầu khách hàng cài đặt chứng chỉ thủ công.
- Ưu tiên giải pháp cấp chứng chỉ miễn phí.
- Có phương án gia hạn và theo dõi thời hạn chứng chỉ.
- Không cần công khai dịch vụ ra Internet.

Có thể nghiên cứu Let's Encrypt, ACME, DNS-01 Challenge, tên miền và các giải pháp DNS phù hợp với môi trường mạng nội bộ.

Agent cần đánh giá tính khả thi và lựa chọn phương án triển khai thay vì mặc định một giải pháp cụ thể. Cần lưu ý các rủi ro như DNS rebinding protection của router, địa chỉ IP nội bộ thay đổi và gia hạn chứng chỉ.

Các nguyên tắc bảo mật khác:

- Customer Web chỉ được truy cập từ mạng Wi-Fi nội bộ được chỉ định.
- Giao diện quản trị chỉ dành cho người sử dụng máy Windows host.
- Khách hàng chỉ có quyền gửi ảnh và xác nhận thông tin cần thiết.
- Không cho khách truy cập thư viện ảnh hoặc dữ liệu của người khác.
- Kiểm tra file upload và giới hạn tài nguyên phù hợp.
- Bảo vệ dữ liệu cá nhân.
- Bảo vệ database, cấu hình và thông tin chứng chỉ.
- Hạn chế các rủi ro bảo mật phổ biến của ứng dụng web (XSS, path traversal, upload độc hại...).
- Không mở dịch vụ ra Internet khi không cần thiết.

## 11. Cài đặt hệ thống

Cung cấp giao diện Settings dễ hiểu, tập trung vào các cấu hình thực tế:

- **Thương hiệu (Brand Customization) với live preview** (xem mục 3.1).
- Thư mục lưu trữ hình ảnh.
- Cấu hình Customer Web.
- Cấu hình mạng và QR Code.
- HTTPS/TLS.
- Giới hạn upload.
- Thông báo và âm thanh.
- Giao diện (Light/Dark).
- Đồng bộ thư viện.
- Sao lưu và khôi phục.
- Chính sách lưu giữ dữ liệu.
- Khởi động cùng Windows.
- Nhật ký và chẩn đoán lỗi.

Những cấu hình kỹ thuật nâng cao nên được tổ chức hợp lý, không làm phức tạp trải nghiệm của người dùng phổ thông.

## 12. Độ ổn định và hiệu năng

Hệ thống cần được thiết kế để sử dụng thực tế hằng ngày.

- Hỗ trợ nhiều khách hàng gửi ảnh đồng thời.
- Xử lý tốt các file ảnh dung lượng lớn.
- Giao diện không bị treo khi đang upload hoặc đồng bộ.
- Hạn chế mất dữ liệu khi ứng dụng gặp lỗi hoặc mất điện.
- Có khả năng phục hồi sau khi khởi động lại.
- Xử lý các trường hợp upload gián đoạn.
- Hạn chế phát sinh dữ liệu trùng lặp khi thử lại.
- Có thể chạy nền và thu nhỏ xuống System Tray.
- Hiển thị lỗi rõ ràng và dễ hiểu.
- Tối ưu tài nguyên CPU, RAM và ổ đĩa.

## 13. Triển khai và phân phối

Sản phẩm cuối cùng là ứng dụng Windows có thể cài đặt và sử dụng trực tiếp.

- Có file EXE hoặc bộ cài đặt phù hợp.
- Không yêu cầu người dùng thao tác bằng terminal.
- Hạn chế việc phải cài đặt các thành phần phụ thuộc thủ công.
- Có quy trình thiết lập lần đầu (first-run wizard) đơn giản.
- Tự kiểm tra các điều kiện cần thiết để vận hành.
- Có khả năng nâng cấp mà không làm mất dữ liệu.
- Tách dữ liệu người dùng khỏi file chương trình.
- Hoạt động nội bộ mà không phụ thuộc thường xuyên vào Internet, ngoại trừ các tác vụ cần thiết như cấp và gia hạn chứng chỉ.

Không phát triển ứng dụng Android hoặc iOS riêng. Thiết bị di động sử dụng Customer Web.

## 14. Định hướng dành cho Development Agent

Tài liệu này mô tả mục tiêu sản phẩm, nhu cầu nghiệp vụ và trải nghiệm mong muốn, không phải một bản đặc tả kiến trúc bắt buộc.

Agent được quyền:

- Nghiên cứu và lựa chọn công nghệ.
- Thiết kế kiến trúc hệ thống.
- Lựa chọn thư viện và framework.
- Thiết kế database.
- Sáng tạo UI/UX.
- Đề xuất phương án triển khai tốt hơn.
- Tối ưu hoặc đơn giản hóa những chức năng chưa hợp lý.
- Bổ sung những tính năng thực sự cần thiết cho trải nghiệm sử dụng.

Ưu tiên giải pháp đơn giản nhưng hiệu quả. Không bổ sung công nghệ hoặc tính năng chỉ vì chúng có vẻ hiện đại.

Nên phát triển theo từng giai đoạn, kiểm chứng các rủi ro kỹ thuật quan trọng (đặc biệt là HTTPS hợp lệ trên iPhone, upload ổn định, đóng gói installer) từ sớm, sau đó tích hợp và hoàn thiện toàn bộ sản phẩm.

Không đánh đổi chất lượng giao diện để lấy tốc độ triển khai.

Không đánh đổi sự ổn định và an toàn dữ liệu để lấy hiệu ứng hình ảnh.

## 15. Tầm nhìn sản phẩm hoàn chỉnh

Photohub phải là một sản phẩm có thể bàn giao trực tiếp cho cửa hàng chụp ảnh và sử dụng hằng ngày.

Người quản trị chỉ cần mở ứng dụng, kiểm tra trạng thái hoạt động và bắt đầu tiếp nhận ảnh.

Khách hàng chỉ cần kết nối Wi-Fi, quét QR và gửi ảnh.

Mọi công việc phân loại, lưu trữ, nhận diện khách hàng, thống kê và đồng bộ được hệ thống hỗ trợ tự động.

Sản phẩm cuối cùng cần đạt được năm yếu tố:

**ĐẸP – DỄ DÙNG – NHANH – ỔN ĐỊNH – AN TOÀN.**
