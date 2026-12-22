import json
import os
import httpx

PRIORITY_WEIGHT = {"High": 3, "Med": 2, "Low": 1}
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
        async with httpx.AsyncClient(timeout=15.0) as client:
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


async def generate_schedule(slots: list[dict], tasks: list[dict]) -> dict:
    sorted_slots = []
    for s in slots:
        start_m = time_to_minutes(s["start"])
        end_m = time_to_minutes(s["end"])
        if end_m > start_m:
            sorted_slots.append(
                {
                    **s,
                    "startMin": start_m,
                    "endMin": end_m,
                    "cursor": start_m,
                    "remaining": end_m - start_m,
                }
            )
    sorted_slots.sort(key=lambda x: x["startMin"])

    sorted_tasks = sorted(
        tasks,
        key=lambda t: (-PRIORITY_WEIGHT.get(t.get("priority", "Med"), 1), int(t["duration"])),
    )

    allocations = []
    unscheduled = []

    for task in sorted_tasks:
        remaining_task = int(task["duration"])
        parts = []

        for slot in sorted_slots:
            if remaining_task <= 0:
                break
            if slot["remaining"] < 10:
                continue

            alloc = min(remaining_task, slot["remaining"])
            start_m = slot["cursor"]
            end_m = start_m + alloc

            parts.append(
                {
                    "id": f"{task['id']}-p{len(parts) + 1}",
                    "taskId": task["id"],
                    "title": task["title"],
                    "priority": task.get("priority", "Med"),
                    "linkedHabitId": task.get("linkedHabitId", ""),
                    "slotLabel": slot.get("label") or "Free Slot",
                    "startMin": start_m,
                    "endMin": end_m,
                    "start": minutes_to_time(start_m),
                    "end": minutes_to_time(end_m),
                    "duration": alloc,
                    "done": False,
                }
            )
            slot["cursor"] = end_m
            slot["remaining"] -= alloc
            remaining_task -= alloc

        total_parts = len(parts)
        for idx, part in enumerate(parts, start=1):
            guidance = build_local_guidance(task, idx, total_parts, part["duration"])
            allocations.append(
                {
                    **part,
                    "partIndex": idx,
                    "totalParts": total_parts,
                    "splitStrategy": guidance["splitStrategy"],
                    "tackleGuide": guidance["tackleGuide"],
                }
            )

        if remaining_task > 0:
            unscheduled.append({"title": task["title"], "remainingMin": remaining_task})

    allocations.sort(key=lambda b: b["startMin"])
    enriched = await enrich_with_gemini(allocations)
    return {"blocks": enriched, "unscheduled": unscheduled}
