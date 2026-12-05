// Run with: node --test src/lib/codebook/form.test.ts (Node 24 runs TypeScript directly).
import assert from "node:assert/strict";
import test from "node:test";
import {
  buildEntityCells, buildSlots, causePair, choose, defaultState, emptyState, entityCells, entityLabel, entityLimit, entityProblems,
  errorText, fields, nextEntityKey, prefilledKeys, prefillFromCause, preview, problems, staleChoices, stateFromSlots,
  outcomeState, type FormContext, type FormState,
} from "./form.ts";
import { deriveOutcome, outcomeNeedsAnnotator } from "./derivation.ts";
import { currentVersion, getCodebook } from "./index.ts";
import { GROUP_CODES } from "../qgroups.ts";

const entity = (key: string, cells: Record<string, string>) => ({
  key, cells: Object.fromEntries(Object.entries(cells).map(([cell, option]) => [cell, { option }])),
});
const TWO: FormContext = { entities: [
  entity("A", { type: "type.car", dashcam: "dashcam.yes" }),
  entity("B", { type: "type.motorbike", vehicle_color: "vehicle_color.red" }),
] };
const THREE: FormContext = { entities: [...TWO.entities, entity("C", { type: "type.pedestrian" })] };

/** Chooses values in order, each through the field the form shows for it. */
function fill(qgroup: string, context: FormContext, steps: [string, unknown][], start: FormState = emptyState()): FormState {
  return steps.reduce((state, [key, value]) => {
    const item = fields(qgroup, state, context).find((candidate) => candidate.key === key);
    assert.ok(item, `field ${key} is not shown`);
    return choose(qgroup, state, item, value as never, context);
  }, start);
}
const O_COLLISION: FormContext = { ...TWO, cause: { subject: { entity: "B" }, object: { entity: "A" },
  event_type: { option: "event_type.collision" } } };
const keys = (qgroup: string, state: FormState, context: FormContext) => fields(qgroup, state, context).map((item) => item.key);

test("S shows its five current cells and builds a flat payload that composes", () => {
  const state = fill("S", TWO, [["outer.weather", { option: "weather.sunny" }], ["outer.light", { option: "light.day" }],
    ["outer.road_type", { option: "road_type.one_way" }], ["outer.surface", { option: "surface.dry" }],
    ["outer.segment", { option: "segment.straight" }]]);
  const slots = buildSlots("S", state, TWO);
  assert.deepEqual(Object.keys(slots).sort(), ["light", "road_type", "segment", "surface", "weather"]);
  assert.deepEqual(problems("S", state, TWO), {});
  assert.equal(preview("S", slots, TWO), "Trời nắng, ban ngày, đường một chiều tại đoạn đường thẳng, mặt đường khô.");
  const weather = fields("S", state, TWO).find((item) => item.key === "outer.weather")!;
  assert.ok(weather.options.some((option) => option.label === "tạnh ráo") && !weather.options.some((option) => option.label === "âm u"));
});

test("current rule codebooks retain C object and drop unclear C event", () => {
  assert.deepEqual([currentVersion("S"), currentVersion("E"), currentVersion("C"), currentVersion("V")],
    ["S.v4", "E.v6", "C.v6", "V.v9"]);
  const scene = getCodebook("S.v4")!;
  assert.ok(scene.cells.find((cell) => cell.id === "weather")!.options!.some((option) => option.label === "tạnh ráo"));
  const cause = getCodebook("C.v6")!;
  assert.ok(cause.cells.find((cell) => cell.id === "event_type")!.options!.every((option) => option.id !== "event_type.unclear"));
  assert.ok(cause.cells.some((cell) => cell.id === "object"));
  assert.equal(cause.cells.find((cell) => cell.id === "conflict_type")!.options!.find((option) => option.id === "conflict_type.k14")!.label,
    "Băng ngang đường giữa đoạn, không ở giao lộ");
  assert.ok(cause.cells.find((cell) => cell.id === "action")!.options!.some((option) =>
    option.id === "action.k07.motorbike_fell_person_stepped_down" && option.parent === "conflict_type.k07"
      && option.label === "người trên xe bước xuống"));
});

test("K02 hides action and stores phanh gấp automatically", () => {
  for (let version = 1; version <= 6; version++) {
    const book = getCodebook(`C.v${version}`)!;
    assert.ok(!book.cells.find((cell) => cell.id === "action")!.options!.some((option) =>
      option.id === "action.k02.sudden_stop"));
  }
  const state = fill("C", TWO, [["outer.event_type", { option: "event_type.collision" }],
    ["outer.conflict_type", { option: "conflict_type.k02" }], ["outer.subject", { entity: "B" }]]);
  assert.ok(!keys("C", state, TWO).includes("outer.action"));
  assert.deepEqual(problems("C", state, TWO), {});
  const slots = buildSlots("C", state, TWO);
  assert.deepEqual(slots.action, { option: "action.k02.hard_brake" });
  assert.match(preview("C", slots, TWO)!, /phanh gấp/);
});

test("V is absent from new work and Prev.v4 is inferred from C", () => {
  assert.deepEqual(GROUP_CODES, ["S", "E", "N", "C", "O", "R", "Attr", "Prev"]);
  assert.equal(currentVersion("Prev"), "Prev.v4");
  const book = getCodebook("Prev.v4")!;
  assert.equal(book.inferred_from, "C");
  assert.ok(!book.cells.some((cell) => cell.id === "extra_action"));
  assert.ok(!book.cells.find((cell) => cell.id === "main_action")!.options!.some((option) => option.id === "main_action.wear_helmet"));
});

test("Prev derives one safe-distance action from a K01 scenario", () => {
  const context: FormContext = { ...TWO, cause: {
    subject: { entity: "B" }, object: { entity: "A" },
    conflict_type: { option: "conflict_type.k01" }, action: { option: "action.k01.no_slowdown" },
  } };
  const state = prefillFromCause("Prev", context)!;
  assert.deepEqual(buildSlots("Prev", state, context), { parties: [
    { party: { entity: "B" }, main_action: { option: "main_action.keep_distance" } },
  ] });
  assert.equal(preview("Prev", buildSlots("Prev", state, context), context), "Xe máy màu đỏ nên giữ khoảng cách an toàn.");
});

