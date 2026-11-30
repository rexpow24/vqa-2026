-- O.v6 adds an explicit unknown-severity choice for clips that omit the relevant outcome scene.
insert into public.codebook_versions (id, qgroup, version, content, sha256, frozen_on)
values ('O.v6', 'O', 6, $cb${
  "group": "O",
  "version": 6,
  "frozen_on": "2026-11-30",
  "source": "docs/guidelines/O-hau-qua.md",
  "question": "Hậu quả va chạm và mức độ hư hỏng quan sát được là gì?",
  "templates": [
    {
      "case": "Có va chạm",
      "text": "[Các bên đã khai báo] [1], [2]."
    },
    {
      "case": "Chỉ một bên được khai báo ở E",
      "text": "[Chủ thể]: [2]."
    },
    {
      "case": "Không va chạm",
      "text": "Không quan sát thấy va chạm hoặc hư hỏng phương tiện."
    },
    {
      "case": "Không thể xác định mức độ",
      "text": "Không thể xác định mức độ va chạm vì video bị cắt quá nhiều hoặc không có cảnh liên quan."
    }
  ],
  "constraints": [
    "Mức độ tự suy ra từ C và dấu hiệu, annotator không chọn.",
    "C suýt va chạm (hoặc C cũ không rõ loại sự kiện): mức độ là \"không va chạm\", không có dấu hiệu.",
    "C va chạm: chọn ít nhất một dấu hiệu thấy rõ; mức độ là mức cao nhất trong các dấu hiệu đã chọn, hoặc chọn không thể xác định mức độ khi video bị cắt quá nhiều hay thiếu cảnh liên quan.",
    "Lựa chọn không thể xác định mức độ không đi cùng dấu hiệu va chạm nào khác.",
    "\"có chạm nhưng các bên vẫn giữ thăng bằng\" không đi cùng dấu hiệu nào khác.",
    "Các bên tự điền theo số bên đã khai báo ở nhóm E: A nếu chỉ có một bên; A và B nếu có hai bên. Không chỉnh sửa.",
    "Va chạm vừa: chọn dấu hiệu xe chỉ lệch khỏi quỹ đạo hoặc xê dịch nhẹ sau va chạm. Va chạm mạnh: chọn dấu hiệu xe bị đẩy hoặc kéo đi xa so với vị trí ban đầu."
  ],
  "cells": [
    {
      "id": "parties",
      "label": "Các bên",
      "required": true,
      "from_entities": true,
      "auto_fill": "Tự chọn tất cả bên đã khai báo ở nhóm E (A hoặc A và B); không chỉnh sửa.",
      "options": [],
      "read_only": true
    },
    {
      "id": "level",
      "label": "Mức độ",
      "required": true,
      "read_only": true,
      "auto_fill": "Tự suy ra từ C và dấu hiệu: C suýt va chạm là không va chạm; C va chạm lấy mức cao nhất từ dấu hiệu, hoặc không thể xác định khi video bị cắt quá nhiều hay thiếu cảnh liên quan.",
      "options": [
        {
          "id": "level.none",
          "label": "không va chạm",
          "rank": 0
        },
        {
          "id": "level.minor",
          "label": "va chạm nhẹ",
          "rank": 1
        },
        {
          "id": "level.moderate",
          "label": "va chạm vừa",
          "rank": 2
        },
        {
          "id": "level.severe",
          "label": "va chạm mạnh",
          "rank": 3
        },
        {
          "id": "level.unclear",
          "label": "không thể xác định mức độ",
          "rank": -1
        }
      ]
    },
    {
      "id": "signs",
      "label": "Dấu hiệu nhìn thấy rõ",
      "required": true,
      "multiple": true,
      "note": "Chọn mọi dấu hiệu thấy rõ trong video. Chỉ chọn Không thể xác định mức độ khi video bị cắt quá nhiều hoặc thiếu cảnh liên quan; lựa chọn này không đi cùng dấu hiệu khác.",
      "options": [
        {
          "id": "sign.contact_balanced",
          "label": "có chạm nhưng các bên vẫn giữ thăng bằng",
          "level": "level.minor",
          "exclusive": true
        },
        {
          "id": "sign.vehicle_fell",
          "label": "xe đổ tại chỗ",
          "level": "level.moderate"
        },
        {
          "id": "sign.person_fell",
          "label": "người ngã tại chỗ",
          "level": "level.moderate"
        },
        {
          "id": "sign.spun_or_lost_control",
          "label": "xoay ngang mất lái",
          "level": "level.moderate"
        },
        {
          "id": "sign.visible_body_damage",
          "label": "có hư hỏng nhìn thấy được ở thân xe (ô tô)",
          "level": "level.moderate"
        },
        {
          "id": "sign.overturned",
          "label": "bị lật",
          "level": "level.severe"
        },
        {
          "id": "sign.person_thrown",
          "label": "người bị hất văng khỏi xe",
          "level": "level.severe"
        },
        {
          "id": "sign.vehicle_shifted_slightly",
          "label": "xe lệch khỏi quỹ đạo hoặc xê dịch nhẹ sau va chạm",
          "level": "level.moderate"
        },
        {
          "id": "sign.vehicle_thrown",
          "label": "xe bị đẩy hoặc kéo đi xa khỏi vị trí ban đầu",
          "level": "level.severe"
        },
        {
          "id": "sign.major_deformation",
          "label": "biến dạng nghiêm trọng, cấu trúc xe bị phá vỡ rõ rệt",
          "level": "level.severe"
        },
        {
          "id": "sign.severity_unclear",
          "label": "Không thể xác định mức độ (video bị cắt nhiều hoặc thiếu cảnh liên quan)",
          "level": "level.unclear",
          "exclusive": true
        }
      ]
    }
  ],
  "inferred_from": "C",
  "derivation": "Mức độ = mức cao nhất trong các dấu hiệu thấy rõ. Khi video bị cắt quá nhiều hoặc thiếu cảnh liên quan để xác định hậu quả, chọn không thể xác định mức độ.",
  "references": [
    "Darji, M. & Gondaliya, N. (2026). GraDE: A Severity-Graded Dashcam Event Dataset with Per-Video Adaptive Segmentation. Journal of Trends in Computer Science and Smart Technology 8(4), 1018-1045. doi:10.36548/jtcsst.2026.4.006",
    "SHRP 2 Naturalistic Driving Study crash severity levels 1-4, as summarised in Li, Hao, Gibbons & Medina (2023), Understanding Crashes Involving Roadway Objects with SHRP 2 Naturalistic Driving Study Data, report 23-UR-124."
  ]
}$cb$::jsonb, '1e44bb61eaca57685034f6c8f4de099202ded65c07a021a1b7232f51da54beee', '2026-11-30');
