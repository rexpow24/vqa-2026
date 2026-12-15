-- Shrink codebook_versions to sequential per-round versions, remove group V,
-- and normalize qa_annotations / video_entities to the target schemas.
begin;

-- 1. Pause revision logging and entity-reference guard during system-wide version shrink.
alter table public.qa_annotations disable trigger validate_qa_annotation_trigger;
alter table public.qa_annotations disable trigger record_qa_annotation_revision_trigger;
alter table public.video_entities disable trigger guard_referenced_entity_trigger;

-- 2. Remove obsolete group V annotations and revisions.
delete from public.qa_annotations q
using public.video_drafts d
where q.draft_id = d.id and d.qgroup = 'V';

delete from public.qa_annotation_revisions r
using public.video_drafts d
where r.draft_id = d.id and d.qgroup = 'V';

-- 3. Upsert the 17 shrunk codebook_versions (keeping old IDs until rows migrate).
insert into public.codebook_versions (id, qgroup, version, content, sha256, frozen_on) values
  ('Attr.v1', 'Attr', 1, $cb${
  "group": "Attr",
  "version": 1,
  "frozen_on": "2026-11-16",
  "source": "docs/guidelines/Attr-ben-gop-phan.md",
  "question": "Bên nào đóng vai trò chính dẫn đến va chạm, dựa trên bằng chứng thị giác?",
  "templates": [
    {
      "case": "Một bên",
      "text": "{A}."
    },
    {
      "case": "Hai bên",
      "text": "Cả {A} và {B}."
    },
    {
      "case": "Không rõ",
      "text": "Không thể xác định."
    }
  ],
  "keyframes": [
    "start",
    "end"
  ],
  "cells": [
    {
      "id": "parties",
      "label": "Bên góp phần chính",
      "required": true,
      "from_entities": true,
      "max_entities": 2,
      "options": [
        {
          "id": "parties.unclear",
          "label": "không rõ"
        }
      ]
    }
  ]
}$cb$::jsonb, 'f87a7a91f8e1d732b5852044470aa20d4c05695034f28334ddc943d46900cf9b', '2026-11-16'),
  ('C.v1', 'C', 1, $cb${
  "group": "C",
  "version": 1,
  "frozen_on": "2026-11-16",
  "source": "docs/guidelines/C-nguyen-nhan.md",
  "question": "Nguyên nhân trực tiếp hoặc hành động ngay trước va chạm là gì?",
  "templates": [
    {
      "case": "Va chạm",
      "text": "{subject} {action}( và {speed}), {relation} {object}, dẫn đến va chạm."
    },
    {
      "case": "Suýt va chạm",
      "text": "{subject} {action}( và {speed}), {relation} {object}, suýt xảy ra va chạm."
    },
    {
      "case": "Không rõ loại sự kiện",
      "text": "{subject} {action}( và {speed}), {relation} {object}."
    },
    {
      "case": "Cả A và B, va chạm",
      "text": "{A} {action_A}, đồng thời {B} {action_B}, đi vào đường đi của nhau, dẫn đến va chạm."
    },
    {
      "case": "Cả A và B, suýt va chạm",
      "text": "{A} {action_A}, đồng thời {B} {action_B}, đi vào đường đi của nhau, suýt xảy ra va chạm."
    },
    {
      "case": "Cả A và B, không rõ loại sự kiện",
      "text": "{A} {action_A}, đồng thời {B} {action_B}, đi vào đường đi của nhau."
    }
  ],
  "keyframes": [
    "start",
    "end"
  ],
  "cells": [
    {
      "id": "event_type",
      "label": "Loại sự kiện",
      "required": true,
      "options": [
        {
          "id": "event_type.collision",
          "label": "va chạm"
        },
        {
          "id": "event_type.near_miss",
          "label": "suýt va chạm"
        },
        {
          "id": "event_type.unclear",
          "label": "không rõ"
        }
      ]
    },
    {
      "id": "subject",
      "label": "Chủ thể",
      "required": true,
      "from_entities": true,
      "options": [
        {
          "id": "subject.both",
          "label": "cả hai bên"
        },
        {
          "id": "subject.unclear",
          "label": "không rõ"
        }
      ]
    },
    {
      "id": "object",
      "label": "Đối tượng",
      "required": false,
      "from_entities": true,
      "auto_fill": "Đối tượng: video có 2 thực thể thì hệ thống tự điền bên còn lại; từ 3 thực thể trở lên thì chọn từ E.",
      "options": []
    },
    {
      "id": "conflict_type",
      "label": "Kiểu xung đột",
      "required": true,
      "options": [
        {
          "id": "conflict_type.k01",
          "label": "Xe phía trước dừng hoặc đứng yên",
          "code": "K01",
          "group": "Cùng chiều, phía trước",
          "relation": "tiến sát phía sau"
        },
        {
          "id": "conflict_type.k02",
          "label": "Xe phía trước phanh, giảm tốc",
          "code": "K02",
          "group": "Cùng chiều, phía trước",
          "relation": "ở ngay phía trước"
        },
        {
          "id": "conflict_type.k03",
          "label": "Tiến sát xe phía trước chạy chậm",
          "code": "K03",
          "group": "Cùng chiều, phía trước",
          "relation": "tiến sát phía sau"
        },
        {
          "id": "conflict_type.k04",
          "label": "Chuyển làn, nhập làn",
          "code": "K04",
          "group": "Cùng chiều, bên cạnh",
          "relation": "đi vào đường đi của"
        },
        {
          "id": "conflict_type.k05",
          "label": "Vượt, len giữa các xe",
          "code": "K05",
          "group": "Cùng chiều, bên cạnh",
          "relation": "tiến sát bên hông"
        },
        {
          "id": "conflict_type.k06",
          "label": "Rẽ cắt qua xe đi cùng chiều bên cạnh",
          "code": "K06",
          "group": "Cùng chiều, bên cạnh",
          "relation": "cắt ngang phía trước"
        },
        {
          "id": "conflict_type.k07",
          "label": "Xe đỗ ven đường, mở cửa, ra khỏi chỗ đỗ",
          "code": "K07",
          "group": "Cùng chiều, bên cạnh",
          "relation": "đi vào đường đi của"
        },
        {
          "id": "conflict_type.k08",
          "label": "Lấn sang phần đường ngược chiều",
          "code": "K08",
          "group": "Ngược chiều",
          "relation": "đi đối đầu với"
        },
        {
          "id": "conflict_type.k09",
          "label": "Đi ngược chiều trên làn của người khác",
          "code": "K09",
          "group": "Ngược chiều",
          "relation": "đi đối đầu với"
        },
        {
          "id": "conflict_type.k10",
          "label": "Rẽ trái hoặc quay đầu cắt đầu xe ngược chiều",
          "code": "K10",
          "group": "Ngược chiều",
          "relation": "cắt ngang phía trước"
        },
        {
          "id": "conflict_type.k11",
          "label": "Hai hướng cắt nhau tại giao lộ, cùng đi thẳng",
          "code": "K11",
          "group": "Cắt ngang",
          "relation": "cắt ngang phía trước"
        },
        {
          "id": "conflict_type.k12",
          "label": "Ra từ đường nhánh, hẻm, bãi xe",
          "code": "K12",
          "group": "Cắt ngang",
          "relation": "đi vào đường đi của"
        },
        {
          "id": "conflict_type.k13",
          "label": "Quay đầu giữa đường",
          "code": "K13",
          "group": "Cắt ngang",
          "relation": "cắt ngang phía trước"
        },
        {
          "id": "conflict_type.k14",
          "label": "Băng ngang đường giữa đoạn",
          "code": "K14",
          "group": "Cắt ngang",
          "relation": "cắt ngang phía trước"
        },
        {
          "id": "conflict_type.k15",
          "label": "Người đi bộ băng qua hoặc đi dưới lòng đường",
          "code": "K15",
          "group": "Người đi bộ, động vật",
          "relation": "cắt ngang phía trước"
        },
        {
          "id": "conflict_type.k16",
          "label": "Động vật lao ra đường",
          "code": "K16",
          "group": "Người đi bộ, động vật",
          "relation": "cắt ngang phía trước"
        },
        {
          "id": "conflict_type.k17",
          "label": "Lùi xe vào bên khác",
          "code": "K17",
          "group": "Khác",
          "relation": "tiến sát phía sau"
        },
        {
          "id": "conflict_type.k18",
          "label": "Một bên trượt, văng, không do bên kia",
          "code": "K18",
          "group": "Khác",
          "relation": "không có"
        },
        {
          "id": "conflict_type.unclear",
          "label": "không rõ"
        }
      ]
    },
    {
      "id": "action",
      "label": "Hành động",
      "required": true,
      "parent_cell": "conflict_type",
      "per_party_when": "subject.both",
      "options": [
        {
          "id": "action.k01.no_slowdown",
          "label": "không giảm tốc",
          "parent": "conflict_type.k01"
        },
        {
          "id": "action.k01.accelerate",
          "label": "tăng tốc",
          "parent": "conflict_type.k01"
        },
        {
          "id": "action.k02.hard_brake",
          "label": "phanh gấp",
          "parent": "conflict_type.k02"
        },
        {
          "id": "action.k03.no_slowdown",
          "label": "không giảm tốc",
          "parent": "conflict_type.k03"
        },
        {
          "id": "action.k03.accelerate",
          "label": "tăng tốc",
          "parent": "conflict_type.k03"
        },
        {
          "id": "action.k04.lane_change_left",
          "label": "chuyển sang làn bên trái",
          "parent": "conflict_type.k04"
        },
        {
          "id": "action.k04.lane_change_right",
          "label": "chuyển sang làn bên phải",
          "parent": "conflict_type.k04"
        },
        {
          "id": "action.k05.overtake_left",
          "label": "vượt bên trái",
          "parent": "conflict_type.k05"
        },
        {
          "id": "action.k05.overtake_right",
          "label": "vượt bên phải",
          "parent": "conflict_type.k05"
        },
        {
          "id": "action.k05.filter_between",
          "label": "len giữa",
          "parent": "conflict_type.k05"
        },
        {
          "id": "action.k06.turn_left",
          "label": "rẽ trái",
          "parent": "conflict_type.k06"
        },
        {
          "id": "action.k06.turn_right",
          "label": "rẽ phải",
          "parent": "conflict_type.k06"
        },
        {
          "id": "action.k07.open_door",
          "label": "mở cửa xe",
          "parent": "conflict_type.k07"
        },
        {
          "id": "action.k07.pull_out",
          "label": "ra khỏi chỗ đỗ",
          "parent": "conflict_type.k07"
        },
        {
          "id": "action.k08.encroach_overtaking",
          "label": "lấn khi vượt",
          "parent": "conflict_type.k08"
        },
        {
          "id": "action.k08.encroach_curve",
          "label": "lấn khi vào cua",
          "parent": "conflict_type.k08"
        },
        {
          "id": "action.k08.encroach_straight",
          "label": "lấn khi đi thẳng",
          "parent": "conflict_type.k08"
        },
        {
          "id": "action.k09.wrong_way_straight",
          "label": "đi thẳng ngược chiều",
          "parent": "conflict_type.k09"
        },
        {
          "id": "action.k10.turn_left",
          "label": "rẽ trái",
          "parent": "conflict_type.k10"
        },
        {
          "id": "action.k10.u_turn",
          "label": "quay đầu",
          "parent": "conflict_type.k10"
        },
        {
          "id": "action.k11.left_to_right",
          "label": "từ trái sang phải",
          "parent": "conflict_type.k11"
        },
        {
          "id": "action.k11.right_to_left",
          "label": "từ phải sang trái",
          "parent": "conflict_type.k11"
        },
        {
          "id": "action.k11.straight",
          "label": "đi thẳng",
          "parent": "conflict_type.k11"
        },
        {
          "id": "action.k12.exit_from_left",
          "label": "ra từ bên trái",
          "parent": "conflict_type.k12"
        },
        {
          "id": "action.k12.exit_from_right",
          "label": "ra từ bên phải",
          "parent": "conflict_type.k12"
        },
        {
          "id": "action.k13.u_turn_left",
          "label": "quay đầu sang trái",
          "parent": "conflict_type.k13"
        },
        {
          "id": "action.k13.u_turn_right",
          "label": "quay đầu sang phải",
          "parent": "conflict_type.k13"
        },
        {
          "id": "action.k14.left_to_right",
          "label": "từ trái sang phải",
          "parent": "conflict_type.k14"
        },
        {
          "id": "action.k14.right_to_left",
          "label": "từ phải sang trái",
          "parent": "conflict_type.k14"
        },
        {
          "id": "action.k15.left_to_right",
          "label": "từ trái sang phải",
          "parent": "conflict_type.k15"
        },
        {
          "id": "action.k15.right_to_left",
          "label": "từ phải sang trái",
          "parent": "conflict_type.k15"
        },
        {
          "id": "action.k15.along_road",
          "label": "đi dọc đường",
          "parent": "conflict_type.k15"
        },
        {
          "id": "action.k16.left_to_right",
          "label": "từ trái sang phải",
          "parent": "conflict_type.k16"
        },
        {
          "id": "action.k16.right_to_left",
          "label": "từ phải sang trái",
          "parent": "conflict_type.k16"
        },
        {
          "id": "action.k17.reverse",
          "label": "lùi xe",
          "parent": "conflict_type.k17"
        },
        {
          "id": "action.k18.skid",
          "label": "trượt",
          "parent": "conflict_type.k18"
        },
        {
          "id": "action.k18.run_off_lane",
          "label": "văng khỏi làn",
          "parent": "conflict_type.k18"
        },
        {
          "id": "action.k18.tire_blowout",
          "label": "nổ lốp",
          "parent": "conflict_type.k18"
        }
      ]
    },
    {
      "id": "speed",
      "label": "Tốc độ",
      "required": false,
      "options": [
        {
          "id": "speed.hard_brake",
          "label": "phanh gấp"
        },
        {
          "id": "speed.sudden_stop",
          "label": "dừng đột ngột"
        },
        {
          "id": "speed.accelerate",
          "label": "tăng tốc"
        },
        {
          "id": "speed.no_slowdown",
          "label": "không giảm tốc"
        },
        {
          "id": "speed.stationary",
          "label": "đứng yên"
        },
        {
          "id": "speed.high",
          "label": "tốc độ cao",
          "phrase": "chạy tốc độ cao"
        }
      ]
    }
  ]
}$cb$::jsonb, '9338e46ea3992acc31d77eb1bf728d68b2aec09457e0a25308cbb40915b2ef13', '2026-11-16'),
  ('C.v2', 'C', 2, $cb${
  "group": "C",
  "version": 2,
  "frozen_on": "2026-11-29",
  "source": "docs/guidelines/C-nguyen-nhan.md",
  "question": "Nguyên nhân trực tiếp hoặc hành động ngay trước va chạm là gì?",
  "templates": [
    {
      "case": "Va chạm",
      "text": "{subject} {action}, {relation} {object}, dẫn đến va chạm."
    },
    {
      "case": "Suýt va chạm",
      "text": "{subject} {action}, {relation} {object}, suýt xảy ra va chạm."
    },
    {
      "case": "Cả A và B, va chạm",
      "text": "{A} {action_A}, đồng thời {B} {action_B}, đi vào đường đi của nhau, dẫn đến va chạm."
    },
    {
      "case": "Cả A và B, suýt va chạm",
      "text": "{A} {action_A}, đồng thời {B} {action_B}, đi vào đường đi của nhau, suýt xảy ra va chạm."
    }
  ],
  "keyframes": [
    "start",
    "end"
  ],
  "cells": [
    {
      "id": "event_type",
      "label": "Loại sự kiện",
      "required": true,
      "options": [
        {
          "id": "event_type.collision",
          "label": "va chạm"
        },
        {
          "id": "event_type.near_miss",
          "label": "suýt va chạm"
        }
      ]
    },
    {
      "id": "subject",
      "label": "Chủ thể",
      "required": true,
      "from_entities": true,
      "options": [
        {
          "id": "subject.both",
          "label": "cả hai bên"
        },
        {
          "id": "subject.unclear",
          "label": "không rõ"
        }
      ]
    },
    {
      "id": "object",
      "label": "Đối tượng",
      "required": false,
      "from_entities": true,
      "auto_fill": "Đối tượng: video có 2 thực thể thì hệ thống tự điền bên còn lại; từ 3 thực thể trở lên thì chọn từ E.",
      "options": []
    },
    {
      "id": "conflict_type",
      "label": "Kiểu xung đột",
      "required": true,
      "options": [
        {
          "id": "conflict_type.k01",
          "label": "Xe phía trước dừng hoặc đứng yên",
          "code": "K01",
          "group": "Cùng chiều, phía trước",
          "relation": "tiến sát phía sau"
        },
        {
          "id": "conflict_type.k02",
          "label": "Xe phía trước phanh, giảm tốc",
          "code": "K02",
          "group": "Cùng chiều, phía trước",
          "relation": "ở ngay phía trước"
        },
        {
          "id": "conflict_type.k03",
          "label": "Tiến sát xe phía trước chạy chậm",
          "code": "K03",
          "group": "Cùng chiều, phía trước",
          "relation": "tiến sát phía sau"
        },
        {
          "id": "conflict_type.k04",
          "label": "Chuyển làn, nhập làn",
          "code": "K04",
          "group": "Cùng chiều, bên cạnh",
          "relation": "đi vào đường đi của"
        },
        {
          "id": "conflict_type.k05",
          "label": "Vượt, len giữa các xe",
          "code": "K05",
          "group": "Cùng chiều, bên cạnh",
          "relation": "tiến sát bên hông"
        },
        {
          "id": "conflict_type.k06",
          "label": "Rẽ cắt qua xe đi cùng chiều bên cạnh",
          "code": "K06",
          "group": "Cùng chiều, bên cạnh",
          "relation": "cắt ngang phía trước"
        },
        {
          "id": "conflict_type.k07",
          "label": "Xe đỗ ven đường, mở cửa, ra khỏi chỗ đỗ",
          "code": "K07",
          "group": "Cùng chiều, bên cạnh",
          "relation": "đi vào đường đi của"
        },
        {
          "id": "conflict_type.k08",
          "label": "Lấn sang phần đường ngược chiều",
          "code": "K08",
          "group": "Ngược chiều",
          "relation": "đi đối đầu với"
        },
        {
          "id": "conflict_type.k09",
          "label": "Đi ngược chiều trên làn của người khác",
          "code": "K09",
          "group": "Ngược chiều",
          "relation": "đi đối đầu với"
        },
        {
          "id": "conflict_type.k10",
          "label": "Rẽ trái hoặc quay đầu cắt đầu xe ngược chiều",
          "code": "K10",
          "group": "Ngược chiều",
          "relation": "cắt ngang phía trước"
        },
        {
          "id": "conflict_type.k11",
          "label": "Hai hướng cắt nhau tại giao lộ, cùng đi thẳng",
          "code": "K11",
          "group": "Cắt ngang",
          "relation": "cắt ngang phía trước"
        },
        {
          "id": "conflict_type.k12",
          "label": "Ra từ đường nhánh, hẻm, bãi xe",
          "code": "K12",
          "group": "Cắt ngang",
          "relation": "đi vào đường đi của"
        },
        {
          "id": "conflict_type.k13",
          "label": "Quay đầu giữa đường",
          "code": "K13",
          "group": "Cắt ngang",
          "relation": "cắt ngang phía trước"
        },
        {
          "id": "conflict_type.k14",
          "label": "Băng ngang đường giữa đoạn, không ở giao lộ",
          "code": "K14",
          "group": "Cắt ngang",
          "relation": "cắt ngang phía trước"
        },
        {
          "id": "conflict_type.k15",
          "label": "Người đi bộ băng qua hoặc đi dưới lòng đường",
          "code": "K15",
          "group": "Người đi bộ, động vật",
          "relation": "cắt ngang phía trước"
        },
        {
          "id": "conflict_type.k16",
          "label": "Động vật lao ra đường",
          "code": "K16",
          "group": "Người đi bộ, động vật",
          "relation": "cắt ngang phía trước"
        },
        {
          "id": "conflict_type.k17",
          "label": "Lùi xe vào bên khác",
          "code": "K17",
          "group": "Khác",
          "relation": "tiến sát phía sau"
        },
        {
          "id": "conflict_type.k18",
          "label": "Một bên trượt, văng, không do bên kia",
          "code": "K18",
          "group": "Khác",
          "relation": "không có"
        },
        {
          "id": "conflict_type.unclear",
          "label": "không rõ"
        }
      ]
    },
    {
      "id": "action",
      "label": "Hành động",
      "required": true,
      "parent_cell": "conflict_type",
      "per_party_when": "subject.both",
      "options": [
        {
          "id": "action.k01.no_slowdown",
          "label": "không giảm tốc",
          "parent": "conflict_type.k01"
        },
        {
          "id": "action.k01.accelerate",
          "label": "tăng tốc",
          "parent": "conflict_type.k01"
        },
        {
          "id": "action.k02.hard_brake",
          "label": "phanh gấp",
          "parent": "conflict_type.k02"
        },
        {
          "id": "action.k03.no_slowdown",
          "label": "không giảm tốc",
          "parent": "conflict_type.k03"
        },
        {
          "id": "action.k03.accelerate",
          "label": "tăng tốc",
          "parent": "conflict_type.k03"
        },
        {
          "id": "action.k04.lane_change_left",
          "label": "chuyển sang làn bên trái",
          "parent": "conflict_type.k04"
        },
        {
          "id": "action.k04.lane_change_right",
          "label": "chuyển sang làn bên phải",
          "parent": "conflict_type.k04"
        },
        {
          "id": "action.k05.overtake_left",
          "label": "vượt bên trái",
          "parent": "conflict_type.k05"
        },
        {
          "id": "action.k05.overtake_right",
          "label": "vượt bên phải",
          "parent": "conflict_type.k05"
        },
        {
          "id": "action.k05.filter_between",
          "label": "len giữa",
          "parent": "conflict_type.k05"
        },
        {
          "id": "action.k06.turn_left",
          "label": "rẽ trái",
          "parent": "conflict_type.k06"
        },
        {
          "id": "action.k06.turn_right",
          "label": "rẽ phải",
          "parent": "conflict_type.k06"
        },
        {
          "id": "action.k07.open_door",
          "label": "mở cửa xe",
          "parent": "conflict_type.k07"
        },
        {
          "id": "action.k07.pull_out",
          "label": "ra khỏi chỗ đỗ",
          "parent": "conflict_type.k07"
        },
        {
          "id": "action.k07.motorbike_fell_person_stepped_down",
          "label": "người trên xe bước xuống",
          "parent": "conflict_type.k07"
        },
        {
          "id": "action.k08.encroach_overtaking",
          "label": "lấn khi vượt",
          "parent": "conflict_type.k08"
        },
        {
          "id": "action.k08.encroach_curve",
          "label": "lấn khi vào cua",
          "parent": "conflict_type.k08"
        },
        {
          "id": "action.k08.encroach_straight",
          "label": "lấn khi đi thẳng",
          "parent": "conflict_type.k08"
        },
        {
          "id": "action.k09.wrong_way_straight",
          "label": "đi thẳng ngược chiều",
          "parent": "conflict_type.k09"
        },
        {
          "id": "action.k10.turn_left",
          "label": "rẽ trái",
          "parent": "conflict_type.k10"
        },
        {
          "id": "action.k10.u_turn",
          "label": "quay đầu",
          "parent": "conflict_type.k10"
        },
        {
          "id": "action.k11.left_to_right",
          "label": "từ trái sang phải",
          "parent": "conflict_type.k11"
        },
        {
          "id": "action.k11.right_to_left",
          "label": "từ phải sang trái",
          "parent": "conflict_type.k11"
        },
        {
          "id": "action.k11.straight",
          "label": "đi thẳng",
          "parent": "conflict_type.k11"
        },
        {
          "id": "action.k12.exit_from_left",
          "label": "ra từ bên trái",
          "parent": "conflict_type.k12"
        },
        {
          "id": "action.k12.exit_from_right",
          "label": "ra từ bên phải",
          "parent": "conflict_type.k12"
        },
        {
          "id": "action.k13.u_turn_left",
          "label": "quay đầu sang trái",
          "parent": "conflict_type.k13"
        },
        {
          "id": "action.k13.u_turn_right",
          "label": "quay đầu sang phải",
          "parent": "conflict_type.k13"
        },
        {
          "id": "action.k14.left_to_right",
          "label": "từ trái sang phải",
          "parent": "conflict_type.k14"
        },
        {
          "id": "action.k14.right_to_left",
          "label": "từ phải sang trái",
          "parent": "conflict_type.k14"
        },
        {
          "id": "action.k15.left_to_right",
          "label": "từ trái sang phải",
          "parent": "conflict_type.k15"
        },
        {
          "id": "action.k15.right_to_left",
          "label": "từ phải sang trái",
          "parent": "conflict_type.k15"
        },
        {
          "id": "action.k15.along_road",
          "label": "đi dọc đường",
          "parent": "conflict_type.k15"
        },
        {
          "id": "action.k16.left_to_right",
          "label": "từ trái sang phải",
          "parent": "conflict_type.k16"
        },
        {
          "id": "action.k16.right_to_left",
          "label": "từ phải sang trái",
          "parent": "conflict_type.k16"
        },
        {
          "id": "action.k17.reverse",
          "label": "lùi xe",
          "parent": "conflict_type.k17"
        },
        {
          "id": "action.k18.skid",
          "label": "trượt",
          "parent": "conflict_type.k18"
        },
        {
          "id": "action.k18.run_off_lane",
          "label": "văng khỏi làn",
          "parent": "conflict_type.k18"
        },
        {
          "id": "action.k18.tire_blowout",
          "label": "nổ lốp",
          "parent": "conflict_type.k18"
        }
      ]
    }
  ]
}$cb$::jsonb, '6d0241eb648e79adbc7d488534ba2f00907738c3ba3ad2a92a1269fa7847fc8c', '2026-11-29'),
  ('E.v1', 'E', 1, $cb${
  "group": "E",
  "version": 1,
  "frozen_on": "2026-11-16",
  "source": "docs/guidelines/E-thuc-the.md",
  "question": "Loại phương tiện và màu sắc của các bên liên quan là gì?",
  "templates": [
    {
      "case": "Ô tô có camera hành trình",
      "text": "Xe ô tô (có camera hành trình)"
    },
    {
      "case": "Ô tô khác",
      "text": "Xe ô tô màu [4]"
    },
    {
      "case": "Xe khách, xe tải",
      "text": "[1] [2] màu [4]"
    },
    {
      "case": "Xe máy, xe hai bánh",
      "text": "Xe máy màu [4] do người mặc áo [5] điều khiển (chở [6] người, khi từ 2 trở lên)"
    },
    {
      "case": "Xe máy điện, xe đạp điện",
      "text": "Xe máy điện màu [4] do người mặc áo [5] điều khiển (chở [6] người, khi từ 2 trở lên)"
    },
    {
      "case": "Xe cứu thương, xe ba gác, khác",
      "text": "[1] màu [4]"
    },
    {
      "case": "Người đi bộ",
      "text": "Người đi bộ mặc áo [5]"
    },
    {
      "case": "Động vật",
      "text": "Động vật"
    }
  ],
  "per_entity": true,
  "cells": [
    {
      "id": "type",
      "label": "Loại",
      "required": true,
      "when": "Luôn điền",
      "options": [
        {
          "id": "type.car",
          "label": "ô tô"
        },
        {
          "id": "type.bus",
          "label": "xe khách"
        },
        {
          "id": "type.truck",
          "label": "xe tải"
        },
        {
          "id": "type.ambulance",
          "label": "xe cứu thương"
        },
        {
          "id": "type.motorbike",
          "label": "xe máy, xe hai bánh"
        },
        {
          "id": "type.electric_two_wheeler",
          "label": "xe máy điện, xe đạp điện"
        },
        {
          "id": "type.cargo_tricycle",
          "label": "xe ba gác"
        },
        {
          "id": "type.pedestrian",
          "label": "người đi bộ"
        },
        {
          "id": "type.animal",
          "label": "động vật"
        },
        {
          "id": "type.other",
          "label": "khác",
          "free_text": true
        }
      ]
    },
    {
      "id": "size",
      "label": "Cỡ",
      "required": false,
      "when": "Chỉ với xe khách, xe tải",
      "options": [
        {
          "id": "size.large",
          "label": "to"
        },
        {
          "id": "size.small",
          "label": "nhỏ"
        }
      ]
    },
    {
      "id": "dashcam",
      "label": "Camera hành trình",
      "required": false,
      "when": "Chỉ với ô tô",
      "options": [
        {
          "id": "dashcam.yes",
          "label": "có"
        },
        {
          "id": "dashcam.no",
          "label": "không"
        }
      ]
    },
    {
      "id": "vehicle_color",
      "label": "Màu xe",
      "required": false,
      "when": "Bỏ trống với ô tô có camera hành trình, người đi bộ, động vật",
      "options": [
        {
          "id": "vehicle_color.white",
          "label": "trắng"
        },
        {
          "id": "vehicle_color.black",
          "label": "đen"
        },
        {
          "id": "vehicle_color.gray_silver",
          "label": "xám, bạc"
        },
        {
          "id": "vehicle_color.red",
          "label": "đỏ"
        },
        {
          "id": "vehicle_color.blue_green",
          "label": "xanh"
        },
        {
          "id": "vehicle_color.yellow",
          "label": "vàng"
        },
        {
          "id": "vehicle_color.brown",
          "label": "nâu"
        },
        {
          "id": "vehicle_color.other",
          "label": "màu khác"
        },
        {
          "id": "vehicle_color.light",
          "label": "màu sáng"
        },
        {
          "id": "vehicle_color.dark",
          "label": "màu tối"
        },
        {
          "id": "vehicle_color.unclear",
          "label": "không rõ"
        }
      ]
    },
    {
      "id": "clothing_color",
      "label": "Màu áo người điều khiển",
      "required": false,
      "when": "Chỉ với xe máy, xe hai bánh, xe máy điện, xe đạp điện và người đi bộ",
      "options": [
        {
          "id": "clothing_color.white",
          "label": "trắng"
        },
        {
          "id": "clothing_color.black",
          "label": "đen"
        },
        {
          "id": "clothing_color.gray_silver",
          "label": "xám, bạc"
        },
        {
          "id": "clothing_color.red",
          "label": "đỏ"
        },
        {
          "id": "clothing_color.blue_green",
          "label": "xanh"
        },
        {
          "id": "clothing_color.yellow",
          "label": "vàng"
        },
        {
          "id": "clothing_color.brown",
          "label": "nâu"
        },
        {
          "id": "clothing_color.other",
          "label": "màu khác"
        },
        {
          "id": "clothing_color.light",
          "label": "màu sáng"
        },
        {
          "id": "clothing_color.dark",
          "label": "màu tối"
        },
        {
          "id": "clothing_color.unclear",
          "label": "không rõ"
        }
      ]
    },
    {
      "id": "riders",
      "label": "Số người trên xe",
      "required": false,
      "when": "Chỉ với xe máy, xe hai bánh, xe máy điện, xe đạp điện",
      "options": [
        {
          "id": "riders.one",
          "label": "1"
        },
        {
          "id": "riders.two",
          "label": "2"
        },
        {
          "id": "riders.three_plus",
          "label": "3 trở lên"
        }
      ]
    }
  ]
}$cb$::jsonb, '5b7e38e6c3976de59f38cb6a060551e96c787217982101ef733e0fd486709e20', '2026-11-16'),
  ('E.v2', 'E', 2, $cb${
  "group": "E",
  "version": 2,
  "frozen_on": "2026-11-21",
  "source": "docs/guidelines/E-thuc-the.md",
  "question": "Loại phương tiện và màu sắc của các bên liên quan là gì?",
  "templates": [
    {
      "case": "Ô tô",
      "text": "Xe ô tô màu [4] (có/không có camera hành trình)"
    },
    {
      "case": "Xe khách, xe tải",
      "text": "[1] màu [4]"
    },
    {
      "case": "Xe máy",
      "text": "Xe máy màu [4]"
    },
    {
      "case": "Xe đạp",
      "text": "Xe đạp màu [4]"
    },
    {
      "case": "Xe cứu thương, xe ba gác, khác",
      "text": "[1] màu [4]"
    },
    {
      "case": "Người đi bộ",
      "text": "Người đi bộ mặc áo [5]"
    },
    {
      "case": "Động vật",
      "text": "Động vật"
    }
  ],
  "per_entity": true,
  "cells": [
    {
      "id": "type",
      "label": "Loại",
      "required": true,
      "when": "Luôn điền",
      "options": [
        {
          "id": "type.car",
          "label": "ô tô"
        },
        {
          "id": "type.bus",
          "label": "xe khách"
        },
        {
          "id": "type.truck",
          "label": "xe tải"
        },
        {
          "id": "type.ambulance",
          "label": "xe cứu thương"
        },
        {
          "id": "type.motorbike",
          "label": "xe máy"
        },
        {
          "id": "type.cargo_tricycle",
          "label": "xe ba gác"
        },
        {
          "id": "type.pedestrian",
          "label": "người đi bộ"
        },
        {
          "id": "type.animal",
          "label": "động vật"
        },
        {
          "id": "type.bicycle",
          "label": "xe đạp"
        },
        {
          "id": "type.other",
          "label": "khác",
          "free_text": true
        }
      ]
    },
    {
      "id": "dashcam",
      "label": "Camera hành trình",
      "required": false,
      "when": "Bắt buộc chọn với ô tô",
      "options": [
        {
          "id": "dashcam.yes",
          "label": "có"
        },
        {
          "id": "dashcam.no",
          "label": "không"
        }
      ],
      "required_when": "type.car"
    },
    {
      "id": "vehicle_color",
      "label": "Màu xe",
      "required": false,
      "when": "Bắt buộc với phương tiện có màu; không áp dụng ô tô có dashcam, xe đạp, người đi bộ và động vật",
      "options": [
        {
          "id": "vehicle_color.white_gray_silver",
          "label": "trắng, xám/bạc"
        },
        {
          "id": "vehicle_color.black",
          "label": "đen"
        },
        {
          "id": "vehicle_color.red",
          "label": "đỏ"
        },
        {
          "id": "vehicle_color.blue_green",
          "label": "xanh"
        },
        {
          "id": "vehicle_color.yellow",
          "label": "vàng"
        }
      ]
    },
    {
      "id": "clothing_color",
      "label": "Màu áo người điều khiển",
      "required": false,
      "when": "Chỉ với người đi bộ",
      "options": [
        {
          "id": "clothing_color.white_gray_silver",
          "label": "trắng, xám/bạc"
        },
        {
          "id": "clothing_color.black",
          "label": "đen"
        },
        {
          "id": "clothing_color.red",
          "label": "đỏ"
        },
        {
          "id": "clothing_color.blue_green",
          "label": "xanh"
        },
        {
          "id": "clothing_color.yellow",
          "label": "vàng"
        }
      ]
    }
  ]
}$cb$::jsonb, 'e2b7f80c695721b7b447cfe7973c858627cd5f4e5abb8d3aba5389be0b0c2b1f', '2026-11-21'),
  ('E.v3', 'E', 3, $cb${
  "group": "E",
  "version": 3,
  "frozen_on": "2026-11-23",
  "source": "docs/guidelines/E-thuc-the.md",
  "question": "Loại phương tiện và màu xe của các bên liên quan là gì?",
  "templates": [
    {
      "case": "Ô tô",
      "text": "Xe ô tô màu [3] (có/không có camera hành trình)"
    },
    {
      "case": "Xe khách, xe tải",
      "text": "[1] màu [3]"
    },
    {
      "case": "Xe máy",
      "text": "Xe máy màu [3]"
    },
    {
      "case": "Xe đạp",
      "text": "Xe đạp"
    },
    {
      "case": "Xe cứu thương, xe ba gác",
      "text": "[1] màu [3]"
    },
    {
      "case": "Người đi bộ",
      "text": "Người đi bộ"
    },
    {
      "case": "Động vật",
      "text": "Động vật"
    }
  ],
  "per_entity": true,
  "max_entities": 2,
  "cells": [
    {
      "id": "type",
      "label": "Loại",
      "required": true,
      "when": "Luôn điền",
      "options": [
        {
          "id": "type.car",
          "label": "ô tô"
        },
        {
          "id": "type.bus",
          "label": "xe khách"
        },
        {
          "id": "type.truck",
          "label": "xe tải"
        },
        {
          "id": "type.ambulance",
          "label": "xe cứu thương"
        },
        {
          "id": "type.motorbike",
          "label": "xe máy"
        },
        {
          "id": "type.cargo_tricycle",
          "label": "xe ba gác"
        },
        {
          "id": "type.pedestrian",
          "label": "người đi bộ"
        },
        {
          "id": "type.animal",
          "label": "động vật"
        },
        {
          "id": "type.bicycle",
          "label": "xe đạp"
        }
      ]
    },
    {
      "id": "dashcam",
      "label": "Camera hành trình",
      "required": false,
      "when": "Bắt buộc chọn với ô tô",
      "options": [
        {
          "id": "dashcam.yes",
          "label": "có"
        },
        {
          "id": "dashcam.no",
          "label": "không"
        }
      ],
      "required_when": "type.car"
    },
    {
      "id": "vehicle_color",
      "label": "Màu xe",
      "required": false,
      "when": "Bắt buộc với phương tiện có màu; không áp dụng ô tô có dashcam, xe đạp, người đi bộ và động vật",
      "options": [
        {
          "id": "vehicle_color.white_gray_silver",
          "label": "trắng, xám/bạc"
        },
        {
          "id": "vehicle_color.black",
          "label": "đen"
        },
        {
          "id": "vehicle_color.red",
          "label": "đỏ"
        },
        {
          "id": "vehicle_color.blue_green",
          "label": "xanh"
        },
        {
          "id": "vehicle_color.yellow",
          "label": "vàng"
        }
      ]
    }
  ]
}$cb$::jsonb, '632d7f06cce20407809c1dec4c49b157631ab41784b906d4b73ca57ca947c2bb', '2026-11-23'),
  ('O.v1', 'O', 1, $cb${
  "group": "O",
  "version": 1,
  "frozen_on": "2026-11-15",
  "source": "docs/guidelines/O-hau-qua.md",
  "question": "Hậu quả va chạm và mức độ hư hỏng quan sát được là gì?",
  "templates": [
    {
      "case": "Có va chạm",
      "text": "[Chủ thể] và [đối tượng] [1], [2]."
    },
    {
      "case": "Chỉ một bên (C là K18, không có đối tượng)",
      "text": "[Chủ thể] [2]."
    },
    {
      "case": "Không va chạm",
      "text": "Không quan sát thấy va chạm hoặc hư hỏng phương tiện."
    },
    {
      "case": "Không rõ",
      "text": "Không thể xác định."
    }
  ],
  "constraints": [
    "Ràng buộc với C: loại sự kiện \"va chạm\" thì mức độ không được là \"không va chạm\"; \"suýt va chạm\" với kết quả né \"tránh được\" thì mức độ là \"không va chạm\".",
    "Suýt va chạm nhưng bên né ngã, trượt hoặc chạm thực thể khác thì ghi mức độ theo hậu quả nhìn thấy."
  ],
  "cells": [
    {
      "id": "parties",
      "label": "Các bên",
      "required": false,
      "from_entities": true,
      "auto_fill": "Các bên được tự điền từ cặp chủ thể và đối tượng của Nhóm C.",
      "options": []
    },
    {
      "id": "level",
      "label": "Mức độ",
      "required": true,
      "options": [
        {
          "id": "level.none",
          "label": "không va chạm"
        },
        {
          "id": "level.minor",
          "label": "va chạm nhẹ"
        },
        {
          "id": "level.moderate",
          "label": "va chạm vừa"
        },
        {
          "id": "level.severe",
          "label": "va chạm mạnh"
        },
        {
          "id": "level.unclear",
          "label": "không rõ"
        }
      ]
    },
    {
      "id": "sign",
      "label": "Dấu hiệu nhìn thấy",
      "required": true,
      "parent_cell": "level",
      "options": [
        {
          "id": "sign.none",
          "label": "không có",
          "parent": "level.none"
        },
        {
          "id": "sign.scrape_stationary",
          "label": "chạm quẹt, vẫn đứng yên",
          "parent": "level.minor"
        },
        {
          "id": "sign.scrape_continued",
          "label": "chạm quẹt, vẫn đi tiếp",
          "parent": "level.minor"
        },
        {
          "id": "sign.deflected",
          "label": "lệch hướng",
          "parent": "level.moderate"
        },
        {
          "id": "sign.sudden_stop",
          "label": "dừng đột ngột",
          "parent": "level.moderate"
        },
        {
          "id": "sign.vehicle_fell",
          "label": "xe ngã",
          "parent": "level.moderate"
        },
        {
          "id": "sign.person_fell",
          "label": "người ngã",
          "parent": "level.moderate"
        },
        {
          "id": "sign.overturned",
          "label": "bị lật",
          "parent": "level.severe"
        },
        {
          "id": "sign.thrown",
          "label": "bị văng",
          "parent": "level.severe"
        },
        {
          "id": "sign.visible_deformation",
          "label": "biến dạng rõ",
          "parent": "level.severe"
        },
        {
          "id": "sign.person_lying",
          "label": "người nằm trên đường",
          "parent": "level.severe"
        }
      ]
    }
  ]
}$cb$::jsonb, 'f9a8e8110429df94425526c2c2986c460b17a4c5d9efe69e5b7b55fce2c3d5fe', '2026-11-15'),
  ('O.v2', 'O', 2, $cb${
  "group": "O",
  "version": 2,
  "frozen_on": "2026-11-23",
  "source": "docs/guidelines/O-hau-qua.md",
  "question": "Hậu quả va chạm và mức độ hư hỏng quan sát được là gì?",
  "templates": [
    {
      "case": "Có va chạm",
      "text": "[Chủ thể] và [đối tượng] [1], [2]."
    },
    {
      "case": "Chỉ một bên (C là K18, không có đối tượng)",
      "text": "[Chủ thể]: [2]."
    },
    {
      "case": "Không va chạm",
      "text": "Không quan sát thấy va chạm hoặc hư hỏng phương tiện."
    }
  ],
  "constraints": [
    "Mức độ tự suy ra từ C và dấu hiệu, annotator không chọn.",
    "C suýt va chạm (hoặc C cũ không rõ loại sự kiện): mức độ là \"không va chạm\", không có dấu hiệu.",
    "C va chạm: chọn ít nhất một dấu hiệu thấy rõ; mức độ là mức cao nhất trong các dấu hiệu đã chọn.",
    "\"có chạm nhưng các bên vẫn giữ thăng bằng\" không đi cùng dấu hiệu nào khác."
  ],
  "cells": [
    {
      "id": "parties",
      "label": "Các bên",
      "required": false,
      "from_entities": true,
      "auto_fill": "Các bên được tự điền từ cặp chủ thể và đối tượng của Nhóm C.",
      "options": []
    },
    {
      "id": "level",
      "label": "Mức độ",
      "required": true,
      "read_only": true,
      "auto_fill": "Tự suy ra: C suýt va chạm (hoặc C cũ không rõ loại sự kiện) thì không va chạm; C va chạm thì mức cao nhất của các dấu hiệu đã chọn.",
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
        }
      ]
    },
    {
      "id": "signs",
      "label": "Dấu hiệu nhìn thấy rõ",
      "required": false,
      "multiple": true,
      "note": "Chỉ chọn dấu hiệu thấy rõ trong video; chọn mọi dấu hiệu thấy được, ở mọi mức.",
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
          "id": "sign.vehicle_thrown",
          "label": "xe bị hất khỏi quỹ đạo",
          "level": "level.severe"
        },
        {
          "id": "sign.major_deformation",
          "label": "biến dạng nghiêm trọng, cấu trúc xe bị phá vỡ rõ rệt",
          "level": "level.severe"
        }
      ]
    }
  ],
  "inferred_from": "C",
  "derivation": "Mức độ = mức cao nhất trong các dấu hiệu thấy rõ (GraDE: một dấu hiệu Major thấy rõ là đủ; SHRP 2: chấm mức theo tiêu chí rời rạc).",
  "references": [
    "Darji, M. & Gondaliya, N. (2026). GraDE: A Severity-Graded Dashcam Event Dataset with Per-Video Adaptive Segmentation. Journal of Trends in Computer Science and Smart Technology 8(4), 1018-1045. doi:10.36548/jtcsst.2026.4.006",
    "SHRP 2 Naturalistic Driving Study crash severity levels 1-4, as summarised in Li, Hao, Gibbons & Medina (2023), Understanding Crashes Involving Roadway Objects with SHRP 2 Naturalistic Driving Study Data, report 23-UR-124."
  ]
}$cb$::jsonb, '9d1e934c13b379631aed115e0b98b2ae780ea6a190e8ec5fefa646a9674b9e6f', '2026-11-23'),
  ('O.v3', 'O', 3, $cb${
  "group": "O",
  "version": 3,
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
      "required": false,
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
}$cb$::jsonb, '730c3acd2a9791cbb7fa337eabd20369899c31cc6590eb71a6d20e13a8483d52', '2026-11-30'),
  ('Prev.v1', 'Prev', 1, $cb${
  "group": "Prev",
  "version": 1,
  "frozen_on": "2026-11-15",
  "source": "docs/guidelines/Prev-phong-ngua.md",
  "question": "Lẽ ra người lái hoặc người liên quan nên làm gì để tránh va chạm này?",
  "templates": [
    {
      "case": "Một bên",
      "text": "[Bên] nên [2] (và [3])."
    },
    {
      "case": "Cả hai bên",
      "text": "[A] nên [2 của A] (và [3 của A]); [B] nên [2 của B] (và [3 của B])."
    },
    {
      "case": "C và Attr đều không rõ",
      "text": "Không thể xác định."
    }
  ],
  "cells": [
    {
      "id": "party",
      "label": "Bên",
      "required": true,
      "from_entities": true,
      "auto_fill": "Ô 1 được điền sẵn theo bên góp phần chính ở Nhóm Attr; annotator đổi được, ví dụ thêm bên còn lại khi bên đó cũng tránh được va chạm bằng một hành động rõ ràng.",
      "options": [
        {
          "id": "party.both",
          "label": "cả hai bên"
        },
        {
          "id": "party.unclear",
          "label": "không rõ"
        }
      ]
    },
    {
      "id": "main_action",
      "label": "Hành động chính",
      "required": true,
      "per_party": true,
      "options": [
        {
          "id": "main_action.slow_down",
          "label": "giảm tốc"
        },
        {
          "id": "main_action.keep_distance",
          "label": "giữ khoảng cách an toàn"
        },
        {
          "id": "main_action.observe_and_yield",
          "label": "quan sát và nhường đường"
        },
        {
          "id": "main_action.change_lane_safely",
          "label": "chỉ chuyển làn khi an toàn"
        },
        {
          "id": "main_action.stay_in_lane",
          "label": "đi đúng phần đường"
        },
        {
          "id": "main_action.steady_steering",
          "label": "giữ ổn định hướng lái"
        },
        {
          "id": "main_action.stop_and_look",
          "label": "dừng quan sát trước khi băng qua"
        },
        {
          "id": "main_action.signal",
          "label": "bật xi nhan xin đường"
        },
        {
          "id": "main_action.avoid_blind_spot",
          "label": "tránh điểm mù xe lớn"
        },
        {
          "id": "main_action.obey_signals",
          "label": "chấp hành đèn tín hiệu"
        },
        {
          "id": "main_action.check_vehicle",
          "label": "kiểm tra xe trước khi đi"
        },
        {
          "id": "main_action.wear_helmet",
          "label": "đội mũ bảo hiểm"
        },
        {
          "id": "main_action.other",
          "label": "khác",
          "free_text": true
        }
      ]
    },
    {
      "id": "extra_action",
      "label": "Hành động thêm",
      "required": false,
      "per_party": true,
      "must_differ_from": "main_action",
      "options": [
        {
          "id": "extra_action.slow_down",
          "label": "giảm tốc"
        },
        {
          "id": "extra_action.keep_distance",
          "label": "giữ khoảng cách an toàn"
        },
        {
          "id": "extra_action.observe_and_yield",
          "label": "quan sát và nhường đường"
        },
        {
          "id": "extra_action.change_lane_safely",
          "label": "chỉ chuyển làn khi an toàn"
        },
        {
          "id": "extra_action.stay_in_lane",
          "label": "đi đúng phần đường"
        },
        {
          "id": "extra_action.steady_steering",
          "label": "giữ ổn định hướng lái"
        },
        {
          "id": "extra_action.stop_and_look",
          "label": "dừng quan sát trước khi băng qua"
        },
        {
          "id": "extra_action.signal",
          "label": "bật xi nhan xin đường"
        },
        {
          "id": "extra_action.avoid_blind_spot",
          "label": "tránh điểm mù xe lớn"
        },
        {
          "id": "extra_action.obey_signals",
          "label": "chấp hành đèn tín hiệu"
        },
        {
          "id": "extra_action.check_vehicle",
          "label": "kiểm tra xe trước khi đi"
        },
        {
          "id": "extra_action.wear_helmet",
          "label": "đội mũ bảo hiểm"
        },
        {
          "id": "extra_action.other",
          "label": "khác",
          "free_text": true
        }
      ]
    }
  ],
  "prefill_from_c": [
    {
      "conflict_types": [
        "K01",
        "K02",
        "K03"
      ],
      "option": "main_action.keep_distance"
    },
    {
      "conflict_types": [
        "K04",
        "K05"
      ],
      "option": "main_action.change_lane_safely"
    },
    {
      "conflict_types": [
        "K06",
        "K10",
        "K11",
        "K12",
        "K13"
      ],
      "option": "main_action.observe_and_yield"
    },
    {
      "conflict_types": [
        "K07"
      ],
      "option": "main_action.observe_and_yield"
    },
    {
      "conflict_types": [
        "K08",
        "K09"
      ],
      "option": "main_action.stay_in_lane"
    },
    {
      "conflict_types": [
        "K14",
        "K15",
        "K16"
      ],
      "option": "main_action.stop_and_look"
    },
    {
      "conflict_types": [
        "K17"
      ],
      "option": "main_action.observe_and_yield"
    },
    {
      "conflict_types": [
        "K18"
      ],
      "option": "main_action.slow_down"
    }
  ],
  "prefill_note": "Bên không phải chủ thể không được điền sẵn."
}$cb$::jsonb, 'aed6d4c0e1bf0e5ec0f7fec44ee7088b5a31e88950a5ec4f5245afb6e84a09fd', '2026-11-15'),
  ('Prev.v2', 'Prev', 2, $cb${
  "group": "Prev",
  "version": 2,
  "frozen_on": "2026-11-21",
  "source": "docs/guidelines/Prev-phong-ngua.md",
  "question": "Lẽ ra người lái hoặc người liên quan nên làm gì để tránh va chạm này?",
  "templates": [
    {
      "case": "Một bên",
      "text": "[Bên] nên [2] (và [3])."
    },
    {
      "case": "Cả hai bên",
      "text": "[A] nên [2 của A] (và [3 của A]); [B] nên [2 của B] (và [3 của B])."
    },
    {
      "case": "C và Attr đều không rõ",
      "text": "Không thể xác định."
    }
  ],
  "cells": [
    {
      "id": "party",
      "label": "Bên",
      "required": true,
      "from_entities": true,
      "auto_fill": "Tự suy ra từ nhóm V; annotator không sửa.",
      "options": [
        {
          "id": "party.both",
          "label": "cả hai bên"
        },
        {
          "id": "party.unclear",
          "label": "không rõ"
        }
      ],
      "read_only": true
    },
    {
      "id": "main_action",
      "label": "Hành động chính",
      "required": true,
      "per_party": true,
      "options": [
        {
          "id": "main_action.slow_down",
          "label": "giảm tốc"
        },
        {
          "id": "main_action.keep_distance",
          "label": "giữ khoảng cách an toàn"
        },
        {
          "id": "main_action.observe_and_yield",
          "label": "quan sát và nhường đường"
        },
        {
          "id": "main_action.change_lane_safely",
          "label": "chỉ chuyển làn khi an toàn"
        },
        {
          "id": "main_action.stay_in_lane",
          "label": "đi đúng phần đường"
        },
        {
          "id": "main_action.steady_steering",
          "label": "giữ ổn định hướng lái"
        },
        {
          "id": "main_action.stop_and_look",
          "label": "dừng quan sát trước khi băng qua"
        },
        {
          "id": "main_action.signal",
          "label": "bật xi nhan xin đường"
        },
        {
          "id": "main_action.avoid_blind_spot",
          "label": "tránh điểm mù xe lớn"
        },
        {
          "id": "main_action.obey_signals",
          "label": "chấp hành đèn tín hiệu"
        },
        {
          "id": "main_action.check_vehicle",
          "label": "kiểm tra xe trước khi đi"
        },
        {
          "id": "main_action.wear_helmet",
          "label": "đội mũ bảo hiểm"
        },
        {
          "id": "main_action.other",
          "label": "khác",
          "free_text": true
        }
      ],
      "read_only": true,
      "auto_fill": "Tự suy ra từ nhóm V; annotator không sửa."
    }
  ],
  "inferred_from": "V",
  "read_only": true,
  "derivation": "Tự sinh từ V; một hành vi chỉ ánh xạ khi quy tắc ánh xạ cho một hành động duy nhất, nếu không thì không thể xác định."
}$cb$::jsonb, 'dc777e56e8e3cb144ffbbdf40d793ca0ce7680575486a891be52d3a5c0734ec4', '2026-11-21'),
  ('Prev.v3', 'Prev', 3, $cb${
  "group": "Prev",
  "version": 3,
  "frozen_on": "2026-11-22",
  "source": "docs/guidelines/Prev-phong-ngua.md",
  "question": "Từ tình huống và hành động đã ghi ở nhóm C, bên nào nên làm gì để phòng tránh xung đột?",
  "templates": [
    {
      "case": "Một bên",
      "text": "[Bên] nên [2]."
    },
    {
      "case": "Cả hai bên",
      "text": "[A] nên [2 của A]; [B] nên [2 của B]."
    },
    {
      "case": "C không đủ căn cứ",
      "text": "Không thể xác định từ tình huống C."
    }
  ],
  "cells": [
    {
      "id": "party",
      "label": "Bên",
      "required": true,
      "from_entities": true,
      "auto_fill": "Tự suy ra từ nhóm C; annotator không sửa.",
      "options": [
        {
          "id": "party.both",
          "label": "cả hai bên"
        },
        {
          "id": "party.unclear",
          "label": "không rõ"
        }
      ],
      "read_only": true
    },
    {
      "id": "main_action",
      "label": "Hành động chính",
      "required": true,
      "per_party": true,
      "options": [
        {
          "id": "main_action.slow_down",
          "label": "giảm tốc"
        },
        {
          "id": "main_action.keep_distance",
          "label": "giữ khoảng cách an toàn"
        },
        {
          "id": "main_action.observe_and_yield",
          "label": "quan sát và nhường đường"
        },
        {
          "id": "main_action.change_lane_safely",
          "label": "chỉ chuyển làn khi an toàn"
        },
        {
          "id": "main_action.stay_in_lane",
          "label": "đi đúng phần đường"
        },
        {
          "id": "main_action.steady_steering",
          "label": "giữ ổn định hướng lái"
        },
        {
          "id": "main_action.stop_and_look",
          "label": "dừng quan sát trước khi băng qua"
        },
        {
          "id": "main_action.signal",
          "label": "bật xi nhan xin đường"
        },
        {
          "id": "main_action.avoid_blind_spot",
          "label": "tránh điểm mù xe lớn"
        },
        {
          "id": "main_action.obey_signals",
          "label": "chấp hành đèn tín hiệu"
        },
        {
          "id": "main_action.check_vehicle",
          "label": "kiểm tra xe trước khi đi"
        },
        {
          "id": "main_action.overtake_safely",
          "label": "chỉ vượt khi đủ điều kiện an toàn"
        },
        {
          "id": "main_action.check_surroundings",
          "label": "quan sát xung quanh trước khi thao tác"
        },
        {
          "id": "main_action.use_pedestrian_path",
          "label": "đi trên lề hoặc vỉa hè nếu có"
        },
        {
          "id": "main_action.other",
          "label": "khác",
          "free_text": true
        }
      ],
      "read_only": true,
      "auto_fill": "Tự suy ra từ nhóm C; annotator không sửa."
    }
  ],
  "inferred_from": "C",
  "read_only": true,
  "derivation": "Tự sinh trực tiếp từ C theo quy tắc có điều kiện; nếu thiếu căn cứ để xác định bên hoặc hành động chính thì ghi không thể xác định."
}$cb$::jsonb, '337a87acaaa4132e36630926afeb51f6bae907f1d314213a3f526a391390abf5', '2026-11-22'),
  ('R.v1', 'R', 1, $cb${
  "group": "R",
  "version": 1,
  "frozen_on": "2026-11-15",
  "source": "docs/guidelines/R-ung-xu.md",
  "question": "Hành vi của các bên sau tai nạn là gì?",
  "templates": [
    {
      "case": "Có đoạn sau",
      "text": "[Chủ thể] [1], [đối tượng] [2], người và xe xung quanh [3]."
    },
    {
      "case": "Hai bên cùng hành vi",
      "text": "Các bên [1]."
    },
    {
      "case": "Chỉ một bên",
      "text": "[Chủ thể] [1], người và xe xung quanh [3]."
    },
    {
      "case": "Không có đoạn sau",
      "text": "Không thể xác định."
    }
  ],
  "cells": [
    {
      "id": "has_aftermath",
      "label": "Clip có đoạn sau sự kiện",
      "required": true,
      "options": [
        {
          "id": "has_aftermath.yes",
          "label": "có"
        },
        {
          "id": "has_aftermath.no",
          "label": "không"
        }
      ]
    },
    {
      "id": "subject",
      "label": "Chủ thể",
      "required": true,
      "auto_fill": "Chủ thể và đối tượng được tự điền từ Nhóm C.",
      "options": [
        {
          "id": "subject.stopped",
          "label": "dừng lại"
        },
        {
          "id": "subject.left",
          "label": "tiếp tục di chuyển, rời đi"
        },
        {
          "id": "subject.got_up",
          "label": "tự đứng dậy, dựng xe"
        },
        {
          "id": "subject.scuffle",
          "label": "giằng co"
        },
        {
          "id": "subject.unclear",
          "label": "không rõ"
        }
      ]
    },
    {
      "id": "object",
      "label": "Đối tượng",
      "required": false,
      "auto_fill": "Chủ thể và đối tượng được tự điền từ Nhóm C.",
      "when": "bỏ khi C không có đối tượng, ví dụ K18",
      "options": [
        {
          "id": "object.stopped",
          "label": "dừng lại"
        },
        {
          "id": "object.left",
          "label": "tiếp tục di chuyển, rời đi"
        },
        {
          "id": "object.got_up",
          "label": "tự đứng dậy, dựng xe"
        },
        {
          "id": "object.scuffle",
          "label": "giằng co"
        },
        {
          "id": "object.unclear",
          "label": "không rõ"
        }
      ]
    },
    {
      "id": "bystanders",
      "label": "Người, xe xung quanh",
      "required": true,
      "options": [
        {
          "id": "bystanders.helped",
          "label": "dừng lại hoặc đến hỗ trợ"
        },
        {
          "id": "bystanders.nobody_stopped",
          "label": "không thấy ai dừng lại"
        },
        {
          "id": "bystanders.unclear",
          "label": "không rõ"
        }
      ]
    }
  ]
}$cb$::jsonb, '2c077b63d596d4af91a6ea116035ca45db16406699397f509ec59037c8ca726d', '2026-11-15'),
  ('R.v2', 'R', 2, $cb${
  "group": "R",
  "version": 2,
  "frozen_on": "2026-11-20",
  "source": "docs/guidelines/R-ung-xu.md",
  "question": "Hành vi của các bên sau tai nạn là gì?",
  "templates": [
    {
      "case": "Có đoạn sau",
      "text": "[Chủ thể] [1], [đối tượng] [2], người và xe xung quanh [3]."
    },
    {
      "case": "Hai bên cùng hành vi",
      "text": "Các bên [1]."
    },
    {
      "case": "Chỉ một bên",
      "text": "[Chủ thể] [1], người và xe xung quanh [3]."
    },
    {
      "case": "Không có đoạn sau",
      "text": "Không thể xác định."
    }
  ],
  "cells": [
    {
      "id": "has_aftermath",
      "label": "Clip có đoạn sau sự kiện",
      "required": true,
      "options": [
        {
          "id": "has_aftermath.yes",
          "label": "có"
        },
        {
          "id": "has_aftermath.no",
          "label": "không"
        }
      ]
    },
    {
      "id": "subject",
      "label": "Chủ thể",
      "required": true,
      "auto_fill": "Chủ thể và đối tượng được tự điền từ Nhóm C.",
      "options": [
        {
          "id": "subject.stopped",
          "label": "dừng lại"
        },
        {
          "id": "subject.left",
          "label": "tiếp tục di chuyển, rời đi"
        },
        {
          "id": "subject.got_up",
          "label": "tự đứng dậy, dựng xe"
        },
        {
          "id": "subject.scuffle",
          "label": "giằng co"
        },
        {
          "id": "subject.unclear",
          "label": "không rõ"
        }
      ]
    },
    {
      "id": "object",
      "label": "Đối tượng",
      "required": false,
      "auto_fill": "Chủ thể và đối tượng được tự điền từ Nhóm C.",
      "when": "bỏ khi C không có đối tượng, ví dụ K18",
      "options": [
        {
          "id": "object.stopped",
          "label": "dừng lại"
        },
        {
          "id": "object.left",
          "label": "tiếp tục di chuyển, rời đi"
        },
        {
          "id": "object.got_up",
          "label": "tự đứng dậy, dựng xe"
        },
        {
          "id": "object.scuffle",
          "label": "giằng co"
        },
        {
          "id": "object.unclear",
          "label": "không rõ"
        }
      ]
    },
    {
      "id": "bystanders",
      "label": "Người, xe xung quanh",
      "required": true,
      "options": [
        {
          "id": "bystanders.helped",
          "label": "dừng lại hoặc đến hỗ trợ"
        },
        {
          "id": "bystanders.unclear",
          "label": "không rõ"
        }
      ]
    }
  ]
}$cb$::jsonb, '9c9b3633621d98dbe0d6ee31159f3679aa9214bf818bcb59ffc6ae553f9de243', '2026-11-20'),
  ('S.v1', 'S', 1, $cb${
  "group": "S",
  "version": 1,
  "frozen_on": "2026-11-16",
  "source": "docs/guidelines/S-boi-canh.md",
  "question": "Thời tiết, ánh sáng, loại đường, chất liệu và tình trạng mặt đường ra sao?",
  "cells": [
    {
      "id": "weather",
      "label": "Thời tiết",
      "required": true,
      "options": [
        {
          "id": "weather.sunny",
          "label": "nắng"
        },
        {
          "id": "weather.no_rain",
          "label": "tạnh ráo"
        },
        {
          "id": "weather.rain",
          "label": "mưa"
        },
        {
          "id": "weather.fog",
          "label": "sương mù"
        },
        {
          "id": "weather.unclear",
          "label": "không rõ"
        }
      ]
    },
    {
      "id": "light",
      "label": "Ánh sáng",
      "required": true,
      "options": [
        {
          "id": "light.day",
          "label": "ban ngày"
        },
        {
          "id": "light.night",
          "label": "ban đêm"
        },
        {
          "id": "light.unclear",
          "label": "không rõ"
        }
      ]
    },
    {
      "id": "road_type",
      "label": "Loại đường",
      "required": true,
      "options": [
        {
          "id": "road_type.two_way_divided",
          "label": "hai chiều có dải phân cách"
        },
        {
          "id": "road_type.two_way_undivided",
          "label": "hai chiều không có dải phân cách"
        },
        {
          "id": "road_type.one_way",
          "label": "một chiều"
        },
        {
          "id": "road_type.unclear",
          "label": "không rõ"
        }
      ]
    },
    {
      "id": "surface",
      "label": "Mặt đường",
      "required": true,
      "options": [
        {
          "id": "surface.dry",
          "label": "khô"
        },
        {
          "id": "surface.wet",
          "label": "ướt"
        },
        {
          "id": "surface.unclear",
          "label": "không rõ"
        }
      ]
    },
    {
      "id": "density",
      "label": "Mật độ xe",
      "required": true,
      "options": [
        {
          "id": "density.sparse",
          "label": "thưa"
        },
        {
          "id": "density.dense",
          "label": "đông"
        },
        {
          "id": "density.jam",
          "label": "ùn tắc"
        },
        {
          "id": "density.unclear",
          "label": "không rõ"
        }
      ]
    },
    {
      "id": "segment",
      "label": "Đoạn đường",
      "required": true,
      "options": [
        {
          "id": "segment.straight",
          "label": "thẳng",
          "phrase": "đoạn đường thẳng"
        },
        {
          "id": "segment.curve",
          "label": "khúc cua"
        },
        {
          "id": "segment.intersection",
          "label": "giao lộ"
        },
        {
          "id": "segment.unclear",
          "label": "không rõ"
        }
      ]
    },
    {
      "id": "surface_material",
      "label": "Chất liệu mặt đường",
      "required": true,
      "options": [
        {
          "id": "surface_material.asphalt",
          "label": "nhựa"
        },
        {
          "id": "surface_material.dirt",
          "label": "đất cát"
        },
        {
          "id": "surface_material.unclear",
          "label": "không rõ"
        }
      ]
    }
  ],
  "templates": [
    {
      "case": "Mặc định",
      "text": "Trời {weather}, {light}, đường {road_type}( tại {segment}), mặt đường {surface_material} {surface}, mật độ xe {density}."
    }
  ]
}$cb$::jsonb, 'c51805e1bd46bdcd4da0b0d04d4674ade232409affdb42b647a7a33ab502dc82', '2026-11-16'),
  ('S.v2', 'S', 2, $cb${
  "group": "S",
  "version": 2,
  "frozen_on": "2026-11-21",
  "source": "docs/guidelines/S-boi-canh.md",
  "question": "Thời tiết, ánh sáng, loại đường, chất liệu và tình trạng mặt đường ra sao?",
  "cells": [
    {
      "id": "weather",
      "label": "Thời tiết",
      "required": true,
      "options": [
        {
          "id": "weather.sunny",
          "label": "nắng"
        },
        {
          "id": "weather.no_rain",
          "label": "tạnh ráo"
        },
        {
          "id": "weather.rain",
          "label": "mưa"
        },
        {
          "id": "weather.fog",
          "label": "sương mù"
        },
        {
          "id": "weather.unclear",
          "label": "không rõ"
        }
      ]
    },
    {
      "id": "light",
      "label": "Ánh sáng",
      "required": true,
      "options": [
        {
          "id": "light.day",
          "label": "ban ngày"
        },
        {
          "id": "light.night",
          "label": "ban đêm"
        },
        {
          "id": "light.unclear",
          "label": "không rõ"
        }
      ]
    },
    {
      "id": "road_type",
      "label": "Loại đường",
      "required": true,
      "options": [
        {
          "id": "road_type.two_way_divided",
          "label": "hai chiều có dải phân cách"
        },
        {
          "id": "road_type.two_way_undivided",
          "label": "hai chiều không có dải phân cách"
        },
        {
          "id": "road_type.one_way",
          "label": "một chiều"
        },
        {
          "id": "road_type.unclear",
          "label": "không rõ"
        }
      ]
    },
    {
      "id": "surface",
      "label": "Mặt đường",
      "required": true,
      "options": [
        {
          "id": "surface.dry",
          "label": "khô"
        },
        {
          "id": "surface.wet",
          "label": "ướt"
        },
        {
          "id": "surface.unclear",
          "label": "không rõ"
        }
      ]
    },
    {
      "id": "density",
      "label": "Mật độ xe",
      "required": true,
      "options": [
        {
          "id": "density.sparse",
          "label": "thưa"
        },
        {
          "id": "density.dense",
          "label": "đông"
        },
        {
          "id": "density.jam",
          "label": "ùn tắc"
        },
        {
          "id": "density.unclear",
          "label": "không rõ"
        }
      ]
    },
    {
      "id": "segment",
      "label": "Đoạn đường",
      "required": true,
      "options": [
        {
          "id": "segment.straight",
          "label": "thẳng",
          "phrase": "đoạn đường thẳng"
        },
        {
          "id": "segment.curve",
          "label": "khúc cua"
        },
        {
          "id": "segment.intersection",
          "label": "giao lộ"
        },
        {
          "id": "segment.unclear",
          "label": "không rõ"
        }
      ]
    },
    {
      "id": "surface_material",
      "label": "Chất liệu mặt đường",
      "required": true,
      "options": [
        {
          "id": "surface_material.asphalt",
          "label": "nhựa"
        },
        {
          "id": "surface_material.concrete",
          "label": "bê tông"
        },
        {
          "id": "surface_material.dirt",
          "label": "đất cát"
        },
        {
          "id": "surface_material.unclear",
          "label": "không rõ"
        }
      ]
    }
  ],
  "templates": [
    {
      "case": "Mặc định",
      "text": "Trời {weather}, {light}, đường {road_type}( tại {segment}), mặt đường {surface_material} {surface}, mật độ xe {density}."
    }
  ]
}$cb$::jsonb, 'ba91a2375fce88ec9de0d8b4a101d5c627b3615885898d56f72de9e8ccea1e5d', '2026-11-21'),
  ('S.v3', 'S', 3, $cb${
  "group": "S",
  "version": 3,
  "frozen_on": "2026-11-28",
  "source": "docs/guidelines/S-boi-canh.md",
  "question": "Thời tiết, ánh sáng, loại đường và tình trạng mặt đường ra sao?",
  "cells": [
    {
      "id": "weather",
      "label": "Thời tiết",
      "required": true,
      "options": [
        {
          "id": "weather.sunny",
          "label": "nắng"
        },
        {
          "id": "weather.no_rain",
          "label": "tạnh ráo"
        },
        {
          "id": "weather.rain",
          "label": "mưa"
        },
        {
          "id": "weather.fog",
          "label": "sương mù"
        },
        {
          "id": "weather.unclear",
          "label": "không rõ"
        }
      ]
    },
    {
      "id": "light",
      "label": "Ánh sáng",
      "required": true,
      "options": [
        {
          "id": "light.day",
          "label": "ban ngày"
        },
        {
          "id": "light.night",
          "label": "ban đêm"
        },
        {
          "id": "light.unclear",
          "label": "không rõ"
        }
      ]
    },
    {
      "id": "road_type",
      "label": "Loại đường",
      "required": true,
      "options": [
        {
          "id": "road_type.two_way_divided",
          "label": "hai chiều có dải phân cách"
        },
        {
          "id": "road_type.two_way_undivided",
          "label": "hai chiều không có dải phân cách"
        },
        {
          "id": "road_type.one_way",
          "label": "một chiều"
        },
        {
          "id": "road_type.unclear",
          "label": "không rõ"
        }
      ]
    },
    {
      "id": "surface",
      "label": "Mặt đường",
      "required": true,
      "options": [
        {
          "id": "surface.dry",
          "label": "khô"
        },
        {
          "id": "surface.wet",
          "label": "ướt"
        },
        {
          "id": "surface.unclear",
          "label": "không rõ"
        }
      ]
    },
    {
      "id": "segment",
      "label": "Đoạn đường",
      "required": true,
      "options": [
        {
          "id": "segment.straight",
          "label": "thẳng",
          "phrase": "đoạn đường thẳng"
        },
        {
          "id": "segment.curve",
          "label": "khúc cua"
        },
        {
          "id": "segment.intersection",
          "label": "giao lộ"
        },
        {
          "id": "segment.unclear",
          "label": "không rõ"
        }
      ]
    }
  ],
  "templates": [
    {
      "case": "Mặc định",
      "text": "Trời {weather}, {light}, đường {road_type}( tại {segment}), mặt đường {surface}."
    }
  ]
}$cb$::jsonb, 'e011c9677e48d6e7b661a1b64b78cfb10ad1d401b8a3277bd34f07553ce71e40', '2026-11-28')
on conflict (id) do update set
  qgroup = excluded.qgroup,
  version = excluded.version,
  content = excluded.content,
  sha256 = excluded.sha256,
  frozen_on = excluded.frozen_on;