test("Prev abstains for K18 and never infers a violation or blame", () => {
  const context: FormContext = { ...TWO, cause: {
    subject: { entity: "B" }, conflict_type: { option: "conflict_type.k18" },
    action: { option: "action.k18.tire_blowout" },
  } };
  const state = prefillFromCause("Prev", context)!;
  assert.deepEqual(buildSlots("Prev", state, context), { parties: [{ party: { option: "party.unclear" } }] });
  assert.equal(preview("Prev", buildSlots("Prev", state, context), context), "Không thể xác định từ tình huống C.");
});

test("Prev uses the road user's role in K14: a pedestrian stops and looks, a crossing vehicle observes and yields", () => {
  const crossingPedestrian: FormContext = { entities: [
    entity("A", { type: "type.car", dashcam: "dashcam.yes" }),
    entity("B", { type: "type.pedestrian" }),
  ], cause: {
    subject: { entity: "A" }, object: { entity: "B" },
    conflict_type: { option: "conflict_type.k14" }, action: { option: "action.k14.left_to_right" },
  } };
  const state = prefillFromCause("Prev", crossingPedestrian)!;
  assert.deepEqual(buildSlots("Prev", state, crossingPedestrian), { parties: [
    { party: { entity: "A" }, main_action: { option: "main_action.slow_down" } },
  ] });

  // Prev guideline, K14 "phương tiện: quan sát và nhường đường": a motorbike crossing mid-block in front of a car.
  const crossingVehicle: FormContext = { entities: TWO.entities, cause: {
    subject: { entity: "B" }, object: { entity: "A" },
    conflict_type: { option: "conflict_type.k14" }, action: { option: "action.k14.left_to_right" },
  } };
  const vehicle = prefillFromCause("Prev", crossingVehicle)!;
  assert.deepEqual(buildSlots("Prev", vehicle, crossingVehicle), { parties: [
    { party: { entity: "B" }, main_action: { option: "main_action.observe_and_yield" } },
  ] });
  assert.equal(preview("Prev", buildSlots("Prev", vehicle, crossingVehicle), crossingVehicle), "Xe máy màu đỏ nên quan sát và nhường đường.");

  const crossingPedestrianSubject: FormContext = { entities: crossingPedestrian.entities, cause: {
    subject: { entity: "B" }, object: { entity: "A" },
    conflict_type: { option: "conflict_type.k14" }, action: { option: "action.k14.left_to_right" },
  } };
  assert.deepEqual(buildSlots("Prev", prefillFromCause("Prev", crossingPedestrianSubject)!, crossingPedestrianSubject), { parties: [
    { party: { entity: "B" }, main_action: { option: "main_action.stop_and_look" } },
  ] });

  // no Prev for an animal
  const animal: FormContext = { entities: [entity("A", { type: "type.car", dashcam: "dashcam.yes" }), entity("B", { type: "type.animal" })],
    cause: { subject: { entity: "B" }, object: { entity: "A" },
      conflict_type: { option: "conflict_type.k14" }, action: { option: "action.k14.left_to_right" } } };
  assert.deepEqual(buildSlots("Prev", prefillFromCause("Prev", animal)!, animal), { parties: [{ party: { option: "party.unclear" } }] });
});

test("S names every missing required cell", () => {
  const found = problems("S", fill("S", TWO, [["outer.weather", { option: "weather.rain" }]]), TWO);
  assert.equal(Object.keys(found).length, 4);
  assert.equal(found["outer.light"], "Chưa chọn.");
});

test("C fills the other party as object when the video has two, and filters actions by conflict type", () => {
  const state = fill("C", TWO, [["outer.event_type", { option: "event_type.collision" }], ["outer.subject", { entity: "B" }],
    ["outer.conflict_type", { option: "conflict_type.k04" }]]);
  assert.deepEqual(state.cells.object, { entity: "A" });
  const action = fields("C", state, TWO).find((item) => item.key === "outer.action")!;
  assert.deepEqual(action.options.map((option) => option.id), ["action.k04.lane_change_left", "action.k04.lane_change_right"]);
  assert.ok(!keys("C", state, TWO).includes("outer.evader"), "evasion cells only for a near miss");
});

test("C drops an action of another conflict type instead of sending it", () => {
  let state = fill("C", TWO, [["outer.event_type", { option: "event_type.collision" }], ["outer.subject", { entity: "B" }],
    ["outer.conflict_type", { option: "conflict_type.k04" }], ["outer.action", { option: "action.k04.lane_change_left" }]]);
  state = fill("C", TWO, [["outer.conflict_type", { option: "conflict_type.k06" }]], state);
  assert.equal(buildSlots("C", state, TWO).action, undefined);
  assert.equal(problems("C", state, TWO)["outer.action"], "Chưa chọn.");
  // Back to the first type: the earlier choice is still there.
  state = fill("C", TWO, [["outer.conflict_type", { option: "conflict_type.k04" }]], state);
  assert.deepEqual(buildSlots("C", state, TWO).action, { option: "action.k04.lane_change_left" });
});

test("C takes the only action of a conflict type at once and no longer offers unclear event", () => {
  const state = fill("C", TWO, [["outer.event_type", { option: "event_type.collision" }], ["outer.subject", { entity: "A" }],
    ["outer.conflict_type", { option: "conflict_type.k09" }]]);
  assert.deepEqual(state.cells.action, { option: "action.k09.wrong_way_straight" });
  assert.ok(!fields("C", state, TWO).find((item) => item.key === "outer.event_type")!.options.some((option) => option.id === "event_type.unclear"));
});

test("Current C near miss keeps the object, omits removed speed, and drops legacy evasion cells", () => {
  const state = fill("C", THREE, [["outer.event_type", { option: "event_type.near_miss" }], ["outer.subject", { entity: "B" }],
    ["outer.object", { entity: "A" }], ["outer.conflict_type", { option: "conflict_type.k14" }],
    ["outer.action", { option: "action.k14.left_to_right" }]]);
  assert.deepEqual(keys("C", state, THREE), ["outer.event_type", "outer.conflict_type", "outer.action", "outer.subject",
    "outer.object"]);
  assert.deepEqual(problems("C", state, THREE), {});
  assert.match(preview("C", buildSlots("C", state, THREE), THREE)!, /suýt xảy ra va chạm\.$/);
  const old = stateFromSlots("C", { ...buildSlots("C", state, THREE), speed: { option: "speed.high" },
    evader: { entity: "A" }, evasion: { option: "evasion.hard_brake" } }, THREE);
  assert.equal(buildSlots("C", old, THREE).speed, undefined);
  assert.equal(buildSlots("C", old, THREE).evader, undefined);
});

