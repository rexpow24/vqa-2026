import { requireApiProfile } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { currentVersion, getCodebook } from "@/lib/codebook";
import { ComposeError, compose, type Entity, type Slots } from "@/lib/codebook/compose";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  const admin = await requireApiProfile("admin");
  if (admin instanceof Response) return admin;
  const { id } = await context.params;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return Response.json({ error: "Invalid JSON" }, { status: 400 }); }
  if (typeof body.answer !== "string" || !body.answer.trim()) return Response.json({ error: "Nhập đáp án cuối cùng." }, { status: 422 });
  const answer = body.answer.trim();
  const dependentAnswers = body.dependent_answers === undefined ? {} : body.dependent_answers;
  if (!dependentAnswers || typeof dependentAnswers !== "object" || Array.isArray(dependentAnswers)
    || Object.values(dependentAnswers).some((value) => typeof value !== "string")) {
    return Response.json({ error: "Thông tin phụ thuộc không hợp lệ." }, { status: 422 });
  }
  const supabase = await createClient();
  const privileged = createAdminClient();
  const { data: report, error: reportError } = await privileged.from("video_reports")
    .select("id,video_id,annotator_id,question_group,target_cell,target_index,entity_key,status")
    .eq("id", id).maybeSingle();
  if (reportError || !report) return Response.json({ error: reportError?.message ?? "Không tìm thấy báo cáo." }, { status: 404 });
  if (report.status !== "open" || !report.question_group || !report.target_cell) {
    return Response.json({ error: "Báo cáo này không còn mở hoặc không nhắm tới một ô cụ thể." }, { status: 409 });
  }

  const version = currentVersion(report.question_group);
  const { data: draft, error: draftError } = await privileged.from("video_drafts").select("id,qgroup")
    .eq("video_id", report.video_id).eq("qgroup", report.question_group).maybeSingle();
  if (draftError || !draft) return Response.json({ error: draftError?.message ?? "Không tìm thấy câu hỏi của báo cáo." }, { status: 422 });
  const { data: annotation, error: annotationError } = await privileged.from("qa_annotations")
    .select("slots,codebook_version").eq("draft_id", draft.id).eq("annotator_id", report.annotator_id).maybeSingle();
  if (annotationError || !annotation) return Response.json({ error: annotationError?.message ?? "Annotator chưa có câu trả lời đã lưu cho nhóm này." }, { status: 422 });
  // A C decision can use an option added after the reporter's annotation was saved.
  // Promote that annotation to the current additive codebook when applying the admin decision.
  const answerVersion = report.question_group === "C" ? version : annotation.codebook_version ?? version;
  const answerBook = getCodebook(answerVersion ?? "");
  const cell = answerBook?.cells.find((item) => item.id === report.target_cell);
  if (!cell) return Response.json({ error: "Không tìm thấy ô trong codebook của câu trả lời đã lưu." }, { status: 422 });
  let cellValue: Record<string, unknown>;
  let selectedOption: { id: string } | undefined;
  if (cell.multiple) {
    const labels = answer.split(";").map((label) => label.trim()).filter(Boolean);
    const options = labels.map((label) => cell.options?.find((item) => item.label.trim().toLocaleLowerCase("vi") === label.toLocaleLowerCase("vi")));
    if (!labels.length || options.some((item) => !item)) {
      return Response.json({ error: "Với ô cho phép nhiều lựa chọn, nhập từng nhãn codebook và phân cách bằng dấu chấm phẩy (;)." }, { status: 422 });
    }
    cellValue = { options: [...new Set(options.map((item) => item!.id))] };
  } else {
    const option = cell.options?.find((item) => item.label.trim().toLocaleLowerCase("vi") === answer.toLocaleLowerCase("vi"))
      ?? cell.options?.find((item) => item.free_text);
    if (!option) return Response.json({ error: "Đáp án phải khớp với một lựa chọn trong codebook của ô này." }, { status: 422 });
    selectedOption = option;
    cellValue = { option: option.id, ...(option.free_text ? { text: answer } : {}) };
  }

  let slots = structuredClone((annotation.slots ?? {}) as Slots);
  const { data: entityRows, error: entitiesError } = await privileged.from("video_entities")
    .select("entity_key,cells").eq("video_id", report.video_id).eq("annotator_id", report.annotator_id).order("entity_key");
  if (entitiesError) return Response.json({ error: entitiesError.message }, { status: 422 });
  const entities: Entity[] = (entityRows ?? []).map((row) => ({ key: row.entity_key, cells: row.cells as Slots }));

  let targetCells: Slots;
  if (report.question_group === "E") {
    const entity = entities.find((item) => item.key === report.entity_key);
    if (!entity) return Response.json({ error: "Không tìm thấy bên được báo cáo trong câu trả lời đã lưu." }, { status: 422 });
    entity.cells = { ...entity.cells, [report.target_cell]: cellValue };
    slots = { entities };
    targetCells = entity.cells;
  } else if (report.target_index !== null) {
    const parties = slots.parties;
    if (!Array.isArray(parties) || !parties[report.target_index] || typeof parties[report.target_index] !== "object") {
      return Response.json({ error: "Không tìm thấy bên được báo cáo trong câu trả lời đã lưu." }, { status: 422 });
    }
    const patched = [...parties];
    patched[report.target_index] = { ...(patched[report.target_index] as Slots), [report.target_cell]: cellValue };
    slots = { ...slots, parties: patched };
    targetCells = patched[report.target_index] as Slots;
  } else {
    slots = { ...slots, [report.target_cell]: cellValue };
    targetCells = slots;
  }

  const dependentCells = answerBook?.cells.filter((item) => item.parent_cell === report.target_cell) ?? [];
  const acceptedDependentIds = new Set(dependentCells.map((item) => item.id));
  if (Object.keys(dependentAnswers).some((key) => !acceptedDependentIds.has(key))) {
    return Response.json({ error: "Có thông tin phụ thuộc không thuộc ô đang chốt." }, { status: 422 });
  }
  for (const dependentCell of dependentCells) {
    const options = selectedOption
      ? (dependentCell.options ?? []).filter((option) => option.parent === selectedOption!.id)
      : [];
    if (!options.length) {
      delete targetCells[dependentCell.id];
      continue;
    }
    const selectedId = (dependentAnswers as Record<string, string>)[dependentCell.id];
    const option = options.find((item) => item.id === selectedId);
    if (!option) {
      return Response.json({ error: `Chọn ${dependentCell.label.toLocaleLowerCase("vi")} phù hợp với đáp án nhóm trước khi chốt.` }, { status: 422 });
    }
    targetCells[dependentCell.id] = { option: option.id };
  }

  let cause: Slots | undefined;
  if (report.question_group === "R") {
    const { data: causeDraft } = await privileged.from("video_drafts").select("id")
      .eq("video_id", report.video_id).eq("qgroup", "C").maybeSingle();
    if (causeDraft) {
      const { data: causeAnnotation } = await privileged.from("qa_annotations").select("slots")
        .eq("draft_id", causeDraft.id).eq("annotator_id", report.annotator_id).maybeSingle();
      cause = (causeAnnotation?.slots ?? undefined) as Slots | undefined;
    }
    if (!cause) return Response.json({ error: "Không tìm thấy câu trả lời nhóm C để cập nhật nhóm R." }, { status: 422 });
  }

  let editedAnswer: string;
  try {
    editedAnswer = report.question_group === "E"
      ? compose("E", { entities }, { version: annotation.codebook_version })
      : compose(report.question_group, slots, { version: answerVersion, entities, cause });
  } catch (causeError) {
    if (causeError instanceof ComposeError) return Response.json({ error: causeError.message }, { status: 422 });
    throw causeError;
  }

  const { data, error } = await supabase.rpc("admin_finalize_cell_report", {
    p_report_id: id, p_answer: answer, p_value: cellValue, p_edited_answer: editedAnswer,
    p_annotation_slots: report.question_group === "E" ? null : slots,
    p_annotation_codebook_version: report.question_group === "E" ? null : answerVersion,
  });
  if (error) return Response.json({ error: error.message }, { status: error.message.includes("already finalized") ? 409 : 422 });
  return Response.json(data);
}
