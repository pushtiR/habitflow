# Scheduler Safety Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the schedule never move running work, move pinned blocks, place work in the past, or create overlapping blocks.

**Architecture:** Add a narrow scheduler safety boundary in `backend/scheduler.py`. The scheduler will receive protected blocks already approved by the browser, remove their time from free windows, keep them unchanged in the returned schedule, and return only new or still-valid generated blocks. Add real pytest coverage before changing implementation.

**Tech Stack:** Python, FastAPI/Pydantic, pytest, vanilla JavaScript, SQLite

**Spec:** `SPEC.md` sections 3, 4, 6, and 10

## Global Constraints

- A running task is never moved, split, or interrupted.
- Pinned blocks stay where they are.
- Nothing is scheduled in the past.
- No two scheduled blocks overlap.
- Cancelling a manual schedule change leaves the schedule identical.
- Slots cannot cross midnight and use the user's local time.
- Keep task text plain and escaped by the browser.
- Do not change application code before the first test fails for the requested behavior.

## Review Focus

- Running block crosses a free slot boundary: protected block wins and remaining work uses only free time beside it.
- Pinned block overlaps the running block: both protected blocks remain unchanged and no new block is placed between them.
- Slot starts before now: no returned block starts before `nowMin`.
- Two tasks fit in the same slot: no returned blocks overlap, even when priorities differ.
- Cancelling a preview: no schedule state or schedule block is saved or mutated.

---

### Task 1: Add Scheduler Safety Test Setup

**Files:**
- Create: `tests/test_scheduler.py`
- Modify: `backend/scheduler.py` only after the tests fail

**Interfaces:**
- Consumes: `generate_schedule(slots, tasks, now_min, busy, use_ai)`
- Produces: pytest test cases for protected blocks and generated blocks

- [ ] **Step 1: Create the test file and imports**

Create `tests/test_scheduler.py` and import `pytest` and `generate_schedule`.

- [ ] **Step 2: Add the first real-behavior test for running and pinned blocks**

Name the test `test_running_and_pinned_blocks_are_kept_and_not_overlapped`.

Use these inputs:

```text
slots: 09:00-12:00
running: 09:30-10:00
pinned: 11:00-11:30
task: "Study", 60 minutes, High
nowMin: 540
```

Assert:

- The running block and pinned block appear unchanged in the result.
- Their `running` and `pinned` flags are unchanged.
- No newly generated block overlaps 09:30-10:00 or 11:00-11:30.
- No generated block starts before 09:00.

- [ ] **Step 3: Run the test and verify it fails for the missing protected-block behavior**

Run: `python -m pytest tests/test_scheduler.py::test_running_and_pinned_blocks_are_kept_and_not_overlapped -v`

Expected: FAIL because `generate_schedule` does not accept or preserve protected blocks.

- [ ] **Step 4: Implement the smallest protected-block interface**

Add an optional `protected_blocks` argument to `generate_schedule`.

Each protected block has this shape:

```text
id: string
taskId: string
title: string
startMin: integer
endMin: integer
running: boolean
pinned: boolean
done: false
```

- [ ] **Step 5: Run the test and verify it passes**

Run: `python -m pytest tests/test_scheduler.py::test_running_and_pinned_blocks_are_kept_and_not_overlapped -v`

Expected: PASS.

### Task 2: Prevent Scheduling in the Past

**Files:**
- Modify: `backend/scheduler.py`
- Test: `tests/test_scheduler.py`

**Interfaces:**
- Consumes: `slots`, `now_min`
- Produces: free windows whose start is no earlier than `now_min`

- [ ] **Step 1: Add a past-time test**

Name the test `test_schedule_never_starts_before_now`.

Use a 09:00-12:00 slot and `nowMin: 600`.
Use a 30-minute task.
Assert every generated block starts at or after 10:00 and ends no later than 12:00.

- [ ] **Step 2: Run the test and verify it fails or passes based on the current implementation**

Run: `python -m pytest tests/test_scheduler.py::test_schedule_never_starts_before_now -v`

Expected: either FAIL if the scheduler accepts 09:00, or PASS if existing behavior already matches. If it passes, keep it as a characterization test; do not add implementation beyond what prevents past scheduling.

- [ ] **Step 3: Implement only the missing past-time correction**

Update `free_windows` so no free window starts before `now_min`, rounded to the next 5-minute boundary only when `now_min` is not already 0.
Keep the existing slot and busy-window handling.

- [ ] **Step 4: Run the test and verify it passes**

Run: `python -m pytest tests/test_scheduler.py::test_schedule_never_starts_before_now -v`

Expected: PASS.

### Task 3: Prevent Overlaps Across New Blocks

**Files:**
- Modify: `backend/scheduler.py`
- Test: `tests/test_scheduler.py`