test("C \"cả hai bên\" gives one action per party, fills the two parties and hides speed and evasion", () => {
  const state = fill("C", TWO, [["outer.event_type", { option: "event_type.near_miss" }], ["outer.subject", { option: "subject.both" }],
    ["outer.conflict_type", { option: "conflict_type.k11" }], ["0.action", { option: "action.k11.left_to_right" }],
    ["1.action", { option: "action.k11.right_to_left" }]]);
  assert.deepEqual(keys("C", state, TWO), ["outer.event_type", "outer.conflict_type", "outer.subject",
    "0.party", "0.action", "1.party", "1.action"]);
  assert.deepEqual(buildSlots("C", state, TWO), {
    event_type: { option: "event_type.near_miss" }, subject: { option: "subject.both" },
    conflict_type: { option: "conflict_type.k11" },
    parties: [{ party: { entity: "A" }, action: { option: "action.k11.left_to_right" } },
      { party: { entity: "B" }, action: { option: "action.k11.right_to_left" } }],
  });
  assert.deepEqual(problems("C", state, TWO), {});
});

test("K11 offers đi thẳng for an ego-view subject and stores the chosen action", () => {
  for (let version = 1; version <= 6; version++) {
    assert.ok(getCodebook(`C.v${version}`)!.cells.find((cell) => cell.id === "action")!.options!
      .some((option) => option.id === "action.k11.straight" && option.parent === "conflict_type.k11"));
  }
  const before = fill("C", TWO, [["outer.event_type", { option: "event_type.collision" }],
    ["outer.conflict_type", { option: "conflict_type.k11" }]]);
  const action = fields("C", before, TWO).find((item) => item.key === "outer.action")!;
  assert.ok(action.options.some((option) => option.id === "action.k11.straight" && option.label === "đi thẳng"));
  const state = fill("C", TWO, [["outer.action", { option: "action.k11.straight" }],
    ["outer.subject", { entity: "A" }]], before);
  assert.deepEqual(buildSlots("C", state, TWO).action, { option: "action.k11.straight" });
  assert.match(preview("C", buildSlots("C", state, TWO), TWO)!, /^Xe ô tô .* đi thẳng,/);
  const both = fill("C", TWO, [["outer.event_type", { option: "event_type.collision" }],
    ["outer.conflict_type", { option: "conflict_type.k11" }],
    ["outer.subject", { option: "subject.both" }],
    ["0.action", { option: "action.k11.straight" }],
    ["1.action", { option: "action.k11.straight" }]]);
  assert.deepEqual((buildSlots("C", both, TWO).parties as { action: { option: string } }[])
    .map((party) => party.action.option), ["action.k11.straight", "action.k11.straight"]);
});

test("C asks the conflict type and action before the subject (features/c-role-question)", () => {
  assert.deepEqual(keys("C", emptyState(), TWO), ["outer.event_type", "outer.conflict_type", "outer.subject", "outer.object"]);
  const state = fill("C", TWO, [["outer.event_type", { option: "event_type.collision" }],
    ["outer.conflict_type", { option: "conflict_type.k04" }]]);
  assert.deepEqual(keys("C", state, TWO), ["outer.event_type", "outer.conflict_type", "outer.action", "outer.subject", "outer.object"]);
});

test("C names the subject by the role of the chosen conflict type", () => {
  const subjectOf = (state: FormState) => fields("C", state, TWO).find((item) => item.key === "outer.subject")!;
  const plain = subjectOf(emptyState());
  assert.equal(plain.label, "Chủ thể");
  assert.equal(plain.note, getCodebook("C.v4")!.cells.find((cell) => cell.id === "subject")!.note);
  const k04 = fill("C", TWO, [["outer.conflict_type", { option: "conflict_type.k04" }]]);
  assert.equal(subjectOf(k04).label, "Bên nào là xe đổi làn?");
  assert.deepEqual(subjectOf(k04).options.map((option) => option.id), ["subject.both", "subject.unclear"]);
  const unclear = fill("C", TWO, [["outer.conflict_type", { option: "conflict_type.unclear" }]]);
  assert.equal(subjectOf(unclear).label, "Chủ thể");
});

test("C keeps the subject and its auto-filled object when the conflict type changes after it", () => {
  let state = fill("C", TWO, [["outer.event_type", { option: "event_type.collision" }],
    ["outer.conflict_type", { option: "conflict_type.k04" }], ["outer.subject", { entity: "B" }]]);
  assert.deepEqual(state.cells.object, { entity: "A" });
  state = fill("C", TWO, [["outer.conflict_type", { option: "conflict_type.k12" }]], state);
  assert.deepEqual(state.cells.subject, { entity: "B" });
  assert.equal(fields("C", state, TWO).find((item) => item.key === "outer.subject")!.label, "Bên nào là xe từ đường nhánh?");
  state = fill("C", TWO, [["outer.action", { option: "action.k12.exit_from_left" }]], state);
  assert.deepEqual(buildSlots("C", state, TWO), { event_type: { option: "event_type.collision" },
    conflict_type: { option: "conflict_type.k12" }, action: { option: "action.k12.exit_from_left" },
    subject: { entity: "B" }, object: { entity: "A" } });
  assert.deepEqual(problems("C", state, TWO), {});
});

test("C \"cả hai bên\" refuses the same entity twice", () => {
  const state = fill("C", THREE, [["outer.subject", { option: "subject.both" }], ["1.party", { entity: "A" }]]);
  assert.equal(problems("C", state, THREE)["1.party"], "Hai bên phải khác nhau.");
});