-- 3b. Update validate_video_entity() for shrunk E versions (E.v2 = old E.v4, E.v3 = old E.v6).
create or replace function public.validate_video_entity()
returns trigger language plpgsql security definer set search_path = '' as $$
declare entity_type text;
declare dashcam_choice text;
begin
  if tg_op = 'UPDATE' and (new.video_id, new.annotator_id, new.entity_key)
                          is distinct from (old.video_id, old.annotator_id, old.entity_key) then
    raise exception 'Entity ownership cannot be changed';
  end if;
  if not exists (select 1 from public.codebook_versions c where c.id = new.codebook_version and c.qgroup = 'E') then
    raise exception using message = format('Slot answer: %s is not an E codebook', new.codebook_version),
      hint = 'codebook_version';
  end if;
  perform public.validate_slots(new.codebook_version, new.cells, new.video_id, new.annotator_id);
  entity_type := new.cells #>> '{type,option}';
  dashcam_choice := new.cells #>> '{dashcam,option}';
  if new.codebook_version in ('E.v2', 'E.v3') then
    if entity_type = 'type.car' then
      if dashcam_choice is null then
        raise exception using message = 'Slot answer: car entities require dashcam', hint = 'missing_cell';
      elsif dashcam_choice = 'dashcam.yes' and new.cells ? 'vehicle_color' then
        raise exception using message = 'Slot answer: cars with dashcam cannot have a vehicle color', hint = 'unexpected_cell';
      elsif dashcam_choice = 'dashcam.no' and not new.cells ? 'vehicle_color' then
        raise exception using message = 'Slot answer: cars without dashcam require a vehicle color', hint = 'missing_cell';
      end if;
    elsif entity_type in ('type.bicycle', 'type.pedestrian', 'type.animal') then
      if new.cells ? 'vehicle_color' then
        raise exception using message = 'Slot answer: this entity type does not take a vehicle color', hint = 'unexpected_cell';
      end if;
      if new.cells ? 'dashcam' then
        raise exception using message = 'Slot answer: only cars take a dashcam value', hint = 'unexpected_cell';
      end if;
    else
      if not new.cells ? 'vehicle_color' then
        raise exception using message = 'Slot answer: this vehicle requires a vehicle color', hint = 'missing_cell';
      end if;
      if new.cells ? 'dashcam' then
        raise exception using message = 'Slot answer: only cars take a dashcam value', hint = 'unexpected_cell';
      end if;
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

