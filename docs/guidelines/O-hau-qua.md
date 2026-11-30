# Hướng dẫn gán nhãn Nhóm O: hậu quả (Outcome)

- Câu hỏi chuẩn: Hậu quả va chạm và mức độ hư hỏng quan sát được là gì?
- Tên thực thể lấy từ Nhóm E. Nếu E có A và B, O tự điền cả hai; nếu E chỉ có A (va chạm một xe tự trượt hoặc tự lật, C là K18), O tự điền A.
- C va chạm: chọn mọi dấu hiệu thấy rõ; mức độ tự suy ra là mức cao nhất trong các dấu hiệu đã chọn. C suýt va chạm: hệ thống tự điền "không va chạm".
- Nếu video bị cắt quá nhiều hoặc không có cảnh liên quan để xác định hậu quả va chạm, chọn "Không thể xác định mức độ" thay vì đoán; lựa chọn này không đi cùng dấu hiệu nào khác.
- Không ghi thương tích hay tử vong. Chỉ ghi hậu quả vật lý nhìn thấy.
- Mức độ tính cho toàn sự kiện: lấy mức cao nhất trong các bên.

## O đọc từ C

| Nhóm C | Nhóm O |
| --- | --- |
| Suýt va chạm | Tự điền "không va chạm", không cần chọn gì. |
| Không rõ loại sự kiện (chỉ có ở câu C cũ) | Tự điền "không va chạm", không cần chọn gì. |
| Va chạm | Chọn mọi dấu hiệu thấy rõ, ít nhất một dấu hiệu; mức độ tự suy ra là mức cao nhất trong các dấu hiệu đã chọn. Nếu không thể xác định, chọn riêng "Không thể xác định mức độ". |
| Không thể xác định mức độ | Chọn khi video bị cắt quá nhiều hoặc không có cảnh liên quan để xác định hậu quả; không chọn thêm dấu hiệu. |

Suýt va chạm chỉ dùng khi không có thiệt hại; bên né ngã, trượt hoặc chạm thực thể khác thì C là "va chạm" và ghi dấu hiệu theo hậu quả nhìn thấy.

## Các ô

| Ô | Lựa chọn |
| --- | --- |
| 1. Mức độ | không va chạm · va chạm nhẹ · va chạm vừa · va chạm mạnh · không thể xác định mức độ |
| 2. Dấu hiệu nhìn thấy rõ | chọn mọi dấu hiệu hiện ra, xếp theo mức độ như bảng dưới; lựa chọn "không thể xác định mức độ" chỉ dùng riêng khi không thể đánh giá |

| Mức độ | Dấu hiệu nhìn thấy rõ |
| --- | --- |
| Va chạm nhẹ | có chạm nhưng các bên vẫn giữ thăng bằng |
| Va chạm vừa | xe đổ tại chỗ · người ngã tại chỗ · xoay ngang mất lái · xe lệch khỏi quỹ đạo hoặc xê dịch nhẹ · có hư hỏng nhìn thấy được ở thân xe (ô tô) |
| Va chạm mạnh | bị lật · người bị hất văng khỏi xe · xe bị đẩy hoặc kéo đi xa khỏi vị trí ban đầu · biến dạng nghiêm trọng, cấu trúc xe bị phá vỡ rõ rệt |

Thấy dấu hiệu của nhiều mức thì chọn hết; mức độ là mức cao nhất trong các dấu hiệu đã chọn, annotator không chọn mức độ.
Chỉ chọn dấu hiệu khi thấy rõ trong video.
Hậu quả bị cắt hoặc bị che: chọn những gì thấy rõ, không đoán thêm; đã có chạm thì tối thiểu là "va chạm nhẹ".

## Định nghĩa dấu hiệu

| Dấu hiệu | Khi nào chọn |
| --- | --- |
| có chạm nhưng các bên vẫn giữ thăng bằng | Có tiếp xúc, không bên nào ngã, xoay hay bị hất. Không đi cùng dấu hiệu khác. |
| xe đổ tại chỗ | Xe đổ xuống cạnh điểm va chạm. |
| người ngã tại chỗ | Người ngã xuống cạnh điểm va chạm, vẫn ở cạnh xe. |
| xoay ngang mất lái | Xe bị xoay ngang và mất lái sau cú va chạm. |
| có hư hỏng nhìn thấy được ở thân xe (ô tô) | Thân ô tô có hư hỏng nhìn thấy được. |
| bị lật | Xe lật nghiêng hoặc lật ngửa. |
| người bị hất văng khỏi xe | Người tách khỏi xe: bay lên, lên nắp ca-pô, lăn hoặc trượt ra khỏi chỗ xe đổ. |
| xe lệch khỏi quỹ đạo hoặc xê dịch nhẹ sau va chạm | Xe bị lệch khỏi hướng đi hoặc dịch chuyển nhẹ so với vị trí trước va chạm. |
| xe bị đẩy hoặc kéo đi xa khỏi vị trí ban đầu | Cả xe bị đẩy hoặc kéo đi một khoảng cách rõ rệt so với vị trí trước va chạm. |
| biến dạng nghiêm trọng, cấu trúc xe bị phá vỡ rõ rệt | Thân hoặc khung xe bị bẹp. Trầy xước, vỡ đèn, vỡ gương hoặc móp nhỏ không tính. |

## Cơ sở

- GraDE (Darji & Gondaliya, Journal of Trends in Computer Science and Smart Technology 8(4), 2026, doi:10.36548/jtcsst.2026.4.006) chấm mức độ vật lý nhìn thấy, không chấm thương tích: một dấu hiệu nặng thấy rõ là đủ (lật, biến dạng lớn, xe bị xoay hoặc hất khỏi quỹ đạo), còn va chạm nhẹ là chạm mà xe vẫn đứng thẳng và giữ quỹ đạo.
- SHRP 2 Naturalistic Driving Study chấm mức độ va chạm theo các tiêu chí rời rạc (Level 1-4), không theo cảm nhận chung.

## Mẫu câu

| Trường hợp | Mẫu câu |
| --- | --- |
| Có va chạm | [Chủ thể] và [đối tượng] [1], [2]. |
| Chỉ một bên (C là K18, không có đối tượng) | [Chủ thể]: [2]. |
| Không va chạm | Không quan sát thấy va chạm hoặc hư hỏng phương tiện. |