test("V asks for violator and behaviour only when there is a violation, with a short text for \"khác\"", () => {
  assert.deepEqual(keys("V", fill("V", TWO, [["outer.result", { option: "result.none_observed" }]]), TWO),
    ["outer.result", "outer.additional_violator"]);
  const state = fill("V", TWO, [["outer.result", { option: "result.yes" }], ["outer.violator", { entity: "B" }],
    ["outer.behavior", { option: "behavior.other", text: "  " }]]);
  assert.equal(problems("V", state, TWO)["outer.behavior"], "Ghi ngắn nội dung cho lựa chọn \"khác\".");
  const named = fill("V", TWO, [["outer.behavior", { option: "behavior.other", text: " chở hàng cồng kềnh " }]], state);
  assert.deepEqual(buildSlots("V", named, TWO).behavior, { options: ["behavior.other"], text: "chở hàng cồng kềnh" });
  assert.equal(problems("V", fill("V", TWO, [["outer.behavior", { option: "behavior.other", text: "x".repeat(201) }]], state), TWO)
    ["outer.behavior"], "Tối đa 200 ký tự.");
});

test("O.v2 on a collision asks the signs, grouped by level, and derives the level as the highest (features/o-signs-max-grouped)", () => {
  const cause = { subject: { entity: "B" }, object: { entity: "A" }, event_type: { option: "event_type.collision" } };
  const context = { ...TWO, cause };
  const start = defaultState("O", context);
  assert.deepEqual(start.refs, []);
  assert.deepEqual(keys("O", start, context), ["outer.level", "outer.signs"]);
  const level = fields("O", start, context).find((item) => item.key === "outer.level")!;
  assert.equal(level.readOnly, true);
  assert.equal(problems("O", start, context)["outer.signs"], "Chưa chọn.");
  // Every sign is offered, each under the label of its level, in codebook order.
  const signField = fields("O", start, context).find((item) => item.key === "outer.signs")!;
  assert.deepEqual(signField.options.map((item) => [item.id, item.group]), [
    ["sign.contact_balanced", "va chạm nhẹ"],
    ["sign.vehicle_fell", "va chạm vừa"], ["sign.person_fell", "va chạm vừa"],
    ["sign.spun_or_lost_control", "va chạm vừa"], ["sign.visible_body_damage", "va chạm vừa"],
    ["sign.overturned", "va chạm mạnh"], ["sign.person_thrown", "va chạm mạnh"],
    ["sign.vehicle_shifted_slightly", "va chạm vừa"],
    ["sign.vehicle_thrown", "va chạm mạnh"], ["sign.major_deformation", "va chạm mạnh"],
    ["sign.severity_unclear", "không thể xác định mức độ"],
  ]);
  const damaged = fill("O", context, [["outer.signs", { options: ["sign.visible_body_damage", "sign.person_fell", "sign.vehicle_fell"] }]], start);
  assert.deepEqual(outcomeState(damaged, context).cells.level, { option: "level.moderate" });
  assert.deepEqual(buildSlots("O", damaged, context), { level: { option: "level.moderate" },
    signs: { options: ["sign.vehicle_fell", "sign.person_fell", "sign.visible_body_damage"] }, parties: [{ entity: "A" }, { entity: "B" }] });
  assert.deepEqual(problems("O", damaged, context), {});
  assert.deepEqual(buildSlots("O", { ...damaged, refs: ["B"] }, context).parties,
    [{ entity: "A" }, { entity: "B" }]);
  const singleParty = { ...context, entities: context.entities.slice(0, 1) };
  assert.deepEqual(buildSlots("O", damaged, singleParty).parties, [{ entity: "A" }]);
  assert.deepEqual(problems("O", damaged, singleParty), {});
  assert.equal(problems("O", damaged, { ...context, entities: [] }).entities,
    "Cần khai báo bên liên quan ở nhóm E trước khi lưu nhóm O.");
  assert.equal(preview("O", buildSlots("O", damaged, singleParty), singleParty),
    "Xe ô tô (có camera hành trình): xe đổ tại chỗ, người ngã tại chỗ, có hư hỏng nhìn thấy được ở thân xe (ô tô).");
  assert.equal(preview("O", buildSlots("O", damaged, context), context),
    "Xe ô tô (có camera hành trình) và xe máy màu đỏ va chạm vừa, xe đổ tại chỗ, người ngã tại chỗ, có hư hỏng nhìn thấy được ở thân xe (ô tô).");
  // A severe sign lifts the level; the moderate signs stay recorded.
  const thrown = fill("O", context, [["outer.signs", { options: ["sign.person_thrown", "sign.person_fell"] }]], damaged);
  assert.deepEqual(buildSlots("O", thrown, context), { level: { option: "level.severe" },
    signs: { options: ["sign.person_fell", "sign.person_thrown"] }, parties: [{ entity: "A" }, { entity: "B" }] });
  // "có chạm nhưng các bên vẫn giữ thăng bằng" contradicts every other sign.
  const balanced = fill("O", context, [["outer.signs", { options: ["sign.person_fell", "sign.person_thrown", "sign.contact_balanced"] }]], thrown);
  assert.deepEqual(buildSlots("O", balanced, context).signs, { options: ["sign.contact_balanced"] });
  assert.deepEqual(buildSlots("O", balanced, context).level, { option: "level.minor" });
  const again = fill("O", context, [["outer.signs", { options: ["sign.contact_balanced", "sign.overturned"] }]], balanced);
  assert.deepEqual(buildSlots("O", again, context).signs, { options: ["sign.overturned"] });
  // A level the client sends is never used.
  const forged = { ...damaged, cells: { ...damaged.cells, level: { option: "level.minor" } } };
  assert.deepEqual(buildSlots("O", forged, context).level, { option: "level.moderate" });

  const nearMiss = { ...TWO, cause: { ...cause, event_type: { option: "event_type.near_miss" } } };
  assert.deepEqual(keys("O", defaultState("O", nearMiss), nearMiss), ["outer.level"]);
  assert.equal(fields("O", defaultState("O", nearMiss), nearMiss)[0].readOnly, true);
  assert.deepEqual(outcomeState(defaultState("O", nearMiss), nearMiss).cells.level, { option: "level.none" });
  assert.deepEqual(buildSlots("O", damaged, nearMiss),
    { level: { option: "level.none" }, parties: [{ entity: "A" }, { entity: "B" }] });
  assert.deepEqual(problems("O", damaged, nearMiss), {});
  const legacyUnclear = { ...TWO, cause: { ...cause, event_type: { option: "event_type.unclear" } } };
  // features/o-v2-sign-revision: "không đánh giá" was merged into "không va chạm".
  assert.deepEqual(buildSlots("O", start, legacyUnclear),
    { level: { option: "level.none" }, parties: [{ entity: "A" }, { entity: "B" }] });
  assert.deepEqual(keys("O", defaultState("O", legacyUnclear), legacyUnclear), ["outer.level"]);
  const noCause = { ...TWO, cause: null };
  assert.deepEqual(keys("O", emptyState(), noCause), ["outer.level"]);
  assert.equal(problems("O", emptyState(), noCause)["outer.level"], "Lưu nhóm C trước để hệ thống suy ra mức độ.");
  // O.v6: level.unclear exists again, reached only through the sign "không thể xác định mức độ".
  const unclear = fill("O", context, [["outer.signs", { options: ["sign.severity_unclear"] }]], start);
  assert.deepEqual(outcomeState(unclear, context).cells.level, { option: "level.unclear" });
});

