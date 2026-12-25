import asyncio

from backend.scheduler import generate_schedule


def test_running_and_pinned_blocks_are_kept_and_not_overlapped():
    running = {
        "id": "running-block",
        "taskId": "low-task",
        "title": "Read chapter",
        "startMin": 570,
        "endMin": 600,
        "running": True,
        "pinned": False,
        "done": False,
    }
    pinned = {
        "id": "pinned-block",
        "taskId": "",
        "title": "Class",
        "startMin": 660,
        "endMin": 690,
        "running": False,
        "pinned": True,
        "done": False,
    }

    result = asyncio.run(
        generate_schedule(
            slots=[{"id": "slot-1", "start": "09:00", "end": "12:00", "label": "Morning"}],
            tasks=[
                {
                    "id": "study-task",
                    "title": "Study",
                    "duration": 60,
                    "notBefore": 0,
                    "noSplit": False,
                    "priority": "High",
                    "linkedHabitId": "",
                }
            ],
            now_min=540,
            busy=[],
            use_ai=False,
            protected_blocks=[running, pinned],
        )
    )

    protected = [block for block in result["blocks"] if block["running"] or block["pinned"]]
    assert {block["id"]: block for block in protected} == {
        "running-block": running,
        "pinned-block": pinned,
    }

    generated = [block for block in result["blocks"] if not block["running"] and not block["pinned"]]
    for block in generated:
        assert block["startMin"] >= 540
        assert block["endMin"] <= 720
        assert not (
            block["startMin"] < running["endMin"]
            and block["endMin"] > running["startMin"]
        )
        assert not (
            block["startMin"] < pinned["endMin"]
            and block["endMin"] > pinned["startMin"]
        )


def test_schedule_never_starts_before_now():
    result = asyncio.run(
        generate_schedule(
            slots=[{"id": "slot-1", "start": "09:00", "end": "12:00", "label": "Morning"}],
            tasks=[
                {
                    "id": "task-1",
                    "title": "Study",
                    "duration": 30,
                    "notBefore": 0,
                    "noSplit": False,
                    "priority": "Med",
                    "linkedHabitId": "",
                }
            ],
            now_min=600,
            busy=[],
            use_ai=False,
        )
    )

    assert result["blocks"]
    assert all(block["startMin"] >= 600 for block in result["blocks"])
    assert all(block["endMin"] <= 720 for block in result["blocks"])


def test_generated_blocks_do_not_overlap():
    result = asyncio.run(
        generate_schedule(
            slots=[{"id": "slot-1", "start": "09:00", "end": "11:00", "label": "Morning"}],
            tasks=[
                {
                    "id": "task-high",
                    "title": "High task",
                    "duration": 30,
                    "notBefore": 0,
                    "noSplit": False,
                    "priority": "High",
                    "linkedHabitId": "",
                },
                {
                    "id": "task-low",
                    "title": "Low task",
                    "duration": 45,
                    "notBefore": 0,
                    "noSplit": False,
                    "priority": "Low",
                    "linkedHabitId": "",
                },
            ],
            now_min=540,
            busy=[],
            use_ai=False,
        )
    )

    blocks = result["blocks"]
    for index, block in enumerate(blocks):
        for other in blocks[index + 1 :]:
            assert not (
                block["startMin"] < other["endMin"]
                and block["endMin"] > other["startMin"]
            )


def test_running_task_is_not_scheduled_again():
    running = {
        "id": "running-block",
        "taskId": "running-task",
        "title": "Running work",
        "startMin": 570,
        "endMin": 600,
        "running": True,
        "pinned": False,
        "done": False,
    }

    result = asyncio.run(
        generate_schedule(
            slots=[{"id": "slot-1", "start": "09:00", "end": "12:00", "label": "Morning"}],
            tasks=[
                {
                    "id": "running-task",
                    "title": "Running work",
                    "duration": 60,
                    "notBefore": 0,
                    "noSplit": False,
                    "priority": "High",
                    "linkedHabitId": "",
                }
            ],
            now_min=540,
            busy=[],
            use_ai=False,
            protected_blocks=[running],
        )
    )

    assert all(block["taskId"] != "running-task" or block["id"] == "running-block" for block in result["blocks"])


def test_running_block_can_cross_a_slot_boundary_without_overlap():
    running = {
        "id": "running-block",
        "taskId": "running-task",
        "title": "Running work",
        "startMin": 585,
        "endMin": 615,
        "running": True,
        "pinned": False,
        "done": False,
    }

    result = asyncio.run(
        generate_schedule(
            slots=[
                {"id": "slot-1", "start": "09:00", "end": "10:00", "label": "Morning"},
                {"id": "slot-2", "start": "10:00", "end": "11:30", "label": "Late morning"},
            ],
            tasks=[
                {
                    "id": "free-task",
                    "title": "Free work",
                    "duration": 30,
                    "notBefore": 0,
                    "noSplit": False,
                    "priority": "Med",
                    "linkedHabitId": "",
                }
            ],
            now_min=540,
            busy=[],
            use_ai=False,
            protected_blocks=[running],
        )
    )

    generated = [block for block in result["blocks"] if block["id"] != "running-block"]
    for block in generated:
        assert not (
            block["startMin"] < running["endMin"]
            and block["endMin"] > running["startMin"]
        )
