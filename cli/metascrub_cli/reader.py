"""Metadata reader: turns the bytes of an image into one normalized MetadataResult
(Python port of web/src/core/reader.js).

Field keys and sources are the same as on the website, so the shared risk rules give the
same result. EXIF is parsed with Pillow after the TIFF guard; IPTC, XMP (with defusedxml),
JPEG comments and PNG text chunks are read here. Input is untrusted: ``read_metadata``
never raises.
"""

from __future__ import annotations

import json
import math
import re
import struct
import warnings
import zlib
from dataclasses import dataclass, field
from fractions import Fraction
from functools import cache
from importlib import resources
from typing import Any

from .filetype import detect_type
from .format import format_date_text, format_gps_time, format_value
from .scan import Block, scan_containers
from .tiffguard import sanitize_tiff
from .walk import Trailer

MAX_TEXT_BYTES = 100_000  # longer text values are cut before decoding
MAX_INFLATED_BYTES = 100_000  # zTXt / compressed iTXt: stop inflating here (zip bombs)
MAX_THUMBNAIL_DATA_BYTES = 256 * 1024
XMP_HEADER = b"http://ns.adobe.com/xap/1.0/\x00"
MAX_XMP_BYTES = 10 * MAX_TEXT_BYTES

EXIF_BLOCK_LABELS = {"APP1:exif", "PNG:eXIf", "WEBP:EXIF"}
TIFF_SOURCES = ("ifd0", "ifd1", "exif", "gps")  # exifr's output order

# exifr removes these: they point at other IFDs, or are vendor blobs (makerNote: false).
SKIPPED_TAGS = {0x8769, 0x8825, 0xA005, 0x927C}
XP_TAGS = {0x9C9B, 0x9C9C, 0x9C9D, 0x9C9E, 0x9C9F}  # Windows "XP" tags, UCS-2 text
USER_COMMENT = 0x9286
EXIF_IFD = 0x8769
GPS_IFD = 0x8825
IFD1 = -1  # PIL.ExifTags.IFD.IFD1

# exifr names these differently from the source tables (see web/src/core/fieldKeys.js).
KEY_MAP = {
    "exif": {"SerialNumber": "BodySerialNumber"},
    "comment": {"COM": "Comment"},
    "iptc": {"Byline": "By-line", "BylineTitle": "By-lineTitle"},
}


@dataclass
class Field:
    """One metadata value, named like on the website."""

    key: str
    raw_key: str
    value: Any
    display: str
    source: str


@dataclass
class GpsPosition:
    latitude: float
    longitude: float
    altitude: float | None


@dataclass
class MetadataResult:
    ok: bool = True
    type: str = "unknown"
    file_size: int = 0
    malformed: bool = False
    error: str | None = None  # 'unsupported' | 'corrupt' | None
    fields: list[Field] = field(default_factory=list)
    gps: GpsPosition | None = None
    has_thumbnail: bool = False
    thumbnail_bytes: int = 0
    thumbnail_data: bytes | None = None
    orientation: int | None = None
    containers: list[str] = field(default_factory=list)
    trailer: Trailer | None = None
    notes: list[str] = field(default_factory=list)


@cache
def _tag_tables() -> dict[str, dict[str, dict[str, Any]]]:
    """exifr's tag names and value texts (exported by web/scripts/export-tag-names.mjs)."""
    text = resources.files("metascrub_cli").joinpath("data", "tag_names.json").read_text("utf-8")
    return json.loads(text)


def canonical_key(source: str, raw_key: str) -> str:
    """Turn a source-specific raw key into the canonical key (port of fieldKeys.js)."""
    mapped = KEY_MAP.get(source, {}).get(raw_key)
    if mapped:
        return mapped
    if source == "xmp":
        return raw_key.split(":", 1)[1] if ":" in raw_key else raw_key
    return raw_key


def make_field(source: str, raw_key: str, value: Any, display: str | None = None) -> Field:
    key = canonical_key(source, raw_key)
    if key == "GPSTimeStamp":
        value = format_gps_time(value) or value
    return Field(
        key, raw_key, value, format_value(value, key) if display is None else display, source
    )


# ---------------------------------------------------------------- EXIF (Pillow)