test("deriveOutcome reads C: near miss and legacy unclear are none; a collision is the highest level of its signs", () => {
  const cause = { subject: { entity: "B" }, object: { entity: "A" }, event_type: { option: "event_type.collision" } };
  assert.equal(deriveOutcome(null, null), null);
  assert.deepEqual(deriveOutcome({ ...cause, event_type: { option: "event_type.near_miss" } }, { signs: { options: ["sign.overturned"] } }),
    { level: { option: "level.none" } });
  assert.deepEqual(deriveOutcome({ ...cause, event_type: { option: "event_type.unclear" } }, null), { level: { option: "level.none" } });
  // the client's level is ignored; signs keep codebook order
  assert.deepEqual(deriveOutcome(cause, { level: { option: "level.minor" },
    signs: { options: ["sign.visible_body_damage", "sign.overturned", "sign.person_fell"] }, parties: [{ entity: "A" }] }),
  { level: { option: "level.severe" }, signs: { options: ["sign.person_fell", "sign.visible_body_damage", "sign.overturned"] },
    parties: [{ entity: "A" }] });
  // no sign: no level yet, so the save is refused
  assert.deepEqual(deriveOutcome(cause, { level: { option: "level.severe" } }), { parties: [{ entity: "B" }, { entity: "A" }] });
  assert.deepEqual(deriveOutcome(cause, null), { parties: [{ entity: "B" }, { entity: "A" }] });
  // unknown and removed signs ("va chạm thứ cấp") are dropped
  assert.deepEqual(deriveOutcome(cause, { signs: { options: ["sign.secondary_collision", "sign.unknown"] } }),
    { parties: [{ entity: "B" }, { entity: "A" }] });
  assert.equal(outcomeNeedsAnnotator(cause), true);
  assert.equal(outcomeNeedsAnnotator({ ...cause, event_type: { option: "event_type.near_miss" } }), false);
});

test("O.v1 answers report the cells and choices O.v2 dropped", () => {
  const stale = staleChoices("O", "O.v1", { level: { option: "level.unclear" }, parties: [{ entity: "A" }] });
  // O.v6 brought an unclear level back ("không thể xác định mức độ"), so level.unclear is not stale.
  assert.deepEqual(stale.cells, {});
  assert.deepEqual(staleChoices("O", "O.v1", { level: { option: "level.minor" }, sign: { option: "sign.scrape_stationary" } }).removed,
    ["Dấu hiệu nhìn thấy"]);
});

test("R shows subject and object named after C, no object without one, nothing more without aftermath", () => {
  const cause = { subject: { entity: "B" }, object: { entity: "A" } };
  const state = fill("R", { ...TWO, cause }, [["outer.has_aftermath", { option: "has_aftermath.yes" }]]);
  const shown = fields("R", state, { ...TWO, cause });
  assert.deepEqual(shown.map((item) => item.label), ["Clip có đoạn sau sự kiện", "Chủ thể (B)", "Đối tượng (A)", "Người, xe xung quanh"]);
  assert.deepEqual(keys("R", state, { ...TWO, cause: { subject: { entity: "B" } } }),
    ["outer.has_aftermath", "outer.subject", "outer.bystanders"]);
  const no = fill("R", TWO, [["outer.has_aftermath", { option: "has_aftermath.no" }]], state);
  assert.deepEqual(buildSlots("R", no, TWO), { has_aftermath: { option: "has_aftermath.no" } });
});

test("Prev.v4: one party, both parties with one action each, or unclear", () => {
  const one = fill("Prev", TWO, [["outer.party", { entity: "B" }], ["0.main_action", { option: "main_action.slow_down" }]]);
  assert.deepEqual(problems("Prev", one, TWO), {});
  assert.deepEqual(buildSlots("Prev", one, TWO),
    { parties: [{ party: { entity: "B" }, main_action: { option: "main_action.slow_down" } }] });
  const both = fill("Prev", TWO, [["outer.party", { option: "party.both" }], ["0.main_action", { option: "main_action.slow_down" }],
    ["1.main_action", { option: "main_action.other", text: "bấm còi" }]], one);
  assert.deepEqual(buildSlots("Prev", both, TWO).parties, [
    { party: { entity: "B" }, main_action: { option: "main_action.slow_down" } },
    { party: { entity: "A" }, main_action: { option: "main_action.other", text: "bấm còi" } },
  ]);
  assert.ok(!keys("Prev", both, TWO).some((key) => key.includes("extra_action")));
  const unclear = fill("Prev", TWO, [["outer.party", { option: "party.unclear" }]], both);
  assert.deepEqual(keys("Prev", unclear, TWO), ["outer.party"]);
  assert.deepEqual(buildSlots("Prev", unclear, TWO), { parties: [{ party: { option: "party.unclear" } }] });
  assert.equal(preview("Prev", buildSlots("Prev", unclear, TWO), TWO), "Không thể xác định từ tình huống C.");
});

