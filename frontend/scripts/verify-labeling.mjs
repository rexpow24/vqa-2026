import crypto from "node:crypto";
import { adminCredentials, loadEnv, refuseUnlessLocal } from "./lib/env.mjs";
import { privilegedClient, signIn, request as httpRequest } from "./lib/session.mjs";
import { GROUP_CODES, KEYFRAME_GROUPS } from "./lib/qgroups.mjs";

// Local only: this script creates and deletes users and videos (features/slot-data-model/, T23).
{
  const target = loadEnv();
  refuseUnlessLocal("NEXT_PUBLIC_SUPABASE_URL", target.NEXT_PUBLIC_SUPABASE_URL);
  if (process.env.TEST_BASE_URL) refuseUnlessLocal("TEST_BASE_URL", process.env.TEST_BASE_URL);
}

const base = process.env.TEST_BASE_URL || "http://localhost:3000";
const privileged = privilegedClient();
const { email: adminEmail, password: adminPassword } = adminCredentials();
const request = (pathname, cookie, method, body) => httpRequest(base, pathname, cookie, method, body);

function expect(result, status, name) {
  if (result.status !== status) throw new Error(`${name}: expected ${status}, got ${result.status}: ${JSON.stringify(result.data).slice(0, 300)}`);
}
const admin = await signIn(adminEmail, adminPassword);
const tempEmail = `qa-test-${crypto.randomUUID()}@example.com`;
const tempPassword = crypto.randomBytes(24).toString("base64url");
let videoId;
let testUserId;
try {
  const { data: video, error: videoError } = await privileged.from("videos").insert({
    drive_file_id: `test-${crypto.randomUUID()}`, filename: "temporary-labeling-test.mp4", duration_s: 5.9,
  }).select("id").single();
  if (videoError || !video) throw videoError ?? new Error("Test video creation failed");
  videoId = video.id;
  const groups = GROUP_CODES;
  const header = "video_id,qgroup,question,answer,difficulty,event_label";
  const lines = groups.map((group) => `${videoId},${group},Question ${group},Answer ${group},medium,near-miss`);
  const form = new FormData();
  form.set("file", new File([[header, ...lines].join("\n")], "labeling.csv", { type: "text/csv" }));
  expect(await request(`/api/admin/videos/${videoId}/drafts`, admin.cookie, "POST", form), 200, "CSV upload");
  const { data: drafts, error: draftError } = await admin.client.from("video_drafts")
    .select("id,qgroup").eq("video_id", videoId);
  if (draftError || drafts.length !== GROUP_CODES.length) throw new Error(`CSV did not create ${GROUP_CODES.length} drafts`);
  console.log("Admin CSV import: OK");

  const created = await request("/api/admin/users", admin.cookie, "POST", {
    email: tempEmail, name: "QA Test", password: tempPassword, role: "annotator",
  });
  expect(created, 201, "User creation");
  testUserId = created.data.id;
  // Saving and /annotate need the welcome video (features/welcome-gate) and C/E their trainings
  // (features/c-training-gate); this test is not about those gates.
  const { error: trainingError } = await privileged.from("training_completions").insert(["WELCOME-v1", "C-v1", "E-v1"]
    .map((training) => ({ annotator_id: testUserId, training })));
  if (trainingError) throw trainingError;
  const annotator = await signIn(tempEmail, tempPassword);
  const { data: references, error: referenceError } = await annotator.client.from("video_reference_labels")
    .select("video_id").eq("video_id", videoId);
  if (!referenceError && references.length) throw new Error("Annotator can read hidden reference label");
  // Videos are assigned by an admin; the page is not found until then, and nobody claims.
  // A streamed loading.tsx sends 200 before notFound(), so check the body.
  const unassigned = await request(`/annotate/${videoId}`, annotator.cookie);
  if (!/NEXT_HTTP_ERROR_FALLBACK;404|could not be found/.test(String(unassigned.data)) ||
      String(unassigned.data).includes("temporary-labeling-test.mp4")) throw new Error("Unassigned labeling page rendered the video");
  expect(await request("/api/admin/assignments", admin.cookie, "POST", { video_id: videoId, annotator_id: testUserId }),
    201, "Admin assigns video");
  expect(await request(`/annotate/${videoId}`, annotator.cookie), 200, "Labeling page");
  expect(await request(`/api/videos/${videoId}/claim`, annotator.cookie, "POST", {}), 403, "Claim refused");
  expect(await request(`/api/videos/${videoId}/label`, annotator.cookie, "POST",
    { event_label: "accident" }), 200, "Independent video label");
  // Evidence frames only where the answer rests on one event: C, V, Attr,
  // and there exactly two, [start, end] with start before end.
  const groupDraft = (code) => drafts.find((draft) => draft.qgroup === code);
  for (const code of KEYFRAME_GROUPS) {
    for (const [marks, why] of [[[], "without evidence"], [[0.5], "with only a start"],
      [[0.5, 1, 1.5], "with three frames"], [[1.5, 0.5], "with end before start"], [[1, 1], "with start equal to end"]]) {
      expect(await request(`/api/drafts/${groupDraft(code).id}/annotation`, annotator.cookie, "POST",
        { verdict: "AGREE", human_keyframes_s: marks }), 422, `Reject ${code} ${why}`);
    }
  }
  const { error: triggerError } = await annotator.client.from("qa_annotations").insert({
    draft_id: groupDraft("C").id, annotator_id: testUserId, verdict: "AGREE", human_keyframes_s: [],
  });
  if (!triggerError) throw new Error("Database accepted C without evidence");
  expect(await request(`/api/drafts/${groupDraft("S").id}/annotation`, annotator.cookie, "POST",
    { verdict: "AGREE", human_keyframes_s: [] }), 200, "Save S without evidence");
  for (const draft of drafts.filter((item) => item.qgroup !== "S")) {
    expect(await request(`/api/drafts/${draft.id}/annotation`, annotator.cookie, "POST",
      { verdict: "AGREE", human_keyframes_s: [0.5, 1.5] }), 200, `Save ${draft.qgroup}`);
  }
  const { data: savedMarks } = await annotator.client.from("qa_annotations")
    .select("draft_id,human_keyframes_s").eq("annotator_id", testUserId);
  for (const draft of drafts) {
    const marks = savedMarks.find((row) => row.draft_id === draft.id)?.human_keyframes_s ?? [];
    const expected = KEYFRAME_GROUPS.includes(draft.qgroup) ? 2 : 0;
    if (marks.length !== expected) throw new Error(`${draft.qgroup} stored ${marks.length} evidence frames, expected ${expected}`);
  }
  expect(await request(`/api/videos/${videoId}/complete`, annotator.cookie, "POST", {}), 200, `Complete ${GROUP_CODES.length} drafts`);
  const { data: assignment, error: assignmentError } = await privileged.from("video_assignments")
    .select("id,status").eq("video_id", videoId).eq("annotator_id", testUserId).single();
  if (assignmentError || !assignment) throw assignmentError ?? new Error("Test assignment was not saved");
  const { data: report, error: reportError } = await privileged.from("video_reports").insert({
    video_id: videoId, assignment_id: assignment.id, annotator_id: testUserId,
    reason: "overcut", note: "Temporary admin workspace test",
  }).select("id").single();
  if (reportError || !report) throw reportError ?? new Error("Test report was not created");
  const workspace = await request(`/annotate/${videoId}?admin_report=${report.id}`, admin.cookie);
  expect(workspace, 200, "Admin report workspace");
  if (!String(workspace.data).includes("Đang xử lý báo cáo của")) throw new Error("Report workspace did not render the annotator context");
  expect(await request(`/api/drafts/${groupDraft("S").id}/annotation`, admin.cookie, "POST", {
    admin_report_id: report.id, verdict: "DISAGREE", reason_code: "sai diễn đạt",
    edited_answer: "Admin corrected S answer", human_keyframes_s: [],
  }), 200, "Admin saves report annotation as target annotator");
  const { data: corrected, error: correctionError } = await privileged.from("qa_annotations")
    .select("annotator_id,verdict,edited_answer").eq("draft_id", groupDraft("S").id).single();
  if (correctionError || corrected?.annotator_id !== testUserId || corrected?.edited_answer !== "Admin corrected S answer") {
    throw correctionError ?? new Error("Admin workspace did not update the target annotator answer");
  }
  expect(await request(`/api/videos/${videoId}/label`, admin.cookie, "POST", {
    admin_report_id: report.id, event_label: "near-miss",
  }), 200, "Admin saves report event label as target annotator");
  expect(await request(`/api/admin/reports/${report.id}/workspace`, admin.cookie, "POST", { action: "resolve" }),
    200, "Admin resolves complete report workspace");
  const { data: completedAssignment } = await privileged.from("video_assignments").select("status")
    .eq("id", assignment.id).single();
  if (completedAssignment?.status !== "completed") throw new Error("Admin report editing changed the annotator assignment status");
  console.log("Admin report workspace, target-owned saves, resolution, and completed assignment preservation: OK");
  const { data: ownLabel } = await annotator.client.from("video_labels").select("event_label")
    .eq("video_id", videoId).single();
  if (ownLabel?.event_label !== "near-miss") {
    throw new Error("Admin report workspace did not update the target annotator event label");
  }
  const secondForm = new FormData();
  secondForm.set("file", new File([[header, ...lines].join("\n")], "labeling.csv", { type: "text/csv" }));
  expect(await request(`/api/admin/videos/${videoId}/drafts`, admin.cookie, "POST", secondForm), 422,
    "Reject replacement after labeling");
  expect(await request("/admin/users", annotator.cookie), 307, "Admin page denied");
  expect(await request(`/api/admin/users/${testUserId}`, annotator.cookie, "DELETE"), 403, "Delete denied");
  expect(await request(`/api/admin/users/${testUserId}`, admin.cookie, "DELETE"), 200, "Admin user delete");
  testUserId = undefined;
  console.log("Annotator labeling, evidence only for C/V/Attr, hidden reference, completion, role guard, and admin delete: OK");
} finally {
  if (testUserId) {
    const { error } = await privileged.auth.admin.deleteUser(testUserId);
    if (error) throw new Error(`Test user cleanup failed: ${error.message}`);
  }
  if (videoId) {
    const { error } = await privileged.from("videos").delete().eq("id", videoId);
    if (error) throw new Error(`Test video cleanup failed: ${error.message}`);
  }
}