def _plain(value: Any) -> Any:
    """Pillow values -> plain Python values like exifr's (rationals become floats)."""
    if isinstance(value, (tuple, list)):
        return [_plain(v) for v in value]
    if isinstance(value, (bytes, bytearray)):
        return bytes(value)
    if isinstance(value, (str, int, bool)):
        return value
    numerator = getattr(value, "numerator", None)
    denominator = getattr(value, "denominator", None)
    if numerator is not None and denominator is not None:
        if denominator == 0:
            return math.nan if numerator == 0 else math.copysign(math.inf, numerator)
        return float(Fraction(int(numerator), int(denominator)))
    if isinstance(value, float):
        return value
    return str(value)


def _clean_text(text: str) -> str | None:
    """exifr's string reviver: trailing NULs and spaces removed, empty -> no field."""
    text = text.rstrip("\x00").strip()
    return text or None


def _decode_user_comment(raw: bytes, big_endian: bool) -> str | None:
    prefix, body = raw[:8], raw[8:]
    if prefix.startswith(b"UNICODE"):
        text = body.decode("utf-16-be" if big_endian else "utf-16-le", errors="replace")
    else:
        text = body.decode("latin-1")
    return _clean_text(text)


def _js_string(value: Any) -> str:
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    return str(value)


def _translate(block: str, tag: int, value: Any) -> Any:
    """exifr's translateValues: 6 -> "Rotate 90 CW" for tags with a value table."""
    table = _tag_tables()["values"].get(block, {}).get(str(tag))
    if not table or isinstance(value, (list, bytes)):
        return value
    return table.get(_js_string(value), value)


def _tiff_fields(
    block: str, entries: dict[int, Any], big_endian: bool
) -> list[tuple[int, str, Any]]:
    """(tag, name, value) in tag order, named and translated like exifr."""
    names = _tag_tables()["names"]["ifd0" if block in ("ifd0", "ifd1") else block]
    out: list[tuple[int, str, Any]] = []
    for tag in sorted(t for t in entries if isinstance(t, int)):
        if tag in SKIPPED_TAGS:
            continue
        value = _plain(entries[tag])
        if tag == USER_COMMENT and block == "exif" and isinstance(value, bytes):
            value = _decode_user_comment(value, big_endian)
        elif tag in XP_TAGS and block == "ifd0" and isinstance(value, (bytes, list)):
            raw = bytes(value) if isinstance(value, bytes) else bytes(v & 0xFF for v in value)
            value = _clean_text(raw.decode("utf-16-le", errors="replace"))
        elif isinstance(value, str):
            value = _clean_text(value)
        if value is None:
            continue
        name = names.get(str(tag), f"0x{tag:04x}")
        out.append((tag, name, value))
    return out


@dataclass
class _ExifData:
    fields: list[Field]
    gps: GpsPosition | None
    orientation: int | None
    thumbnail: bytes | None
    thumbnail_size: int


def _gps_position(gps: dict[str, Any]) -> GpsPosition | None:
    def decimal(name: str, ref: str, negative: str) -> float | None:
        value = gps.get(name)
        if not isinstance(value, list) or len(value) != 3:
            return None
        if not all(isinstance(v, (int, float)) for v in value):
            return None
        d, m, s = value
        result = d + m / 60 + s / 3600
        return -result if str(gps.get(ref, "")).upper() == negative else result

    lat = decimal("GPSLatitude", "GPSLatitudeRef", "S")
    lon = decimal("GPSLongitude", "GPSLongitudeRef", "W")
    if lat is None or lon is None or not (math.isfinite(lat) and math.isfinite(lon)):
        return None
    if abs(lat) > 90 or abs(lon) > 180:
        return None
    altitude = None
    alt = gps.get("GPSAltitude")
    if isinstance(alt, (int, float)) and math.isfinite(alt):
        ref = gps.get("GPSAltitudeRef")
        ref_value = ref[0] if isinstance(ref, bytes) and ref else ref
        altitude = -alt if ref_value == 1 else alt
    return GpsPosition(lat, lon, altitude)


