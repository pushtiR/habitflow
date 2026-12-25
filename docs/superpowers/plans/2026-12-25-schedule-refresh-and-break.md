# Schedule Refresh and Break Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Refresh the schedule when a task is added or finished, use only time actually spent by a completed block, and wait at least five minutes before scheduling new work.

**Architecture:** Keep the existing browser-to-scheduler API. Store the actual completion minute on completed schedule blocks, use it when calculating busy time and displaying the block, and pass a minimum planning minute after the rest break through the existing `nowMin` request field.

**Tech Stack:** Browser JavaScript, the existing Python scheduler, Node.js built-in test runner, pytest.

**Spec:** `SPEC.md`, sections 3–5 and 10; `docs/superpowers/specs/2026-12-25-schedule-refresh-and-break-design.md`

## Global Constraints

- “Reschedule when: a task is added, edited, finished, delayed or deleted; a slot changes; the user taps "I'm behind"; the app is reopened.”
- “A running task is never moved, split or interrupted.”
- “Pinned blocks (placed by the user) stay where they are.”
- “Time already past is never used.”
- “Never split a task of 45 minutes or less, or one marked "one sitting".”
- Preserve the existing saved-slot data and existing blocks that do not have a completion timestamp.

## Review Focus

- A saved completed block with no `completedAtMin` must not reserve time during replanning; cover in the busy-block tests in Task 1.
- A completion before or after its planned end must free/use the correct interval and display the actual finish minute; cover in the busy-block tests and browser check in Task 1.
- Scheduling after a completion must respect the five-minute minimum even when the clock minute is not on the scheduler's five-minute grid; inspect the scheduling request and resulting timeline in Task 1.
- A rest boundary that crosses midnight must not send an invalid `nowMin` above `1439`; cover with the boundary test in Task 1.
- Adding a task must refresh an already-populated schedule without moving its running or pinned blocks; cover with the detailed-form browser regression check in Task 1.
- Existing one-sitting and short-task behavior must remain intact; cover with the existing scheduler test suite in Task 1.

---

### Task 1: Refresh the schedule using actual completion time

**Files:**
- Modify: `frontend/app.js` — detailed task submission, completion handling, replan request, and displayed completed-block end.
- Modify: `frontend/schedule-protection.js` — convert completed blocks into busy intervals using actual completion minutes.
- Test: `tests/test_frontend_scheduler_state.js` — actual and legacy completion interval behavior.
- Existing regression suite: `tests/test_scheduler.py` — preserve scheduling and protected-block behavior.

**Interfaces:**
- `completedAtMin`: optional local minute-of-day number stored on a completed schedule block. Keep `endMin` as the planned end for existing history data.
- `busyBlocksForReplan(schedule, nowMin)`: return busy intervals only for completed blocks with a valid `completedAtMin`, using `startMin` through `completedAtMin`; omit empty intervals and legacy completed blocks with no completion minute.
- `replanStartMinute(nowMin, notBeforeMin)`: return `Math.min(1439, Math.max(nowMin, notBeforeMin))` so the existing API receives a valid minute-of-day.
- `replan({ silent = false, notBeforeMin = 0 } = {})`: use `replanStartMinute(nowMinutes(), notBeforeMin)` for the API's `nowMin`.

- [ ] **Step 1: Reproduce the current behavior in the browser before changing code.**
  - Submit a task through the detailed task form while a schedule already exists; confirm no fresh schedule request is made.
  - Mark a current task Done; confirm the saved block has no actual completion minute and no new plan observes a five-minute rest boundary.

- [ ] **Step 2: Add failing completed-interval tests** in `tests/test_frontend_scheduler_state.js`.
  - Assert a completed block from minute `570` with `completedAtMin: 585` blocks only `{ startMin: 570, endMin: 585 }`.
  - Assert a completed block from minute `570` with planned end `600` and `completedAtMin: 605` blocks through minute `605`.
  - Assert a legacy completed block without `completedAtMin` produces no busy interval.
  - Assert a completion at or before `startMin` produces no non-positive busy interval.
  - Assert a five-minute rest boundary past midnight is capped at minute `1439`.
- [ ] **Step 3: Run the frontend state tests and confirm the new assertions fail** because completed blocks currently reserve their planned interval.

  Run: `node --test tests/test_frontend_scheduler_state.js`
  Expected: the new completion-interval assertions fail; existing unrelated assertions continue to pass.

- [ ] **Step 4: Implement actual completion intervals** in `frontend/schedule-protection.js` using the `busyBlocksForReplan` interface above.
- [ ] **Step 5: Run the frontend state tests and confirm the interval tests pass.**

  Run: `node --test tests/test_frontend_scheduler_state.js`
  Expected: all tests pass, including the actual-time and legacy-block cases.

- [ ] **Step 6: Update `frontend/app.js`**:
  - After saving and rendering a task submitted through the detailed form, call `replan()` instead of `planIfEmpty()`.
  - When a block is marked Done, store `completedAtMin` from the current local minute; when it is marked not done, clear that value.
  - On completion, call `replan({ notBeforeMin: completedAtMin + 5 })`. Keep the actual `nowMinutes()` value for recording completion; compute the request's planning minute with `replanStartMinute` so it stays within today's `0`–`1439` API range.
  - Keep `endMin` unchanged and display `completedAtMin` as the end of a newly completed block; retain the planned end for older completed blocks with no timestamp.
- [ ] **Step 7: Verify the task form and completion flows in the browser.**
  - Add a detailed-form task while a schedule already exists; confirm the new task is considered and running/pinned blocks remain unchanged.
  - Mark a current task Done at a minute that is not divisible by five; confirm its displayed end is the current minute, the scheduling request uses a `nowMin` at least five minutes later, and the next generated block starts at or after that boundary (or the next five-minute grid point).
  - Confirm a task that fits in one sitting can occupy the remaining free window and that the timeline has no overlap.
- [ ] **Step 8: Run the focused regression suites.**

  Run: `node --test tests/test_frontend_scheduler_state.js; python -m pytest tests/test_scheduler.py tests/test_scheduler_api.py -q`
  Expected: both commands exit successfully with all selected tests passing.