-- Helper expression for normalizing one E entity cells object to E.v1 / E.v2 / E.v3.
-- 4. Normalize and shrink video_entities (group E).
with target_e as (
  select
    ve.video_id,
    ve.annotator_id,
    ve.entity_key,
    case
      when v.seq <= 20 then 'E.v1'
      when v.seq <= 40 then 'E.v2'
      else 'E.v3'
    end as target_version
  from public.video_entities ve
  join public.videos v on v.id = ve.video_id
)
update public.video_entities ve
set
  cells = 
      case
        when te.target_version = 'E.v1' then (
          ve.cells
          || case
               when ve.cells->'type'->>'option' = 'type.bicycle'
                 then jsonb_build_object('type', jsonb_build_object('option', 'type.electric_two_wheeler'))
               else '{}'::jsonb
             end
          || case
               when ve.cells->'vehicle_color'->>'option' = 'vehicle_color.white_gray_silver'
                 then jsonb_build_object('vehicle_color', jsonb_build_object('option', 'vehicle_color.white'))
               else '{}'::jsonb
             end
          || case
               when ve.cells->'clothing_color'->>'option' = 'clothing_color.white_gray_silver'
                 then jsonb_build_object('clothing_color', jsonb_build_object('option', 'clothing_color.white'))
               else '{}'::jsonb
             end
          || case
               when ve.cells->'type'->>'option' = 'type.car' then
                 (case when not (ve.cells ? 'dashcam') then jsonb_build_object('dashcam', jsonb_build_object('option', 'dashcam.no')) else '{}'::jsonb end)
                 || (case when not (ve.cells ? 'vehicle_color') then jsonb_build_object('vehicle_color', jsonb_build_object('option', 'vehicle_color.unclear')) else '{}'::jsonb end)
               else '{}'::jsonb
             end
        )
        when te.target_version = 'E.v2' then (
          (
            (ve.cells - 'size' - 'riders')
            || case
                 when ve.cells->'type'->>'option' = 'type.electric_two_wheeler'
                   then jsonb_build_object('type', jsonb_build_object('option', 'type.bicycle'))
                 else '{}'::jsonb
               end
            || case
                 when ve.cells->'vehicle_color'->>'option' in (
                   'vehicle_color.white', 'vehicle_color.gray_silver', 'vehicle_color.brown',
                   'vehicle_color.other', 'vehicle_color.light', 'vehicle_color.dark', 'vehicle_color.unclear'
                 )
                   then jsonb_build_object('vehicle_color', jsonb_build_object('option', 'vehicle_color.white_gray_silver'))
                 else '{}'::jsonb
               end
          )
          - case
              when (ve.cells->'type'->>'option' = 'type.car' and ve.cells->'dashcam'->>'option' = 'dashcam.yes')
                   or (ve.cells->'type'->>'option' in ('type.bicycle', 'type.electric_two_wheeler', 'type.pedestrian', 'type.animal'))
                then 'vehicle_color'
              else '__keep__'
            end
          - case
              when ve.cells->'type'->>'option' <> 'type.car'
                then 'dashcam'
              else '__keep__'
            end
        )
        else (
          (
            (ve.cells - 'size' - 'riders' - 'clothing_color')
            || case
                 when ve.cells->'type'->>'option' in ('type.electric_two_wheeler', 'type.other')
                   then jsonb_build_object('type', jsonb_build_object('option', 'type.bicycle'))
                 else '{}'::jsonb
               end
            || case
                 when ve.cells->'vehicle_color'->>'option' in (
                   'vehicle_color.white', 'vehicle_color.gray_silver', 'vehicle_color.brown',
                   'vehicle_color.other', 'vehicle_color.light', 'vehicle_color.dark', 'vehicle_color.unclear'
                 )
                   then jsonb_build_object('vehicle_color', jsonb_build_object('option', 'vehicle_color.white_gray_silver'))
                 else '{}'::jsonb
               end
          )
          - case
              when (ve.cells->'type'->>'option' = 'type.car' and ve.cells->'dashcam'->>'option' = 'dashcam.yes')
                   or (ve.cells->'type'->>'option' in ('type.bicycle', 'type.electric_two_wheeler', 'type.other', 'type.pedestrian', 'type.animal'))
                then 'vehicle_color'
              else '__keep__'
            end
          - case
              when ve.cells->'type'->>'option' <> 'type.car'
                then 'dashcam'
              else '__keep__'
            end
        )
      end