def _parse_exif(tiff: bytes, notes: list[str]) -> _ExifData | None:
    """Parse TIFF bytes (already guarded) with Pillow. None if Pillow can't read them."""
    from PIL import Image  # imported lazily: Pillow is slow to import

    exif = Image.Exif()
    try:
        # Pillow reports damaged entries as warnings: keep them as notes, don't print them.
        with warnings.catch_warnings(record=True) as caught:
            warnings.simplefilter("always")
            exif.load(tiff)
            ifds: dict[str, dict[int, Any]] = {"ifd0": dict(exif.items())}
            ifds["ifd1"] = dict(exif.get_ifd(IFD1))
            ifds["exif"] = dict(exif.get_ifd(EXIF_IFD))
            ifds["gps"] = dict(exif.get_ifd(GPS_IFD))
        notes.extend(f"EXIF: {w.message}" for w in caught[:20])
    except Exception as err:  # Pillow raises many kinds of errors on bad input
        notes.append(f"EXIF could not be read: {err}")
        return None

    big_endian = tiff[:2] == b"MM"
    fields: list[Field] = []
    gps_values: dict[str, Any] = {}
    orientation = None
    thumb_offset = thumb_length = None
    for block in TIFF_SOURCES:
        for tag, name, value in _tiff_fields(block, ifds[block], big_endian):
            if block == "ifd0" and tag == 0x0112 and isinstance(value, int):
                orientation = value
            if block == "ifd1" and tag == 0x0201 and isinstance(value, int):
                thumb_offset = value
            if block == "ifd1" and tag == 0x0202 and isinstance(value, int):
                thumb_length = value
            if block == "gps":
                gps_values[name] = value
            fields.append(make_field(block, name, _translate(block, tag, value)))

    thumbnail = None
    thumbnail_size = 0
    if thumb_offset is not None and thumb_length and 0 < thumb_offset < len(tiff):
        data = tiff[thumb_offset : thumb_offset + thumb_length]
        thumbnail_size = len(data)
        thumbnail = data if thumbnail_size <= MAX_THUMBNAIL_DATA_BYTES else None
    if orientation is not None and not 1 <= orientation <= 8:
        orientation = None
    return _ExifData(fields, _gps_position(gps_values), orientation, thumbnail, thumbnail_size)


def _strip_exif_prefix(data: bytes) -> bytes:
    return data[6:] if data.startswith(b"Exif\x00\x00") else data


# ---------------------------------------------------------------- IPTC


def _iptc_records(data: bytes, notes: list[str]) -> bytes | None:
    """The IPTC block (8BIM resource 0x0404) from an APP13 "Photoshop 3.0" payload."""
    pos = len(b"Photoshop 3.0\x00")
    for _ in range(1000):
        if pos + 12 > len(data) or data[pos : pos + 4] != b"8BIM":
            return None
        resource = struct.unpack_from(">H", data, pos + 4)[0]
        name_length = data[pos + 6]
        name_size = name_length + 1 + ((name_length + 1) & 1)  # Pascal string, padded even
        size_at = pos + 6 + name_size
        if size_at + 4 > len(data):
            notes.append("IPTC block is cut off")
            return None
        size = struct.unpack_from(">I", data, size_at)[0]
        start = size_at + 4
        if start + size > len(data):
            notes.append("IPTC resource runs past the end of the block")
            return None
        if resource == 0x0404:
            return data[start : start + size]
        pos = start + size + (size & 1)
    return None


def _iptc_fields(data: bytes, notes: list[str]) -> list[Field]:
    records = _iptc_records(data, notes)
    if records is None:
        return []
    names = _tag_tables()["names"]["iptc"]
    values: dict[str, Any] = {}
    order: list[tuple[str, int]] = []
    pos = 0
    for _ in range(10_000):
        if pos + 5 > len(records) or records[pos] != 0x1C:
            break
        record, dataset = records[pos + 1], records[pos + 2]
        length = struct.unpack_from(">H", records, pos + 3)[0]
        if length & 0x8000:  # extended length: not used for text datasets
            notes.append("IPTC dataset with an extended length was skipped")
            break
        raw = records[pos + 5 : pos + 5 + length]
        pos += 5 + length
        if record != 2 or dataset not in range(256):
            continue
        name = names.get(str(dataset))
        if not name:
            continue
        text = _clean_text(raw[:MAX_TEXT_BYTES].decode("utf-8", errors="replace"))
        if text is None:
            continue
        if name in values:  # repeated datasets (Keywords) become a list
            existing = values[name]
            values[name] = (existing if isinstance(existing, list) else [existing]) + [text]
        else:
            values[name] = text
            order.append((name, dataset))
    return [make_field("iptc", n, _translate("iptc", tag, values[n])) for n, tag in order]


