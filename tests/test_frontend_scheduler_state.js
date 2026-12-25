const test = require("node:test");
const assert = require("node:assert/strict");

const {
  markRunningBlock,
  protectedBlocksForReplan,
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
