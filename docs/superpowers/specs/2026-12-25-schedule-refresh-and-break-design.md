# Schedule Refresh and Break Design

## Intent

Make the timeline refresh when a task is added, make time left after finishing usable, and give the user a five-minute break before the next task.

## Goals

- Adding a task through the detailed task form replans immediately when free-time slots exist.
- Marking a block Done records its actual completion minute and triggers a new plan.
- A completed block occupies time only through its actual completion, not through its old planned end.
- The next generated work begins no earlier than five minutes after Done. The scheduler may align it to its existing five-minute time grid.
- Keep each task marked One sitting, and every task of 45 minutes or less, in a single block.
- Existing completed blocks without an actual completion minute must not reserve future time during replanning.

## Non-goals

- Adding task deadlines or changing task priority rules.
- Building manual block editing, Undo, or a full actual-time history workflow.
- Changing how task durations are estimated.

## Approaches

1. **Fix the current browser-to-scheduler flow (chosen):** trigger replanning after detailed task entry, store actual completion time, and build the five-minute rest into the next schedule request. Reuse the current API and scheduler.
2. **Redesign scheduling around completion events:** move completion, break, and task selection rules into a broader scheduler redesign. This is more centralized but touches more code and is not needed to fix the reported behavior.

Approach 1 was chosen because it fixes the observed behavior with a small change and keeps the existing scheduler.

## Constraints and decisions

- Follow `SPEC.md` scheduling rules: keep running and pinned blocks unchanged, avoid past times and overlaps, and retain the existing one-sitting behavior.
- Keep the planned end for history, but use the actual completion minute for availability and the completed block's displayed end.
- Do not reserve a break by changing the saved free-time slots; apply it only to the new schedule calculation.
- The browser calls the existing scheduling API after task entry and completion. The scheduler continues choosing tasks in its current order, starting no earlier than the break boundary.

## Left to the builder

- Add focused tests for task-form replanning, using only the actual occupied portion of completed blocks, and beginning new work after the five-minute break.
- Preserve compatibility with saved schedule blocks that do not yet have a completion timestamp.
- Verify that the displayed completed block and the newly generated timeline do not overlap.
