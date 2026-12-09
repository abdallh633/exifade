"""TIFF/EXIF structure guard (port of web/src/core/tiff.js).

A damaged file can claim an EXIF entry with billions of values, which makes metadata
libraries loop for a very long time. ``sanitize_tiff`` walks the IFDs with bounds checks
and zeroes the count of any entry that can't fit, so the rest can be parsed quickly.
"""

from __future__ import annotations

import struct

TYPE_SIZES = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8, 4]
IFD_POINTERS = {0x8769: "Exif IFD", 0x8825: "GPS IFD", 0xA005: "Interop IFD"}
MAX_IFDS = 16
MAX_ENTRIES = 10_000


def sanitize_tiff(buf: bytearray, start: int = 0, end: int | None = None) -> list[str]:
    """Check the TIFF structure in ``buf[start:end]`` and fix impossible entries in place.

    Returns the problems found and fixed (empty = the structure looks fine).
    """
    if end is None:
        end = len(buf)
    length = end - start
    if start < 0 or end > len(buf) or length < 8:
        return ["TIFF block is too short"]
    order = buf[start : start + 2]
    if order not in (b"II", b"MM"):
        return ["TIFF block has no valid byte-order mark"]
    e = "<" if order == b"II" else ">"

    def u16(o: int) -> int:
        return struct.unpack_from(e + "H", buf, start + o)[0]

    def u32(o: int) -> int:
        return struct.unpack_from(e + "I", buf, start + o)[0]

    def set16(o: int, v: int) -> None:
        struct.pack_into(e + "H", buf, start + o, v)

    def set32(o: int, v: int) -> None:
        struct.pack_into(e + "I", buf, start + o, v)

    if u16(2) != 42:
        return ["TIFF block has no valid header"]

    problems: list[str] = []
    queue: list[tuple[int, str]] = [(u32(4), "IFD0")]
    visited: set[int] = set()
    entries_seen = 0

    while queue and len(visited) < MAX_IFDS:
        offset, name = queue.pop(0)
        if offset == 0 or offset in visited:
            continue
        visited.add(offset)
        if offset + 2 > length:
            problems.append(f"{name} offset {offset} is outside the EXIF block")
            continue

        count = u16(offset)
        max_count = (length - offset - 2) // 12
        entries = min(count, max_count)
        if count > max_count:
            problems.append(f"{name} claims {count} entries but only {max_count} fit")
            set16(offset, entries)

        i = 0
        while i < entries and entries_seen < MAX_ENTRIES:
            entry = offset + 2 + i * 12
            tag = u16(entry)
            ttype = u16(entry + 2)
            value_count = u32(entry + 4)
            unit = TYPE_SIZES[ttype] if ttype < len(TYPE_SIZES) else 0
            tag_hex = f"0x{tag:04x}"
            i += 1
            entries_seen += 1

            if unit == 0:
                problems.append(f"{name} tag {tag_hex} has unknown type {ttype}")
                set32(entry + 4, 0)
                continue

            pointer = IFD_POINTERS.get(tag)
            if pointer:
                if value_count != 1 or unit != 4:
                    problems.append(
                        f"{name} pointer {tag_hex} has type {ttype} and count {value_count}"
                    )
                    set16(entry + 2, 4)
                    set32(entry + 4, 1)
                queue.append((u32(entry + 8), pointer))
                continue

            size = unit * value_count
            if size > 4 and u32(entry + 8) + size > length:
                problems.append(
                    f"{name} tag {tag_hex} claims {value_count} values past the end of the block"
                )
                set32(entry + 4, 0)

        if name == "IFD0" and offset + 2 + entries * 12 + 4 <= length:
            queue.append((u32(offset + 2 + entries * 12), "IFD1"))

    if entries_seen >= MAX_ENTRIES:
        problems.append(f"Stopped after {MAX_ENTRIES} TIFF entries")
    return problems
