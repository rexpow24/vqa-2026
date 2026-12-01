// Verifies the admin report workspace (features/report-workspace-edit-delete):
// an admin editing a reported annotator's slot answers through the real routes
// (C collision -> near miss re-derives O, O severity-unclear, E), and deleting a
// reported video removes it from the annotator, the queue and the agreement export.
//
// Local Supabase only. Creates one annotator and one video, removed in `finally`.

import crypto from "node:crypto";
import { loadEnv, refuseUnlessLocal } from "./lib/env.mjs";

const env = loadEnv();
refuseUnlessLocal("NEXT_PUBLIC_SUPABASE_URL", env.NEXT_PUBLIC_SUPABASE_URL);
refuseUnlessLocal("TEST_BASE_URL", env.TEST_BASE_URL);
const base = env.TEST_BASE_URL.replace(/\/$/, "");
const { privilegedClient, signIn, request } = await import("./lib/session.mjs");
const { GROUP_CODES } = await import("./lib/qgroups.mjs");

const privileged = privilegedClient();
const tag = `report-ws-${crypto.randomUUID().slice(0, 8)}`;
const failures = [];
const must = ({ data, error }) => { if (error) throw error; return data; };
function check(name, condition, detail) {
  if (condition) console.log(`PASS ${name}`);
  else { failures.push(name); console.log(`FAIL ${name}: ${JSON.stringify(detail).slice(0, 600)}`); }
}
const opt = (option) => ({ option });
const ent = (entity) => ({ entity });
const ENTITIES = [
  { key: "A", cells: { type: opt("type.car"), dashcam: opt("dashcam.yes") } },
  { key: "B", cells: { type: opt("type.motorbike"), vehicle_color: opt("vehicle_color.red") } },
];
const C_COLLISION = { event_type: opt("event_type.collision"), subject: ent("B"), object: ent("A"),
  conflict_type: opt("conflict_type.k04"), action: opt("action.k04.lane_change_left") };
const C_NEAR_MISS = { ...C_COLLISION, event_type: opt("event_type.near_miss") };