test("stored slots load back into the same form", () => {
  const cases: [string, FormState, FormContext][] = [
    ["C", fill("C", TWO, [["outer.event_type", { option: "event_type.collision" }], ["outer.subject", { option: "subject.both" }],
      ["outer.conflict_type", { option: "conflict_type.k11" }], ["0.action", { option: "action.k11.left_to_right" }],
      ["1.action", { option: "action.k11.right_to_left" }]]), TWO],
    ["Prev", fill("Prev", TWO, [["outer.party", { entity: "A" }], ["0.main_action", { option: "main_action.slow_down" }]]), TWO],
    ["Prev", fill("Prev", TWO, [["outer.party", { option: "party.both" }], ["0.main_action", { option: "main_action.slow_down" }],
      ["1.main_action", { option: "main_action.signal" }]]), TWO],
    ["Prev", fill("Prev", TWO, [["outer.party", { option: "party.unclear" }]]), TWO],
    ["O", fill("O", O_COLLISION, [["outer.signs", { options: ["sign.person_thrown"] }]]), O_COLLISION],
  ];
  for (const [qgroup, state, context] of cases) {
    const slots = buildSlots(qgroup, state, context);
    assert.deepEqual(buildSlots(qgroup, stateFromSlots(qgroup, slots, context), context), slots, qgroup);
  }
});

test("V.v9 \"cả hai bên\" keeps multiple allowed behavior tags in each party", () => {
  const state = fill("V", TWO, [["outer.result", { option: "result.yes" }], ["outer.violator", { option: "violator.both" }],
    ["0.behavior", { options: ["behavior.wrong_lane", "behavior.no_helmet"] }],
    ["1.behavior", { option: "behavior.fail_to_yield" }]]);
  assert.deepEqual(keys("V", state, TWO), ["outer.result", "outer.violator", "0.party", "0.behavior", "1.party", "1.behavior",
    "outer.additional_violator"]);
  const slots = buildSlots("V", state, TWO);
  assert.deepEqual(slots, { result: { option: "result.yes" }, violator: { option: "violator.both" },
    parties: [{ party: { entity: "A" }, behavior: { options: ["behavior.wrong_lane", "behavior.no_helmet"] } },
      { party: { entity: "B" }, behavior: { options: ["behavior.fail_to_yield"] } }] });
  assert.deepEqual(problems("V", state, TWO), {});
  assert.deepEqual(buildSlots("V", stateFromSlots("V", slots, TWO), TWO), slots);
});

test("V keeps animals out of the violator party selectors", () => {
  const context = { entities: [TWO.entities[0], entity("B", { type: "type.animal" })] };
  const state = fill("V", context, [["outer.result", { option: "result.yes" }],
    ["outer.violator", { option: "violator.both" }]]);
  const selectors = fields("V", state, context).filter((item) => item.kind === "party");
  assert.deepEqual(selectors.map((item) => item.entities), [["A"], ["A"]]);
  assert.ok(selectors.every((item) => item.options.length === 0));
  assert.equal(state.parties[1].entity, undefined);
});

test("V never prefills an animal as a violator from C", () => {
  const entities = [TWO.entities[0], entity("B", { type: "type.animal" })];
  for (const cause of [{ subject: { entity: "B" }, conflict_type: { option: "conflict_type.k16" } },
    { subject: { option: "subject.both" }, parties: [{ party: { entity: "A" } }, { party: { entity: "B" } }] }]) {
    const state = prefillFromCause("V", { entities, cause });
    assert.deepEqual(buildSlots("V", state!, { entities }).violator, undefined);
    assert.deepEqual(buildSlots("V", state!, { entities }).result, { option: "result.unclear" });
  }
});

test("F-V: only the coded C wrong-way event derives V; other C cases remain unclear", () => {
  const one = prefillFromCause("V", { ...TWO, cause: { event_type: { option: "event_type.collision" }, subject: { entity: "B" },
    object: { entity: "A" }, conflict_type: { option: "conflict_type.k09" }, action: { option: "action.k09.wrong_way_straight" } } });
  assert.deepEqual(buildSlots("V", one!, TWO), { result: { option: "result.yes" }, violator: { entity: "B" },
    behavior: { options: ["behavior.wrong_way"] } });
  const both = prefillFromCause("V", { ...TWO, cause: { event_type: { option: "event_type.collision" },
    subject: { option: "subject.both" }, conflict_type: { option: "conflict_type.k11" },
    parties: [{ party: { entity: "B" }, action: { option: "action.k11.right_to_left" } },
      { party: { entity: "A" }, action: { option: "action.k11.left_to_right" } }] } });
  assert.deepEqual(buildSlots("V", both!, TWO), { result: { option: "result.unclear" } });
  const noRule = prefillFromCause("V", { ...TWO, cause: { subject: { entity: "A" }, conflict_type: { option: "conflict_type.k18" } } });
  assert.deepEqual(buildSlots("V", noRule!, TWO), { result: { option: "result.unclear" } });
  assert.deepEqual(buildSlots("V", prefillFromCause("V", { ...TWO, cause: { subject: { option: "subject.unclear" } } })!, TWO),
    { result: { option: "result.unclear" } });
  assert.deepEqual(buildSlots("V", prefillFromCause("V", TWO)!, TWO), { result: { option: "result.unclear" } });
  const changed = fill("V", TWO, [["outer.behavior", { option: "behavior.red_light" }]], one!);
  assert.deepEqual([...prefilledKeys("V", changed, one, TWO)], ["outer.result", "outer.violator"]);
});

test("Attr: one or two parties, or \"không rõ\", which exclude each other", () => {
  assert.equal(problems("Attr", emptyState(), TWO)["outer.parties"], "Chưa chọn.");
  const two = fill("Attr", TWO, [["outer.parties", ["B", "A"]]]);
  assert.deepEqual(buildSlots("Attr", two, TWO), { parties: [{ entity: "B" }, { entity: "A" }] });
  assert.equal(preview("Attr", buildSlots("Attr", two, TWO), TWO), "Cả xe ô tô (có camera hành trình) và xe máy màu đỏ.");
  const unclear = fill("Attr", TWO, [["outer.parties", { option: "parties.unclear" }]], two);
  assert.deepEqual(buildSlots("Attr", unclear, TWO), { parties: { option: "parties.unclear" } });
  assert.deepEqual(problems("Attr", unclear, TWO), {});
  for (const state of [two, unclear]) {
    const slots = buildSlots("Attr", state, TWO);
    assert.deepEqual(buildSlots("Attr", stateFromSlots("Attr", slots, TWO), TWO), slots);
  }
});