**Interfaces:**
- Consumes: free windows, protected blocks, tasks
- Produces: generated blocks that do not overlap one another or protected blocks

- [ ] **Step 1: Add an overlap test**

Name the test `test_generated_blocks_do_not_overlap`.

Use a 09:00-11:00 slot, `nowMin: 540`, and 30-minute High plus 45-minute Low tasks.
Assert no two blocks overlap.

- [ ] **Step 2: Run the test and verify its red or green state**

Run: `python -m pytest tests/test_scheduler.py::test_generated_blocks_do_not_overlap -v`

Expected: PASS only if the result is valid; otherwise FAIL and show the overlapping block pair.

- [ ] **Step 3: Add overlap removal if the test fails**

When scheduling free windows, merge or subtract all protected blocks before allocating tasks. If a split task allocation would overlap protected time, move it to a later usable window instead of overlapping.

- [ ] **Step 4: Run the test and verify it passes**

Run: `python -m pytest tests/test_scheduler.py::test_generated_blocks_do_not_overlap -v`

Expected: PASS.

### Task 4: Add the API Boundary for Protected Blocks

**Files:**
- Modify: `backend/main.py`
- Test: `tests/test_scheduler_api.py`

**Interfaces:**
- Consumes: `POST /api/schedule/generate`
- Produces: protected blocks passed to `generate_schedule`

- [ ] **Step 1: Add Pydantic input for protected blocks**

Add `ProtectedBlockItem` and `protected: list[ProtectedBlockItem] = Field(default_factory=list, max_length=100)` to `ScheduleRequest`.

Keep every protected block field and its bounds clearly defined.

- [ ] **Step 2: Add an API contract test**

Name the test `test_schedule_api_accepts_running_and_pinned_blocks`.

Call the real FastAPI app through a test client.
Use a signed-in or optional-user setup allowed by the existing app.
Assert the response contains both protected blocks unchanged.

- [ ] **Step 3: Run the test and verify it fails first**

Run: `python -m pytest tests/test_scheduler_api.py::test_schedule_api_accepts_running_and_pinned_blocks -v`

Expected: FAIL because the API model does not accept `protected` blocks.

- [ ] **Step 4: Pass protected blocks into the scheduler**

Update `create_schedule` to map `payload.protected` and pass it as `protected_blocks`.

- [ ] **Step 5: Run the API test and verify it passes**

Run: `python -m pytest tests/test_scheduler_api.py::test_schedule_api_accepts_running_and_pinned_blocks -v`

Expected: PASS.

### Task 5: Feed Real Running and Pinned State from the Browser

**Files:**
- Modify: `frontend/app.js`
- Test: add browser-independent state tests if the project test setup supports it

**Interfaces:**
- Consumes: `state.schedule`
- Produces: the `/api/schedule/generate` `protected` array

- [ ] **Step 1: Add block state fields**

When rendering or saving a schedule block, allow `running` and `pinned` boolean fields.
Default both to false.

- [ ] **Step 2: Mark the current running block**

For a block that is currently active, set `running: true`.
A block marked pinned by the user remains `pinned: true`.

- [ ] **Step 3: Send protected blocks when replanning**

In `replan`, add `protected` to the request body from blocks where `running || pinned`.
Do not send completed blocks as protected.

- [ ] **Step 4: Verify the browser request contract**

Run available frontend test tooling or a narrow controlled browser check.
Assert a running block at 09:30-10:00 and pinned block at 11:00-11:30 are sent unchanged.

- [ ] **Step 5: Verify the full scheduler safety suite**

Run: `python -m pytest tests/test_scheduler.py tests/test_scheduler_api.py -v`

Expected: all tests pass with no overlap or past-time failures.

### Task 6: Add Manual Cancel Safely

**Files:**
- Modify: `frontend/app.js`
- Test: browser-independent test or controlled browser test

**Interfaces:**
- Consumes: a schedule snapshot
- Produces: no state mutation on cancel

- [ ] **Step 1: Add cancel behavior test**

Assert cancelling a manual change restores the exact schedule object before the preview began.

- [ ] **Step 2: Verify it fails before implementation**

Run the project's available focused test command.
Expected: FAIL if cancel mutates `state.schedule`.

- [ ] **Step 3: Implement cancel using a snapshot**

Keep preview schedule separate from `state.schedule`.
On cancel, restore only UI preview state and save nothing.

- [ ] **Step 4: Verify cancel behavior**

Assert `state.schedule` is identical before and after cancel and no save request is sent.

## Full-Project Verification

After phase one is complete, run:

```text
python -m pytest -v
git --no-pager diff --stat
git --no-pager diff -- backend/scheduler.py backend/main.py frontend/app.js tests
```

Success means:

- The scheduler test suite passes.
- No overlap or past-time scheduler tests fail.
- Running and pinned blocks remain unchanged.
- Cancelling a preview sends no save.
- No unrelated files were changed.