# ---------------------------------------------------------------- XMP

RDF = "http://www.w3.org/1999/02/22-rdf-syntax-ns#"
XML_NS = "http://www.w3.org/XML/1998/namespace"
_XMLNS = re.compile(rb'xmlns:([A-Za-z_][\w.-]*)\s*=\s*["\']([^"\']*)["\']')


def _split(tag: str) -> tuple[str, str]:
    if tag.startswith("{"):
        uri, _, local = tag[1:].partition("}")
        return uri, local
    return "", tag


def _xmp_value(element: Any, depth: int = 0) -> Any:
    """An XMP property as exifr shows it: text, a list for rdf:Seq/Bag/Alt (a single item
    is unwrapped), or a dict for structures (attributes and child properties)."""
    if depth > 20:
        return None
    children = list(element)
    if len(children) == 1 and _split(children[0].tag) in (
        (RDF, "Seq"),
        (RDF, "Bag"),
        (RDF, "Alt"),
    ):
        items = [_xmp_value(li, depth + 1) for li in children[0] if _split(li.tag) == (RDF, "li")]
        items = [i for i in items if i is not None]
        if not items:
            return None
        return items[0] if len(items) == 1 else items
    attributes: dict[str, Any] = {}
    for name, value in element.attrib.items():
        uri, local = _split(name)
        if uri == XML_NS or (uri == RDF and local in ("about", "resource")):
            continue
        attributes[local] = value
    for child in children:
        if _split(child.tag) == (RDF, "Description"):
            nested = _xmp_value(child, depth + 1)
            if isinstance(nested, dict):
                attributes.update(nested)
            continue
        value = _xmp_value(child, depth + 1)
        if value is not None:
            attributes[_split(child.tag)[1]] = value
    if attributes:
        return attributes
    text = (element.text or "").strip()
    return text or None


def _xmp_fields(data: bytes, notes: list[str], label: str) -> list[Field]:
    """Parse an XMP packet with defusedxml (no entity expansion, no external entities)."""
    from defusedxml import ElementTree as SafeET
    from defusedxml.common import DefusedXmlException

    data = data[:MAX_XMP_BYTES]
    # Parse from the first tag (so a DOCTYPE in front is seen, and refused, by defusedxml)
    # up to the end of the XMP document (the padding after it is not XML).
    start = data.find(b"<")
    end_tag = b"</x:xmpmeta>" if b"<x:xmpmeta" in data else b"</rdf:RDF>"
    end = data.rfind(end_tag)
    if start == -1 or end == -1:
        notes.append(f"{label} block holds no XMP document")
        return []
    xml = data[start : end + len(end_tag)]
    prefixes = {uri.decode("utf-8", "replace"): p.decode() for p, uri in _XMLNS.findall(xml)}
    try:
        root = SafeET.fromstring(xml, forbid_dtd=True)
    except DefusedXmlException as err:
        notes.append(f"{label} block was not read: unsafe XML ({type(err).__name__})")
        return []
    except Exception as err:
        notes.append(f"{label} block could not be read: {err}")
        return []

    fields: list[Field] = []
    for description in root.iter(f"{{{RDF}}}Description"):
        for name, value in description.attrib.items():
            uri, local = _split(name)
            if uri in (RDF, XML_NS, ""):
                continue
            fields.append(make_field("xmp", f"{prefixes.get(uri, 'xmp')}:{local}", value))
        for child in description:
            uri, local = _split(child.tag)
            if uri == RDF:
                continue
            value = _xmp_value(child)
            if value is not None:
                fields.append(make_field("xmp", f"{prefixes.get(uri, 'xmp')}:{local}", value))
    return fields


