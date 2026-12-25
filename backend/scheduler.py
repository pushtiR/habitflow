import json
import os
import secrets

PRIORITY_WEIGHT = {"High": 3, "Med": 2, "Low": 1}
WHOLE_TASK_MIN = 45  # tasks this short are never split
MIN_PIECE_MIN = 20  # longer tasks are not cut into pieces smaller than this
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite").strip()


def time_to_minutes(hhmm: str) -> int:
    h, m = map(int, hhmm.split(":"))
    return h * 60 + m


def minutes_to_time(total_min: int) -> str:
    h = (total_min // 60) % 24
    m = total_min % 60
    return f"{h:02d}:{m:02d}"


def build_local_guidance(task: dict, part_idx: int, total_parts: int, part_min: int) -> dict:
    if total_parts == 1:
        return {
            "splitStrategy": "Fits completely inside one free slot — no splitting needed.",
            "tackleGuide": (
                f"Spend 5 min defining done-criteria for \"{task['title']}\", "
                f"work uninterrupted for {max(5, part_min - 10)} min, and use 5 min to wrap up."
            ),
        }

    if part_idx == 1:
        phase = "Part 1 (Outline & Setup): Gather references, list sub-steps, and sketch the skeleton."
    elif part_idx == total_parts:
        phase = "Final Part (Finish & Review): Tie remaining pieces together, check edge cases, and wrap up."
    else:
        phase = f"Part {part_idx} (Core Build): Pick up from your previous checkpoint and finish the next chunk."

    return {
        "splitStrategy": (
            f"Split {task['duration']} min into {total_parts} focused blocks across separate free slots "
            "to keep momentum steady."
        ),
        "tackleGuide": f"{phase} ({part_min} min block — leave a 2-minute handoff note when done.)",
    }


async def enrich_with_gemini(blocks: list[dict]) -> list[dict]:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key or not blocks:
        return blocks

    payload_blocks = [
        {
            "id": b["id"],
            "title": b["title"][:120],
            "part": f"{b['partIndex']} of {b['totalParts']}" if b["totalParts"] > 1 else "Single block",
            "minutes": b["duration"],
        }
        for b in blocks
    ]

    prompt = (
        "You are a concise, practical planning coach. For each scheduled work block below, "
        'return a JSON array of objects with keys "id", "splitStrategy", and "tackleGuide" '
        "(plain text only, no HTML, each under 28 words).\n"
        f"Blocks: {json.dumps(payload_blocks)}"
    )

    url = f"https://generativelanguage.googleapis.com/v1beta/models/{GEMINI_MODEL}:generateContent"
    headers = {"x-goog-api-key": api_key, "Content-Type": "application/json"}
    body = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {"responseMimeType": "application/json"},
    }

    try:
        import httpx  # only needed when AI tips are enabled

        async with httpx.AsyncClient(timeout=6.0) as client:
            res = await client.post(url, headers=headers, json=body)
            res.raise_for_status()
            text = res.json()["candidates"][0]["content"]["parts"][0]["text"]
            parsed = json.loads(text)
            if not isinstance(parsed, list):
                return blocks

            ai_map = {
                str(item["id"]): item
                for item in parsed
                if isinstance(item, dict) and "id" in item
            }

            for b in blocks:
                ai = ai_map.get(b["id"])
                if ai:
                    if isinstance(ai.get("splitStrategy"), str) and ai["splitStrategy"].strip():
                        b["splitStrategy"] = ai["splitStrategy"].strip()[:280]
                    if isinstance(ai.get("tackleGuide"), str) and ai["tackleGuide"].strip():
                        b["tackleGuide"] = ai["tackleGuide"].strip()[:280]
    except Exception:
        pass  # Fall back cleanly to local guidance

    return blocks


