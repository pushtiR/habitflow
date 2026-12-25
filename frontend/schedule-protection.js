(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.ScheduleProtection = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  function markRunningBlock(schedule, nowMin) {
    return schedule.map((block) => ({
      ...block,
      running: Boolean(
        !block.done &&
        Number(block.startMin) <= Number(nowMin) &&
        Number(nowMin) < Number(block.endMin)
      ),
      pinned: Boolean(block.pinned),
    }));
  }

  function protectedBlocksForReplan(schedule) {
    return schedule.filter(
      (block) => !block.done && (Boolean(block.running) || Boolean(block.pinned))
    );
  }

  function unprotectedTasksForReplan(tasks, schedule) {
    const protectedTaskIds = new Set(
      schedule
        .filter((block) => !block.done && (block.running || block.pinned))
        .map((block) => block.taskId)
        .filter(Boolean)
    );
    return tasks.filter((task) => !protectedTaskIds.has(task.id));
  }

  function busyBlocksForReplan(schedule, nowMin) {
    return schedule
      .filter(
        (block) => {
          const startMin = Number(block.startMin);
          const completedAtMin = block.completedAtMin;
          return block.done &&
            Number.isFinite(startMin) &&
            startMin < Number(nowMin) &&
            Number.isInteger(completedAtMin) &&
            completedAtMin >= 0 &&
            completedAtMin < 24 * 60 &&
            completedAtMin > startMin;
        }
      )
      .map((block) => ({
        startMin: Number(block.startMin),
        endMin: block.completedAtMin,
      }));
  }

  function replanStartMinute(nowMin, notBeforeMin) {
    return Math.min(24 * 60 - 1, Math.max(nowMin, notBeforeMin));
  }

  function createScheduleSnapshot(schedule) {
    return schedule.map((block) => ({ ...block }));
  }

  function cancelSchedulePreview(_preview, snapshot, _save) {
    return createScheduleSnapshot(snapshot);
  }

  return {
    markRunningBlock,
    protectedBlocksForReplan,
    unprotectedTasksForReplan,
    busyBlocksForReplan,
    replanStartMinute,
    createScheduleSnapshot,
    cancelSchedulePreview,
  };
});