# ---------------------------------------------------------------- text blocks


def _comment_field(data: bytes) -> Field:
    text = data[:MAX_TEXT_BYTES].decode("utf-8", errors="replace").rstrip("\x00")
    return make_field("comment", "COM", text, format_value(text, "Comment"))


def _inflate(data: bytes, notes: list[str], keyword: str) -> str | None:
    """zlib-decompress at most MAX_INFLATED_BYTES (a tiny chunk can inflate to gigabytes).

    Like the website's DecompressionStream: damaged or incomplete data, or bytes after the
    end of the stream, count as "can't be decompressed" (None).
    """
    try:
        inflater = zlib.decompressobj()
        out = inflater.decompress(data, MAX_INFLATED_BYTES)
    except zlib.error:
        out = None
    capped = out is not None and len(out) >= MAX_INFLATED_BYTES and not inflater.eof
    if out is None or (not capped and (not inflater.eof or inflater.unused_data)):
        notes.append(f'PNG text chunk "{keyword}" could not be decompressed')
        return None
    if capped:
        notes.append(f'PNG text chunk "{keyword}" is longer than {MAX_INFLATED_BYTES} bytes; cut')
    return out.decode("latin-1")


def _png_text_field(ctype: str, data: bytes, notes: list[str]) -> Field | None:
    """tEXt: keyword NUL text (Latin-1); zTXt: keyword NUL method zlib-text;
    iTXt: keyword NUL flag method language NUL translated NUL text (UTF-8)."""
    nul = data.find(b"\x00")
    if nul < 1 or nul > 79:
        notes.append(f"PNG {ctype} chunk has no valid keyword")
        return None
    keyword = data[:nul].decode("latin-1")
    if ctype == "tEXt":
        return make_field(
            "png-text", keyword, data[nul + 1 : nul + 1 + MAX_TEXT_BYTES].decode("latin-1")
        )
    if ctype == "zTXt":
        text = _inflate(data[nul + 2 :], notes, keyword)
        if text is None:
            return make_field("png-text", keyword, None, "compressed text chunk")
        return make_field("png-text", keyword, text)
    compressed = nul + 1 < len(data) and data[nul + 1] == 1
    lang_end = data.find(b"\x00", nul + 3)
    trans_end = -1 if lang_end == -1 else data.find(b"\x00", lang_end + 1)
    if trans_end == -1:
        notes.append(f'PNG iTXt chunk "{keyword}" is cut off')
        return None
    body = data[trans_end + 1 :]
    if compressed:
        inflated = _inflate(body, notes, keyword)
        if inflated is None:
            return make_field("png-text", keyword, None, "compressed text chunk")
        body = inflated.encode("latin-1")
    text = body[:MAX_TEXT_BYTES].decode("utf-8", errors="replace")
    return make_field("png-text", keyword, text)


def _png_time_field(data: bytes) -> Field | None:
    if len(data) != 7:
        return None
    year = (data[0] << 8) | data[1]
    iso = f"{year}-{data[2]:02d}-{data[3]:02d}T{data[4]:02d}:{data[5]:02d}:{data[6]:02d}"
    return make_field("png-time", "tIME", iso, format_date_text(iso))


def _jfif_fields(data: bytes) -> list[Field]:
    if not data.startswith(b"JFIF\x00") or len(data) < 14:
        return []
    values = [
        ("JFIFVersion", (data[5] << 8) | data[6]),
        ("ResolutionUnit", data[7]),
        ("XResolution", (data[8] << 8) | data[9]),
        ("YResolution", (data[10] << 8) | data[11]),
        ("ThumbnailWidth", data[12]),
        ("ThumbnailHeight", data[13]),
    ]
    return [make_field("jfif", k, v) for k, v in values]


def _ihdr_fields(data: bytes) -> list[Field]:
    if len(data) < 13:
        return []
    width, height = struct.unpack_from(">II", data, 0)
    values = [
        ("ImageWidth", width),
        ("ImageHeight", height),
        ("BitDepth", data[8]),
        ("ColorType", data[9]),
        ("Compression", data[10]),
        ("Filter", data[11]),
        ("Interlace", data[12]),
    ]
    return [make_field("ihdr", k, v) for k, v in values]