def free_windows(slots: list[dict], busy: list[dict], now_min: int) -> list[dict]:
    """Time still usable today: after now, minus finished blocks, with overlapping slots counted once."""
    taken = [(b["startMin"], b["endMin"]) for b in busy]
    start_from = (now_min + 4) // 5 * 5 if now_min else 0
    windows = []

    for slot in sorted(slots, key=lambda s: time_to_minutes(s["start"])):
        start = max(time_to_minutes(slot["start"]), start_from)
        end = time_to_minutes(slot["end"])
        for t_start, t_end in sorted(taken):
            if t_end <= start or t_start >= end:
                continue
            if t_start > start:
                windows.append({"cursor": start, "end": t_start, "label": slot.get("label", "")})
            start = max(start, t_end)
        if end > start:
            windows.append({"cursor": start, "end": end, "label": slot.get("label", "")})
        if end > time_to_minutes(slot["start"]):
            taken.append((time_to_minutes(slot["start"]), end))

    return sorted(windows, key=lambda w: w["cursor"])


async def generate_schedule(
    slots: list[dict],
    tasks: list[dict],
    now_min: int = 0,
    busy: list[dict] | None = None,
    use_ai: bool = True,
    protected_blocks: list[dict] | None = None,
) -> dict:
    protected_blocks = protected_blocks or []
    protected_task_ids = {
        str(block["taskId"])
        for block in protected_blocks
        if (block.get("running") or block.get("pinned")) and block.get("taskId")
    }
    busy_windows = list(busy or [])
    busy_windows.extend(
        {"startMin": block["startMin"], "endMin": block["endMin"]}
        for block in protected_blocks
        if block.get("running") or block.get("pinned")
    )
    windows = free_windows(slots, busy_windows, now_min)
    plan_id = secrets.token_hex(3)

    # Postponed tasks go last, then by priority, then shortest first.
    sorted_tasks = sorted(
        (task for task in tasks if str(task.get("id", "")) not in protected_task_ids),
        key=lambda t: (
            t.get("notBefore", 0) > now_min,
            -PRIORITY_WEIGHT.get(t.get("priority", "Med"), 1),
            int(t["duration"]),
        ),
    )

    allocations = []
    unscheduled = []

    for task in sorted_tasks:
        remaining_task = int(task["duration"])
        not_before = task.get("notBefore", 0)
        parts = []
        index = 0
        whole = task.get("noSplit", False) or remaining_task <= WHOLE_TASK_MIN

        while remaining_task > 0 and index < len(windows):
            window = windows[index]
            start_m = max(window["cursor"], not_before)
            available = window["end"] - start_m
            needed = remaining_task if whole else min(MIN_PIECE_MIN, remaining_task)
            if available < needed:
                index += 1
                continue

            alloc = min(remaining_task, available)
            # Do not leave a tiny tail for later.
            if 0 < remaining_task - alloc < MIN_PIECE_MIN and alloc >= 2 * MIN_PIECE_MIN:
                alloc = remaining_task - MIN_PIECE_MIN
            end_m = start_m + alloc
            parts.append(
                {
                    "id": f"{task['id']}-{start_m}-{plan_id}",
                    "taskId": task["id"],
                    "title": task["title"],
                    "priority": task.get("priority", "Med"),
                    "linkedHabitId": task.get("linkedHabitId", ""),
                    "slotLabel": window.get("label") or "Free Slot",
                    "startMin": start_m,
                    "endMin": end_m,
                    "start": minutes_to_time(start_m),
                    "end": minutes_to_time(end_m),
                    "duration": alloc,
                    "done": False,
                    "running": False,
                    "pinned": False,
                }
            )
            # Keep the gap before a postponed task usable by later tasks.
            if start_m > window["cursor"]:
                windows.insert(index, {**window, "end": start_m})
                index += 1
            windows[index]["cursor"] = end_m
            remaining_task -= alloc
            index += 1

        total_parts = len(parts)
        for idx, part in enumerate(parts, start=1):
            guidance = build_local_guidance(task, idx, total_parts, part["duration"])
            allocations.append({**part, "partIndex": idx, "totalParts": total_parts, **guidance})

        if remaining_task > 0:
            unscheduled.append({"title": task["title"], "remainingMin": remaining_task})

    allocations.sort(key=lambda b: b["startMin"])
    if use_ai:
        allocations = await enrich_with_gemini(allocations)

    protected = [
        dict(block)
        for block in protected_blocks
        if block.get("running") or block.get("pinned")
    ]
    result_blocks = protected + allocations
    result_blocks.sort(key=lambda b: b["startMin"])
    return {"blocks": result_blocks, "unscheduled": unscheduled}