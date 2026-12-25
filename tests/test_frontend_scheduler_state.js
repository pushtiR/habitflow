const test = require("node:test");
const assert = require("node:assert/strict");

const {
  markRunningBlock,
  protectedBlocksForReplan,
  unprotectedTasksForReplan,
  busyBlocksForReplan,
  replanStartMinute,
  createScheduleSnapshot,
  cancelSchedulePreview,
} = require("../frontend/schedule-protection.js");


test("running and pinned blocks are sent unchanged for replanning", () => {
  const schedule = [
    {
      id: "running-block",
      taskId: "low-task",
      title: "Read chapter",
      startMin: 570,
      endMin: 600,
      running: false,
      pinned: false,
      done: false,
    },
    {
      id: "pinned-block",
      taskId: "",
      title: "Class",
      startMin: 660,
      endMin: 690,
      running: false,
      pinned: true,
      done: false,
    },
  ];

  const marked = markRunningBlock(schedule, 570);
  assert.equal(marked[0].running, true);
  assert.equal(marked[1].running, false);

  assert.deepEqual(protectedBlocksForReplan(marked), [marked[0], marked[1]]);
});


test("cancelling a schedule preview restores the exact saved schedule", () => {
  const savedSchedule = [
    {
      id: "block-1",
      title: "Study",
      startMin: 540,
      endMin: 600,
      running: false,
      pinned: true,
      done: false,
    },
  ];
  let saveCount = 0;
  const snapshot = createScheduleSnapshot(savedSchedule);
  const preview = [
    {
      ...savedSchedule[0],
      startMin: 600,
      endMin: 660,
    },
  ];

  const restored = cancelSchedulePreview(preview, snapshot, () => {
    saveCount += 1;
  });

  assert.deepEqual(restored, savedSchedule);
  assert.deepEqual(savedSchedule, snapshot);
  assert.equal(saveCount, 0);
});


test("tasks covered by running or pinned blocks are not sent for replanning", () => {
  const tasks = [
    { id: "running-task", title: "Running work" },
    { id: "pinned-task", title: "Pinned work" },
    { id: "free-task", title: "Free work" },
  ];
  const protectedBlocks = [
    { id: "running-block", taskId: "running-task", running: true, pinned: false, done: false },
    { id: "pinned-block", taskId: "pinned-task", running: false, pinned: true, done: false },
  ];

  assert.deepEqual(
    unprotectedTasksForReplan(tasks, protectedBlocks),
    [{ id: "free-task", title: "Free work" }]
  );
});


test("completed blocks reserve only their actual occupied interval", () => {
  const schedule = [
    {
      id: "completed-early",
      startMin: 570,
      endMin: 600,
      completedAtMin: 585,
      done: true,
    },
    {
      id: "completed-late",
      startMin: 600,
      endMin: 630,
      completedAtMin: 635,
      done: true,
    },
    {
      id: "legacy-completed",
      startMin: 640,
      endMin: 670,
      done: true,
    },
  ];

  assert.deepEqual(busyBlocksForReplan(schedule, 700), [
    { startMin: 570, endMin: 585 },
    { startMin: 600, endMin: 635 },
  ]);
});


test("completed blocks with no occupied interval are not busy", () => {
  const schedule = [
    { id: "completed-at-start", startMin: 570, endMin: 600, completedAtMin: 570, done: true },
    { id: "invalid-completion", startMin: 610, endMin: 640, completedAtMin: 605, done: true },
  ];

  assert.deepEqual(busyBlocksForReplan(schedule, 700), []);
});


test("a rest boundary past midnight stays within today's final minute", () => {
  assert.equal(replanStartMinute(1437, 1442), 1439);
});