# ---------------------------------------------------------------- main


def _block_data(data: bytes, block: Block) -> bytes:
    return data[block.data_offset : block.data_offset + block.data_length]


_EMBEDDED_TIFF = re.compile(rb"Exif\x00\x00(?=II\*\x00|MM\x00\*)")


def _exif_tiff(data: bytes, ftype: str, exif_block: Block | None) -> bytes | None:
    """The TIFF bytes holding the EXIF data, or None."""
    if ftype == "tiff":
        return data
    if exif_block is not None:
        return _strip_exif_prefix(_block_data(data, exif_block))
    if ftype in ("heic", "avif"):
        # HEIF stores EXIF as an item: [4-byte offset]"Exif\0\0"[TIFF]. Without a full
        # box parser, look for the prefix followed by a TIFF header.
        match = _EMBEDDED_TIFF.search(data, 0, min(len(data), 16 * 1024 * 1024))
        if match:
            return data[match.end() :]
    return None


def _read_into(data: bytes, ftype: str, result: MetadataResult) -> None:
    notes = result.notes
    scan = scan_containers(data, ftype)
    result.containers = scan.containers
    result.trailer = scan.trailer
    result.malformed = scan.malformed
    notes.extend(scan.notes)

    blocks = scan.blocks
    exif_block = next((b for b in blocks if b.label in EXIF_BLOCK_LABELS), None)

    for block in blocks:
        if block.label == "APP0":
            result.fields.extend(_jfif_fields(_block_data(data, block)))
            break
    if ftype == "png" and len(data) >= 33 and data[12:16] == b"IHDR":
        result.fields.extend(_ihdr_fields(data[16:29]))

    tiff = _exif_tiff(data, ftype, exif_block)
    if tiff is not None:
        guarded = bytearray(tiff)
        problems = sanitize_tiff(guarded)
        if problems:
            result.malformed = True
            notes.extend(f"Damaged EXIF: {p} (skipped)" for p in problems)
        exif = _parse_exif(bytes(guarded), notes)
        if exif is None:
            result.malformed = True
        else:
            result.fields.extend(exif.fields)
            result.gps = exif.gps
            result.orientation = exif.orientation
            result.thumbnail_bytes = exif.thumbnail_size
            result.thumbnail_data = exif.thumbnail

    for block in blocks:
        if block.label == "APP13:iptc":
            result.fields.extend(_iptc_fields(_block_data(data, block), notes))
            break

    xmp_block = next((b for b in blocks if b.label in ("APP1:xmp", "WEBP:XMP ")), None)
    if xmp_block is not None:
        xmp = _block_data(data, xmp_block)
        if xmp_block.label == "APP1:xmp":
            xmp = xmp[len(XMP_HEADER) :]
        result.fields.extend(_xmp_fields(xmp, notes, xmp_block.label))
    elif ftype in ("heic", "avif", "tiff"):
        start = data.find(b"<x:xmpmeta")
        if start != -1:
            result.fields.extend(_xmp_fields(data[start:], notes, "embedded XMP"))

    for block in blocks:
        body = _block_data(data, block)
        found: Field | None = None
        if block.label == "COM":
            found = _comment_field(body)
        elif block.label in ("PNG:tEXt", "PNG:zTXt", "PNG:iTXt"):
            found = _png_text_field(block.label[4:], body, notes)
        elif block.label == "PNG:tIME":
            found = _png_time_field(body)
        if found is not None:
            result.fields.append(found)

    result.has_thumbnail = result.thumbnail_bytes > 0


def read_metadata(data: bytes) -> MetadataResult:
    """Read all metadata from an image. Never raises."""
    data = bytes(data)
    ftype = detect_type(data)
    result = MetadataResult(type=ftype, file_size=len(data))
    if ftype == "unknown":
        result.ok = False
        result.error = "unsupported"
        return result
    try:
        _read_into(data, ftype, result)
    except Exception as err:  # last line of defence: bad input must never crash
        result.malformed = True
        result.notes.append(f"Reader error: {err}")
    if result.malformed and not result.fields and result.gps is None:
        result.ok = False
        result.error = "corrupt"
    return result