test("F-v1: an answer saved with v1 keeps what v2 still has and names what it lost", () => {
  const s1 = { weather: { option: "weather.overcast" }, light: { option: "light.day" }, road_type: { option: "road_type.one_way" },
    segment: { option: "segment.straight" }, surface: { option: "surface.dry" }, density: { option: "density.sparse" } };
  const state = stateFromSlots("S", s1, TWO);
  const slots = buildSlots("S", state, TWO);
  assert.equal(slots.weather, undefined);
  assert.equal(slots.light && (slots.light as { option: string }).option, "light.day");
  assert.deepEqual(staleChoices("S", "S.v1", s1), { cells: { weather: "âm u" }, removed: ["Mật độ xe"] });
  assert.deepEqual(staleChoices("C", "C.v1", { event_type: { option: "event_type.near_miss" }, evader: { entity: "A" },
    evasion: { option: "evasion.hard_brake" } }), { cells: {}, removed: ["Bên né", "Cách né"] });
  const s2 = { ...s1, weather: { option: "weather.no_rain" } };
  assert.deepEqual(staleChoices("S", "S.v2", s2), { cells: {}, removed: ["Mật độ xe"] });
});

test("C pair for R and O: entity subject and object, both parties in key order, nothing for unclear", () => {
  assert.deepEqual(causePair({ subject: { entity: "B" }, object: { entity: "A" } }), ["B", "A"]);
  assert.deepEqual(causePair({ subject: { option: "subject.both" }, parties: [{ party: { entity: "C" } }, { party: { entity: "A" } }] }), ["A", "C"]);
  assert.deepEqual(causePair({ subject: { option: "subject.unclear" } }), []);
  assert.deepEqual(causePair(null), []);
});

test("E shows each cell only when its codebook condition holds, and sends only those", () => {
  const ids = (cells: Record<string, string>) => entityCells(entity("A", cells).cells).map((cell) => cell.id);
  assert.deepEqual(ids({}), ["type"]);
  assert.deepEqual(ids({ type: "type.car" }), ["type", "dashcam"]);
  assert.deepEqual(ids({ type: "type.car", dashcam: "dashcam.yes" }), ["type", "dashcam"]);
  assert.deepEqual(ids({ type: "type.car", dashcam: "dashcam.no" }), ["type", "dashcam", "vehicle_color"]);
  assert.deepEqual(ids({ type: "type.truck" }), ["type", "vehicle_color"]);
  assert.deepEqual(ids({ type: "type.motorbike" }), ["type", "vehicle_color"]);
  // E.v6 asks no clothing colour
  assert.deepEqual(ids({ type: "type.pedestrian" }), ["type"]);
  assert.deepEqual(ids({ type: "type.animal" }), ["type"]);
  assert.deepEqual(ids({ type: "type.ambulance" }), ["type", "vehicle_color"]);
  assert.deepEqual(ids({ type: "type.bicycle" }), ["type"]);
  assert.deepEqual(buildEntityCells(entity("A", { type: "type.car", dashcam: "dashcam.yes", vehicle_color: "vehicle_color.red" }).cells),
    { type: { option: "type.car" }, dashcam: { option: "dashcam.yes" } });
  assert.deepEqual(buildEntityCells(entity("A", { type: "type.pedestrian", riders: "riders.two", clothing_color: "clothing_color.red" }).cells),
    { type: { option: "type.pedestrian" } });
});

test("E needs a type, and E.v6 offers no \"khác\" (features/e-type-definitions)", () => {
  assert.deepEqual(entityProblems([entity("A", {})]), { "A.type": "Chưa chọn loại." });
  const typeCell = entityCells(entity("A", {}).cells).find((cell) => cell.id === "type")!;
  assert.ok(!typeCell.options!.some((option) => option.id === "type.other"));
  assert.ok(typeCell.options!.some((option) => option.id === "type.cargo_tricycle"));
  assert.equal(nextEntityKey(["A", "C"]), "B");
  assert.equal(entityLabel(entity("B", { type: "type.motorbike", vehicle_color: "vehicle_color.red" })), "B · xe máy màu đỏ");
});

test("E requires dashcam for cars and a vehicle colour only when its field applies", () => {
  assert.deepEqual(entityCells({ type: { option: "type.car" }, dashcam: { option: "dashcam.yes" } })
    .map((cell) => [cell.id, cell.required]), [["type", true], ["dashcam", true]]);
  assert.deepEqual(entityCells({ type: { option: "type.car" }, dashcam: { option: "dashcam.no" } })
    .map((cell) => [cell.id, cell.required]), [["type", true], ["dashcam", true], ["vehicle_color", true]]);
  assert.deepEqual(entityCells({ type: { option: "type.bicycle" } }).map((cell) => [cell.id, cell.required]), [["type", true]]);
  assert.deepEqual(entityCells({ type: { option: "type.truck" } }).map((cell) => [cell.id, cell.required]),
    [["type", true], ["vehicle_color", true]]);
  assert.deepEqual(entityProblems([entity("A", { type: "type.car" })]), {
    "A.dashcam": "Ô tô bắt buộc chọn có hoặc không có camera hành trình.",
  });
  assert.deepEqual(entityProblems([entity("A", { type: "type.car", dashcam: "dashcam.yes" })]), {});
  assert.deepEqual(entityProblems([entity("A", { type: "type.car", dashcam: "dashcam.no" })]), {
    "A.vehicle_color": "Bắt buộc chọn màu xe.",
  });
  assert.deepEqual(entityProblems([entity("A", { type: "type.bicycle" })]), {});
  assert.deepEqual(entityProblems([entity("A", { type: "type.motorbike" })]), {
    "A.vehicle_color": "Bắt buộc chọn màu xe.",
  });
});

test("E.v5 declares at most the two main parties (features/two-entity-subject-rules)", () => {
  const e5 = getCodebook("E.v5")!;
  assert.equal(e5.max_entities, 2);
  assert.deepEqual(e5.cells, getCodebook("E.v4")!.cells);
  assert.equal(entityLimit(), 2);
  assert.deepEqual(entityProblems(TWO.entities), {});
  assert.deepEqual(entityProblems([entity("A", { type: "type.bicycle" })]), {});
  assert.deepEqual(entityProblems(THREE.entities), { _list: "Chỉ khai báo 2 bên chính; xóa bớt 1 bên." });
});

test("C fills the object from the other party when E has the two main parties", () => {
  const state = fill("C", TWO, [["outer.subject", { entity: "B" }]]);
  assert.deepEqual(state.cells.object, { entity: "A" });
  const object = fields("C", state, TWO).find((item) => item.key === "outer.object")!;
  assert.deepEqual(object.entities, ["A"]);
});

