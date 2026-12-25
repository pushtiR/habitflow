import sys
from pathlib import Path

from fastapi.testclient import TestClient


ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

import main  # noqa: E402


client = TestClient(main.app)


def test_schedule_api_accepts_running_and_pinned_blocks():
    running = {
        "id": "running-block",
        "taskId": "low-task",
        "title": "Read chapter",
        "startMin": 570,
        "endMin": 600,
        "duration": 30,
        "start": "09:30",
        "end": "10:00",
        "priority": "Low",
        "slotLabel": "Morning",
        "partIndex": 1,
        "totalParts": 1,
        "splitStrategy": "No split.",
        "tackleGuide": "Read the chapter.",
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

    response = client.post(
        "/api/schedule/generate",
        headers={"X-Requested-With": "HabitFlow"},
        json={
            "slots": [{"id": "slot-1", "start": "09:00", "end": "12:00", "label": "Morning"}],
            "tasks": [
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
            "busy": [],
            "nowMin": 540,
            "protected": [running, pinned],
        },
    )

    assert response.status_code == 200
    blocks = response.json()["blocks"]
    protected = [block for block in blocks if block.get("running") or block.get("pinned")]
    assert {block["id"]: block for block in protected} == {
        "running-block": running,
        "pinned-block": pinned,
    }


def test_schedule_api_rejects_invalid_protected_blocks():
    response = client.post(
        "/api/schedule/generate",
        headers={"X-Requested-With": "HabitFlow"},
        json={
            "slots": [],
            "tasks": [],
            "busy": [],
            "nowMin": 540,
            "protected": [
                {
                    "id": "invalid-block",
                    "taskId": "task-1",
                    "title": "Invalid",
                    "startMin": 600,
                    "endMin": 590,
                    "running": False,
                    "pinned": False,
                    "done": False,
                }
            ],
        },
    )

    assert response.status_code == 422