let userId;
let adminId;
let videoId;
try {
  const adminEmail = `${tag}-admin@example.com`;
  const adminPassword = crypto.randomBytes(24).toString("base64url");
  const madeAdmin = await privileged.auth.admin.createUser({ email: adminEmail, password: adminPassword, email_confirm: true });
  if (madeAdmin.error) throw madeAdmin.error;
  adminId = madeAdmin.data.user.id;
  must(await privileged.from("user_profiles").insert({ id: adminId, email: adminEmail, name: `${tag}-admin`, role: "admin", enabled: true }));
  must(await privileged.from("training_completions").insert([{ annotator_id: adminId, training: "WELCOME-v1" }]));
  const admin = await signIn(adminEmail, adminPassword);
  const email = `${tag}@example.com`;
  const password = crypto.randomBytes(24).toString("base64url");
  const created = await privileged.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error) throw created.error;
  userId = created.data.user.id;
  must(await privileged.from("user_profiles").insert({ id: userId, email, name: tag, role: "annotator", enabled: true }));
  must(await privileged.from("training_completions").insert([{ annotator_id: userId, training: "WELCOME-v1" },
    { annotator_id: userId, training: "C-v1" }, { annotator_id: userId, training: "E-v1" }]));
  const user = await signIn(email, password);
  const video = must(await privileged.from("videos").insert({
    drive_file_id: tag, filename: `zzz-${tag}.mp4`, duration_s: 10, agreement_sample: true,
  }).select("id,seq").single());
  videoId = video.id;
  const drafts = Object.fromEntries(must(await privileged.from("video_drafts").insert(GROUP_CODES.map((group) => ({
    video_id: video.id, qgroup: group, group_name: group, question: `Q ${group}`, answer: `A ${group}`,
    source_sha256: "0".repeat(64), source_kind: "admin_csv", prompt_version: 0,
  }))).select("id,qgroup")).map((draft) => [draft.qgroup, draft.id]));
  const assignment = must(await privileged.from("video_assignments").insert({ video_id: video.id, annotator_id: userId,
    status: "pending", answer_format: "slots" }).select("id").single());
  const put = await request(base, `/api/videos/${video.id}/entities`, user.cookie, "PUT", { codebook_version: "E.v6", entities: ENTITIES });
  if (put.status !== 200) throw new Error(`entities: ${JSON.stringify(put)}`);
  const save = (who, group, slots, extra = {}) => request(base, `/api/drafts/${drafts[group]}/annotation`, who.cookie, "POST",
    { verdict: "SLOTS", codebook_version: `${group}.v6`, slots, human_keyframes_s: group === "C" ? [1, 3] : [], ...extra });
  const c1 = await save(user, "C", C_COLLISION);
  const o1 = await save(user, "O", { signs: { options: ["sign.person_fell"] } });
  if (c1.status !== 200 || o1.status !== 200) throw new Error(`setup: ${JSON.stringify([c1, o1])}`);

  // The annotator's own path: C collision -> near miss re-derives O "không va chạm" (O.v6 signs not required).
  const own = await save(user, "C", C_NEAR_MISS);
  check("annotator saves C collision -> near miss", own.status === 200, own);
  const reset = await save(user, "C", C_COLLISION);
  const resetO = await save(user, "O", { signs: { options: ["sign.person_fell"] } });
  if (reset.status !== 200 || resetO.status !== 200) throw new Error(`reset: ${JSON.stringify([reset, resetO])}`);

  const report = must(await privileged.from("video_reports").insert({ video_id: video.id, assignment_id: assignment.id,
    annotator_id: userId, reason: "overcut", note: tag }).select("id").single());
  const asAdmin = { admin_report_id: report.id };
  const stored = async (group) => must(await privileged.from("qa_annotations").select("slots,codebook_version,edited_answer")
    .eq("draft_id", drafts[group]).eq("annotator_id", userId).maybeSingle());

  const near = await save(admin, "C", C_NEAR_MISS, asAdmin);
  check("admin saves C collision -> near miss in a report workspace", near.status === 200, near);
  check("O follows C to 'không va chạm'", (await stored("O"))?.slots?.level?.option === "level.none", await stored("O"));

  const back = await save(admin, "C", C_COLLISION, asAdmin);
  check("admin saves C back to collision", back.status === 200, back);
  const unclear = await save(admin, "O", { signs: { options: ["sign.severity_unclear"] } }, asAdmin);
  check("admin saves O 'không thể xác định mức độ'", unclear.status === 200
    && (await stored("O"))?.slots?.level?.option === "level.unclear", { unclear, o: await stored("O") });
  const ent2 = await request(base, `/api/videos/${video.id}/entities`, admin.cookie, "PUT",
    { codebook_version: "E.v6", entities: ENTITIES, admin_report_id: report.id });
  check("admin saves E in a report workspace", ent2.status === 200, ent2);

  // Excluding ("Loại video") from a cell report, not only a whole-video one.
  const cellReport = must(await privileged.from("video_reports").insert({ video_id: video.id, assignment_id: assignment.id,
    annotator_id: userId, reason: "cell_conflict", question_group: "C", target_cell: "event_type",
    target_label: "Loại sự kiện", report_snapshot: {}, note: tag }).select("id").single());
  const before = await request(base, `/api/admin/answers/export?scope=agreement`, admin.cookie);
  check("agreement export contains the video before exclusion", String(before.data).includes(video.id), before.status);
  const del = await request(base, `/api/admin/video-reports/${cellReport.id}`, admin.cookie, "PATCH", { action: "excluded" });
  check("admin excludes a video from a cell (group) report", del.status === 200, del);
  const row = must(await privileged.from("videos").select("status,available").eq("id", video.id).single());
  check("video archived and unavailable", row.status === "archived" && row.available === false, row);
  const open = must(await privileged.from("video_reports").select("id").eq("video_id", video.id).eq("status", "open"));
  check("every open report of the video is closed", open.length === 0, open);
  const mine = await user.client.rpc("my_assignments", { page_size: 50, page_offset: 0 });
  check("video no longer in annotator's list", !mine.error && !JSON.stringify(mine.data ?? []).includes(video.id), mine.error);
  const page = await request(base, `/annotate/${video.id}`, user.cookie);
  check("annotator cannot open the video", page.status === 404 || !String(page.data).includes("Q C"), page.status);
  const late = await save(user, "C", C_NEAR_MISS);
  check("annotator cannot save on the video", late.status >= 400, late);
  const exp = await request(base, `/api/admin/answers/export?scope=agreement`, admin.cookie);
  check("agreement export does not contain the video", exp.status === 200 && !String(exp.data).includes(video.id), exp.status);
  const all = await request(base, `/api/admin/answers/export?scope=all`, admin.cookie);
  check("full export does not contain the video", all.status === 200 && !String(all.data).includes(video.id), all.status);
  const kept = must(await privileged.from("qa_annotations").select("draft_id").eq("annotator_id", userId));
  check("annotation history is kept for admins", kept.length > 0, kept.length);
} catch (error) {
  failures.push(String(error?.message ?? error));
  console.log("ERROR", error);
} finally {
  if (videoId) await privileged.from("videos").delete().eq("id", videoId);
  if (userId) await privileged.auth.admin.deleteUser(userId);
  if (adminId) await privileged.auth.admin.deleteUser(adminId);
}
console.log(failures.length ? `\n${failures.length} failed` : "\nall passed");
process.exit(failures.length ? 1 : 0);