,
  codebook_version = te.target_version
from target_e te
where ve.video_id = te.video_id
  and ve.annotator_id = te.annotator_id
  and ve.entity_key = te.entity_key
  and ve.codebook_version is distinct from te.target_version;

-- 5. Normalize and shrink qa_annotations (SLOTS rows) by round (seq >= 161 -> Round 4).
with target_q as (
  select
    q.draft_id,
    q.annotator_id,
    d.qgroup,
    d.video_id,
    v.seq,
    case d.qgroup
      when 'Attr' then 'Attr.v1'
      when 'R' then case when v.seq <= 20 then 'R.v1' else 'R.v2' end
      when 'S' then case when v.seq <= 20 then 'S.v1' when v.seq <= 60 then 'S.v2' else 'S.v3' end
      when 'E' then case when v.seq <= 20 then 'E.v1' when v.seq <= 40 then 'E.v2' else 'E.v3' end
      when 'C' then case when v.seq <= 20 then 'C.v1' else 'C.v2' end
      when 'O' then case when v.seq <= 40 then 'O.v1' when v.seq <= 60 then 'O.v2' else 'O.v3' end
      when 'Prev' then case when v.seq <= 20 then 'Prev.v1' when v.seq <= 40 then 'Prev.v2' else 'Prev.v3' end
      else null
    end as target_version
  from public.qa_annotations q
  join public.video_drafts d on d.id = q.draft_id
  join public.videos v on v.id = d.video_id
  where q.slots is not null
)
update public.qa_annotations q
set
  slots = case
    when tq.qgroup = 'S' and tq.target_version in ('S.v1', 'S.v2') then
      (
        jsonb_build_object(
          'density', coalesce(q.slots->'density', jsonb_build_object('option', 'density.unclear')),
          'surface_material', coalesce(q.slots->'surface_material', jsonb_build_object('option', 'surface_material.unclear'))
        ) || q.slots
      )
      || case when q.slots->'weather'->>'option' = 'weather.overcast'
              then jsonb_build_object('weather', jsonb_build_object('option', 'weather.no_rain'))
              else '{}'::jsonb end
    when tq.qgroup = 'S' and tq.target_version = 'S.v3' then
      (q.slots - 'density' - 'surface_material')
      || case when q.slots->'weather'->>'option' = 'weather.overcast'
              then jsonb_build_object('weather', jsonb_build_object('option', 'weather.no_rain'))
              else '{}'::jsonb end
    when tq.qgroup = 'E' and (q.slots ? 'entities') then
      jsonb_set(
        q.slots,
        '{entities}',
        coalesce((
          select jsonb_agg(
            jsonb_set(
              ent,
              '{cells}',
              
      case
        when tq.target_version = 'E.v1' then (
          (ent->'cells')
          || case
               when (ent->'cells')->'type'->>'option' = 'type.bicycle'
                 then jsonb_build_object('type', jsonb_build_object('option', 'type.electric_two_wheeler'))
               else '{}'::jsonb
             end
          || case
               when (ent->'cells')->'vehicle_color'->>'option' = 'vehicle_color.white_gray_silver'
                 then jsonb_build_object('vehicle_color', jsonb_build_object('option', 'vehicle_color.white'))
               else '{}'::jsonb
             end
          || case
               when (ent->'cells')->'clothing_color'->>'option' = 'clothing_color.white_gray_silver'
                 then jsonb_build_object('clothing_color', jsonb_build_object('option', 'clothing_color.white'))
               else '{}'::jsonb
             end
          || case
               when (ent->'cells')->'type'->>'option' = 'type.car' then
                 (case when not ((ent->'cells') ? 'dashcam') then jsonb_build_object('dashcam', jsonb_build_object('option', 'dashcam.no')) else '{}'::jsonb end)
                 || (case when not ((ent->'cells') ? 'vehicle_color') then jsonb_build_object('vehicle_color', jsonb_build_object('option', 'vehicle_color.unclear')) else '{}'::jsonb end)
               else '{}'::jsonb
             end
        )
        when tq.target_version = 'E.v2' then (
          (
            ((ent->'cells') - 'size' - 'riders')
            || case
                 when (ent->'cells')->'type'->>'option' = 'type.electric_two_wheeler'
                   then jsonb_build_object('type', jsonb_build_object('option', 'type.bicycle'))
                 else '{}'::jsonb
               end
            || case
                 when (ent->'cells')->'vehicle_color'->>'option' in (
                   'vehicle_color.white', 'vehicle_color.gray_silver', 'vehicle_color.brown',
                   'vehicle_color.other', 'vehicle_color.light', 'vehicle_color.dark', 'vehicle_color.unclear'
                 )
                   then jsonb_build_object('vehicle_color', jsonb_build_object('option', 'vehicle_color.white_gray_silver'))
                 else '{}'::jsonb
               end
          )
          - case
              when ((ent->'cells')->'type'->>'option' = 'type.car' and (ent->'cells')->'dashcam'->>'option' = 'dashcam.yes')
                   or ((ent->'cells')->'type'->>'option' in ('type.bicycle', 'type.electric_two_wheeler', 'type.pedestrian', 'type.animal'))
                then 'vehicle_color'
              else '__keep__'
            end
          - case
              when (ent->'cells')->'type'->>'option' <> 'type.car'
                then 'dashcam'
              else '__keep__'
            end
        )
        else (
          (
            ((ent->'cells') - 'size' - 'riders' - 'clothing_color')
            || case
                 when (ent->'cells')->'type'->>'option' in ('type.electric_two_wheeler', 'type.other')
                   then jsonb_build_object('type', jsonb_build_object('option', 'type.bicycle'))
                 else '{}'::jsonb
               end
            || case
                 when (ent->'cells')->'vehicle_color'->>'option' in (
                   'vehicle_color.white', 'vehicle_color.gray_silver', 'vehicle_color.brown',
                   'vehicle_color.other', 'vehicle_color.light', 'vehicle_color.dark', 'vehicle_color.unclear'
                 )
                   then jsonb_build_object('vehicle_color', jsonb_build_object('option', 'vehicle_color.white_gray_silver'))
                 else '{}'::jsonb
               end
          )
          - case
              when ((ent->'cells')->'type'->>'option' = 'type.car' and (ent->'cells')->'dashcam'->>'option' = 'dashcam.yes')
                   or ((ent->'cells')->'type'->>'option' in ('type.bicycle', 'type.electric_two_wheeler', 'type.other', 'type.pedestrian', 'type.animal'))
                then 'vehicle_color'
              else '__keep__'
            end
          - case
              when (ent->'cells')->'type'->>'option' <> 'type.car'
                then 'dashcam'
              else '__keep__'
            end
        )
      end

            )
          )
          from jsonb_array_elements(q.slots->'entities') as ent
        ), '[]'::jsonb)
      )
    when tq.qgroup = 'C' and tq.target_version = 'C.v1' then
      (case when q.slots->'subject'->>'option' = 'subject.both' then q.slots else q.slots - 'parties' end)
      - 'evader' - 'evasion' - 'evasion_result'
      || case when q.slots->'event_type'->>'option' = 'event_type.unclear'
              then jsonb_build_object('event_type', jsonb_build_object('option', 'event_type.near_miss'))
              else '{}'::jsonb end
    when tq.qgroup = 'C' and tq.target_version = 'C.v2' then
      (case when q.slots->'subject'->>'option' = 'subject.both' then q.slots else q.slots - 'parties' end)
      - 'speed' - 'evader' - 'evasion' - 'evasion_result'
      || case when q.slots->'event_type'->>'option' = 'event_type.unclear'
              then jsonb_build_object('event_type', jsonb_build_object('option', 'event_type.near_miss'))
              else '{}'::jsonb end
    when tq.qgroup = 'O' and tq.target_version = 'O.v1' then
      (q.slots - 'signs' - 'parties')
      || case
           when (q.slots ? 'sign') and (q.slots->'sign'->>'option' in (
             'sign.none', 'sign.scrape_stationary', 'sign.scrape_continued', 'sign.deflected',
             'sign.sudden_stop', 'sign.vehicle_fell', 'sign.person_fell', 'sign.overturned',
             'sign.thrown', 'sign.visible_deformation', 'sign.person_lying'
           )) then '{}'::jsonb
           else (
             with mapped as (
               select case coalesce(q.slots->'sign'->>'option', q.slots->'signs'->'options'->>0, 'sign.none')
                 when 'sign.scrape_stationary' then 'sign.scrape_stationary'
                 when 'sign.scrape_continued' then 'sign.scrape_continued'
                 when 'sign.deflected' then 'sign.deflected'
                 when 'sign.sudden_stop' then 'sign.sudden_stop'
                 when 'sign.vehicle_fell' then 'sign.vehicle_fell'
                 when 'sign.person_fell' then 'sign.person_fell'
                 when 'sign.overturned' then 'sign.overturned'
                 when 'sign.thrown' then 'sign.thrown'
                 when 'sign.visible_deformation' then 'sign.visible_deformation'
                 when 'sign.person_lying' then 'sign.person_lying'
                 when 'sign.contact_balanced' then 'sign.scrape_continued'
                 when 'sign.spun_or_lost_control' then 'sign.deflected'
                 when 'sign.vehicle_shifted_slightly' then 'sign.deflected'
                 when 'sign.visible_body_damage' then 'sign.visible_deformation'
                 when 'sign.major_deformation' then 'sign.visible_deformation'
                 when 'sign.person_thrown' then 'sign.thrown'
                 when 'sign.vehicle_thrown' then 'sign.thrown'
                 else 'sign.none'
               end as s_opt
             )
             select jsonb_build_object(
               'sign', jsonb_build_object('option', m.s_opt),
               'level', jsonb_build_object('option',
                 case
                   when m.s_opt = 'sign.none' then 'level.none'
                   when m.s_opt in ('sign.scrape_stationary', 'sign.scrape_continued') then 'level.minor'
                   when m.s_opt in ('sign.deflected', 'sign.sudden_stop', 'sign.vehicle_fell', 'sign.person_fell') then 'level.moderate'
                   else 'level.severe'
                 end
               )
             )
             from mapped m
           )
         end
    when tq.qgroup = 'O' and tq.target_version = 'O.v2' then
      (q.slots - 'parties' - 'sign')
      || case
           when q.slots->'level'->>'option' = 'level.unclear'
             then jsonb_build_object('level', jsonb_build_object('option', 'level.minor'))
           else '{}'::jsonb
         end
      || case
           when q.slots ? 'signs' then
             jsonb_build_object('signs', jsonb_build_object('options', coalesce((
               select jsonb_agg(distinct
                 case opt
                   when 'sign.vehicle_shifted_slightly' then 'sign.spun_or_lost_control'
                   else opt
                 end
               )
               from jsonb_array_elements_text(q.slots->'signs'->'options') as opt
               where opt <> 'sign.severity_unclear'
             ), '[]'::jsonb)))
           when q.slots ? 'sign' then
             case
               when q.slots->'sign'->>'option' in ('sign.none', 'sign.severity_unclear') then '{}'::jsonb
               else jsonb_build_object('signs', jsonb_build_object('options', jsonb_build_array(
                 case q.slots->'sign'->>'option'
                   when 'sign.scrape_stationary' then 'sign.contact_balanced'
                   when 'sign.scrape_continued' then 'sign.contact_balanced'
                   when 'sign.deflected' then 'sign.spun_or_lost_control'
                   when 'sign.sudden_stop' then 'sign.spun_or_lost_control'
                   when 'sign.thrown' then 'sign.vehicle_thrown'
                   when 'sign.visible_deformation' then 'sign.visible_body_damage'
                   when 'sign.person_lying' then 'sign.person_fell'
                   when 'sign.vehicle_shifted_slightly' then 'sign.spun_or_lost_control'
                   else q.slots->'sign'->>'option'
                 end
               )))
             end
           else '{}'::jsonb
         end
    when tq.qgroup = 'O' and tq.target_version = 'O.v3' then
      (q.slots - 'sign')
      || case
           when q.slots ? 'parties' then '{}'::jsonb
           else jsonb_build_object('parties', coalesce((
             select jsonb_agg(jsonb_build_object('entity', ve.entity_key) order by ve.entity_key)
             from (
               select distinct on (ve.entity_key) ve.entity_key
               from public.video_entities ve
               where ve.video_id = tq.video_id and ve.annotator_id = q.annotator_id
               order by ve.entity_key
               limit 2
             ) ve
           ), '[]'::jsonb))
         end
      || case
           when not (q.slots ? 'signs') and (q.slots ? 'sign')
             then jsonb_build_object('signs', jsonb_build_object('options', jsonb_build_array(q.slots->'sign'->>'option')))
           else '{}'::jsonb
         end
    when tq.qgroup = 'Prev' and (q.slots ? 'parties') then
      jsonb_set(
        q.slots,
        '{parties}',
        coalesce((
          select jsonb_agg(
            case
              when tq.target_version = 'Prev.v1' then party
              when tq.target_version = 'Prev.v2' then
                (party - 'extra_action')
                || case
                     when party->'main_action'->>'option' in (
                       'main_action.overtake_safely', 'main_action.check_surroundings', 'main_action.use_pedestrian_path'
                     )
                       then jsonb_build_object('main_action', jsonb_build_object('option', 'main_action.other', 'text', 'phòng tránh'))
                     else '{}'::jsonb
                   end
              else
                (party - 'extra_action')
                || case
                     when party->'main_action'->>'option' = 'main_action.wear_helmet'
                       then jsonb_build_object('main_action', jsonb_build_object('option', 'main_action.other', 'text', 'đội mũ bảo hiểm'))
                     else '{}'::jsonb
                   end
            end
          )
          from jsonb_array_elements(q.slots->'parties') as party
        ), '[]'::jsonb)
      )
    else q.slots
  end,
  codebook_version = tq.target_version
from target_q tq
where q.draft_id = tq.draft_id
  and q.annotator_id = tq.annotator_id
  and tq.target_version is not null
  and q.codebook_version is distinct from tq.target_version;

-- 6. Remove obsolete codebook_versions rows (now unreferenced).
delete from public.codebook_versions where id in ('S.v4', 'E.v4', 'E.v5', 'E.v6', 'C.v3', 'C.v4', 'C.v5', 'C.v6', 'O.v4', 'O.v5', 'O.v6', 'Prev.v4', 'V.v1', 'V.v2', 'V.v3', 'V.v4', 'V.v5', 'V.v6', 'V.v7', 'V.v8', 'V.v9');

-- 7. Re-enable revision logging and entity-reference guard.
alter table public.qa_annotations enable trigger record_qa_annotation_revision_trigger;
alter table public.qa_annotations enable trigger validate_qa_annotation_trigger;
alter table public.video_entities enable trigger guard_referenced_entity_trigger;

commit;