test("V additional behavior is optional even after choosing an additional violator", () => {
  const state = fill("V", TWO, [["outer.result", { option: "result.yes" }], ["outer.violator", { entity: "B" }],
    ["outer.behavior", { option: "behavior.no_helmet" }], ["outer.additional_violator", { entity: "A" }]]);
  assert.equal(fields("V", state, TWO).find((item) => item.key === "outer.additional_behavior")?.required, false);
  assert.deepEqual(problems("V", state, TWO), {});
  assert.deepEqual(buildSlots("V", state, TWO).additional_violator, undefined);
  const behavior = getCodebook("V.v9")!.cells.find((cell) => cell.id === "additional_behavior")!;
  const labels = behavior.options!.map((option) => option.label);
  assert.ok(!labels.includes("không giảm tốc độ qua giao lộ"));
  assert.ok(!labels.includes("vượt xe sai quy định"));
  assert.ok(!labels.includes("không chấp hành biển báo, vạch kẻ đường"));
  assert.ok(labels.includes("quay đầu sai quy định"));
});

test("422 codes read in Vietnamese, naming the cell", () => {
  assert.deepEqual(errorText("C", "missing_cell", "Slot answer: cell action is required"),
    { message: "Chưa chọn ô \"Hành động\".", cellId: "action" });
  assert.deepEqual(errorText("C", "wrong_parent", "Slot answer: action.k01.accelerate does not belong under conflict_type.k04"),
    { message: "\"tăng tốc\" không thuộc lựa chọn ở ô cha; chọn lại ô \"Hành động\".", cellId: "action" });
  assert.equal(errorText("V", "text_too_long", "Slot answer: the text of behavior.other is longer than 200 characters").message,
    "Chữ ghi ở lựa chọn \"khác\" dài quá 200 ký tự.");
  // Route and compose messages are Vietnamese already and are kept.
  assert.equal(errorText("R", "cause_missing", "Lưu nhóm C trước khi lưu nhóm R.").message, "Lưu nhóm C trước khi lưu nhóm R.");
  assert.equal(errorText("C", "unknown_entity", "Slot answer: entity D is not declared in E").message,
    "Có bên chưa được khai báo ở nhóm E. Lưu nhóm E trước.");
  assert.match(errorText("S", "something_new", "Slot answer: whatever").message, /^Không lưu được \(something_new\)/);
  assert.deepEqual(errorText("O", "missing_cell", "Slot answer: cell signs is required for a collision level"),
    { message: "Chưa chọn ô \"Dấu hiệu nhìn thấy rõ\".", cellId: "signs" });
  assert.match(errorText("O", "level_mismatch", "Slot answer: level level.minor is not the highest level of its signs (level.severe)").message,
    /mức cao nhất/);
});

test("stored slots compare equal whatever their key order", async () => {
  const { sameSlots } = await import("./form.ts");
  assert.ok(sameSlots({ b: { option: "x" }, a: [{ y: 1, x: 2 }] }, { a: [{ x: 2, y: 1 }], b: { option: "x" } }));
  assert.ok(!sameSlots({ a: { option: "x" } }, { a: { option: "y" } }));
  assert.ok(sameSlots(null, undefined));
});

test("E.v6 is current: the E.v5 cells without the clothing colour (features/o-level-first)", () => {
  assert.equal(currentVersion("E"), "E.v6");
  const e6 = getCodebook("E.v6")!;
  assert.deepEqual(e6.cells.map((cell) => cell.id), ["type", "dashcam", "vehicle_color"]);
  assert.equal(e6.max_entities, 2);
  const ids = (cells: Record<string, string>) => entityCells(entity("A", cells).cells).map((cell) => [cell.id, cell.required]);
  assert.deepEqual(ids({ type: "type.motorbike" }), [["type", true], ["vehicle_color", true]]);
  assert.deepEqual(ids({ type: "type.car", dashcam: "dashcam.no" }), [["type", true], ["dashcam", true], ["vehicle_color", true]]);
  assert.deepEqual(ids({ type: "type.pedestrian" }), [["type", true]]);
  assert.deepEqual(entityProblems([entity("A", { type: "type.motorbike", vehicle_color: "vehicle_color.red" }),
    entity("B", { type: "type.pedestrian" })]), {});
  // a stored E.v5 pedestrian keeps its clothing colour in the database; the form sends only E.v6 cells
  assert.deepEqual(buildEntityCells(entity("B", { type: "type.pedestrian", clothing_color: "clothing_color.red" }).cells),
    { type: { option: "type.pedestrian" } });
  assert.equal(entityLabel(entity("B", { type: "type.motorbike", vehicle_color: "vehicle_color.red" })), "B · xe máy màu đỏ");
});

test("R prefills has_aftermath from the C End mark, only while R is unsaved and C has keyframes", () => {
  const cause = { subject: { entity: "B" }, object: { entity: "A" }, event_type: { option: "event_type.collision" } };
  const late: FormContext = { ...TWO, cause, causeKeyframes: [8, 12], duration: 20 };
  const state = prefillFromCause("R", late)!;
  assert.deepEqual(state.cells.has_aftermath, { option: "has_aftermath.yes" });
  assert.deepEqual([...prefilledKeys("R", state, state, late)], ["outer.has_aftermath"]);
  assert.deepEqual(keys("R", state, late), ["outer.has_aftermath", "outer.subject", "outer.object", "outer.bystanders"]);
  const short: FormContext = { ...late, duration: 13 };
  assert.deepEqual(prefillFromCause("R", short)!.cells.has_aftermath, { option: "has_aftermath.no" });
  assert.equal(prefillFromCause("R", { ...late, causeKeyframes: [] }), null);
  assert.equal(prefillFromCause("R", { ...TWO, cause }), null);
  assert.equal(prefillFromCause("R", late, { has_aftermath: { option: "has_aftermath.no" } }), null);
  // Changing the suggestion keeps the annotator's choice; the field is no longer marked as prefilled.
  const item = fields("R", state, late).find((candidate) => candidate.key === "outer.has_aftermath")!;
  const changed = choose("R", state, item, { option: "has_aftermath.no" }, late);
  assert.equal(prefilledKeys("R", changed, state, late).size, 0);
});
