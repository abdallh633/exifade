"""Generate MetaScrub's test images with known, FAKE metadata.

Run from the repo root:

    python fixtures/generate_fixtures.py

It deletes and recreates ``fixtures/images/``, writes every test file, writes the
answer key ``fixtures/expected.json`` and prints a summary table.

All metadata is fake. The GPS position is the Eiffel Tower, a public landmark.
The output is deterministic for a given Pillow version (fixed random seed, no
timestamps), so running the script twice gives byte-identical files.
"""

from __future__ import annotations

import io
import json
import random
import shutil
import struct
from pathlib import Path

import piexif
from PIL import Image, ImageCms, ImageDraw, ImageFont
from PIL.PngImagePlugin import PngInfo

FIXTURES_DIR = Path(__file__).resolve().parent
IMAGES_DIR = FIXTURES_DIR / "images"
EXPECTED_PATH = FIXTURES_DIR / "expected.json"

WIDTH, HEIGHT = 320, 240
JPEG_QUALITY = 85
TRAILER = b"SECRET-TRAILER-DATA"

# Eiffel Tower. Both values are exact in degrees/minutes/hundredths of a second,
# so reading them back gives the same 4 decimals:
#   48.8584 = 48° 51' 30.24"   and   2.2945 = 2° 17' 40.20"
GPS_LAT = 48.8584
GPS_LON = 2.2945

FAKE_NAME = "Test User"

# --------------------------------------------------------------------------------------
# Byte-format helpers (JPEG segments, IPTC, XMP)
# --------------------------------------------------------------------------------------
#
# A JPEG file is a list of segments:
#
#   FF D8                         SOI (start of image), no length
#   FF xx LL LL <data...>         a segment: 2-byte marker, then a 2-byte big-endian
#                                 length that counts itself (2) + the data
#   ...
#   FF DA LL LL <header> <scan>   SOS (start of scan), then the compressed pixels
#   FF D9                         EOI (end of image)
#
# APP0 (FF E0) holds JFIF, APP1 (FF E1) holds EXIF or XMP, APP2 (FF E2) holds the ICC
# profile, APP13 (FF ED) holds Photoshop/IPTC data and COM (FF FE) is a text comment.

SOI = b"\xff\xd8"
EOI = b"\xff\xd9"
APP0, APP1, APP2, APP13, COM = 0xFFE0, 0xFFE1, 0xFFE2, 0xFFED, 0xFFFE


def insert_jpeg_segment(jpeg: bytes, marker: int, payload: bytes) -> bytes:
    """Insert a segment right after APP0 (or right after SOI if there is no APP0).

    ``marker`` is the full two-byte marker, e.g. ``0xFFE1`` for APP1.
    """
    if not jpeg.startswith(SOI):
        raise ValueError("not a JPEG (missing SOI)")
    if not 0xFF01 <= marker <= 0xFFFE:
        raise ValueError(f"bad marker {marker:#06x}")
    length = len(payload) + 2  # the length field counts its own 2 bytes
    if length > 0xFFFF:
        raise ValueError("segment payload too large for a 16-bit length")
    segment = struct.pack(">HH", marker, length) + payload

    pos = 2  # just after SOI
    if jpeg[2:4] == b"\xff\xe0":
        (app0_length,) = struct.unpack(">H", jpeg[4:6])
        pos = 4 + app0_length  # marker (2) + length-counted bytes
    return jpeg[:pos] + segment + jpeg[pos:]


def build_iptc_app13(records: dict[int, str]) -> bytes:
    """Build an APP13 payload holding IPTC-IIM "record 2" datasets.

    Layout:
      "Photoshop 3.0\\0"
      "8BIM" | resource id 0x0404 (IPTC) | empty Pascal name (00 00) | 4-byte size | data
      (data is padded to an even length)

    Each IPTC dataset is: 0x1C | record number (2) | dataset number | 2-byte length | value.
    Datasets used here: 80 By-line, 90 City, 101 Country.
    """
    iptc = b""
    for dataset, value in records.items():
        raw = value.encode("utf-8")
        iptc += struct.pack(">BBBH", 0x1C, 2, dataset, len(raw)) + raw
    resource = b"8BIM" + struct.pack(">H", 0x0404) + b"\x00\x00" + struct.pack(">I", len(iptc))
    resource += iptc
    if len(iptc) % 2:
        resource += b"\x00"
    return b"Photoshop 3.0\x00" + resource


def build_xmp_packet(xml: str) -> bytes:
    """Wrap an ``<x:xmpmeta>`` document in ``<?xpacket?>`` processing instructions."""
    packet = (
        '<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?>\n'
        + xml.strip()
        + '\n<?xpacket end="w"?>'
    )
    return packet.encode("utf-8")


def build_xmp_app1(xml: str) -> bytes:
    """Build an APP1 payload for XMP: the namespace string + NUL, then the XMP packet."""
    return b"http://ns.adobe.com/xap/1.0/\x00" + build_xmp_packet(xml)


XMP_XML = """
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about=""
    xmlns:xmp="http://ns.adobe.com/xap/1.0/"
    xmlns:dc="http://purl.org/dc/elements/1.1/"
    xmlns:xmpMM="http://ns.adobe.com/xap/1.0/mm/"
    xmlns:stEvt="http://ns.adobe.com/xap/1.0/sType/ResourceEvent#"
    xmp:CreatorTool="FakeEditor 2.0">
   <dc:creator>
    <rdf:Seq>
     <rdf:li>Test User</rdf:li>
    </rdf:Seq>
   </dc:creator>
   <xmpMM:History>
    <rdf:Seq>
     <rdf:li rdf:parseType="Resource"
       stEvt:action="saved"
       stEvt:when="2024-05-01T14:40:00"
       stEvt:softwareAgent="FakeEditor 2.0"
       stEvt:changed="/"/>
    </rdf:Seq>
   </xmpMM:History>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
"""

# --------------------------------------------------------------------------------------
# Inspecting bytes (used to build expected.json from the real files)
# --------------------------------------------------------------------------------------
#
# PNG:  8-byte signature, then chunks  [4-byte length][4-byte type][data][4-byte CRC]
# WebP: "RIFF" [4-byte little-endian size] "WEBP", then chunks
#       [FourCC][4-byte little-endian size][data][1 pad byte if size is odd]

PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
PNG_IMAGE_CHUNKS = {b"IHDR", b"PLTE", b"IDAT", b"IEND"}
WEBP_IMAGE_CHUNKS = {b"VP8 ", b"VP8L", b"VP8X", b"ALPH", b"ANIM", b"ANMF"}


def detect_type(data: bytes) -> str:
    """Return the real file type from its magic bytes: jpeg, png, webp or unknown."""
    if data.startswith(b"\xff\xd8\xff"):
        return "jpeg"
    if data.startswith(PNG_SIGNATURE):
        return "png"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    return "unknown"


def _jpeg_segments(data: bytes) -> list[tuple[int, int, int]]:
    """List (marker, data_start, data_end) for each header segment before SOS."""
    segments = []
    pos = 2
    while pos + 4 <= len(data):
        if data[pos] != 0xFF:
            raise ValueError(f"expected a marker at offset {pos}")
        marker = (data[pos] << 8) | data[pos + 1]
        (length,) = struct.unpack(">H", data[pos + 2 : pos + 4])
        end = pos + 2 + length
        if length < 2 or end > len(data):
            raise ValueError(f"segment {marker:#06x} at {pos} runs past the end")
        segments.append((marker, pos + 4, end))
        if marker == 0xFFDA:  # SOS: compressed data follows
            break
        pos = end
    return segments


def _jpeg_label(marker: int, payload: bytes) -> str:
    n = marker - APP0
    if marker == COM:
        return "COM"
    if marker == APP1 and payload.startswith(b"Exif\x00\x00"):
        return "APP1:exif"
    if marker == APP1 and payload.startswith(b"http://ns.adobe.com/xap/1.0/\x00"):
        return "APP1:xmp"
    if marker == APP2 and payload.startswith(b"ICC_PROFILE\x00"):
        return "APP2:icc"
    if marker == APP13 and payload.startswith(b"Photoshop 3.0\x00"):
        return "APP13:iptc"
    return f"APP{n}"


def list_containers(data: bytes) -> list[str]:
    """List the metadata containers in a JPEG, PNG or WebP file, in file order."""
    kind = detect_type(data)
    found: list[str] = []
    if kind == "jpeg":
        for marker, start, end in _jpeg_segments(data):
            if APP0 <= marker <= 0xFFEF or marker == COM:
                found.append(_jpeg_label(marker, data[start:end]))
    elif kind == "png":
        pos = 8
        while pos + 8 <= len(data):
            (length,) = struct.unpack(">I", data[pos : pos + 4])
            ctype = data[pos + 4 : pos + 8]
            if ctype not in PNG_IMAGE_CHUNKS:
                found.append("PNG:" + ctype.decode("latin-1"))
            pos += 12 + length
            if ctype == b"IEND":
                break
    elif kind == "webp":
        pos = 12
        while pos + 8 <= len(data):
            fourcc = data[pos : pos + 4]
            (size,) = struct.unpack("<I", data[pos + 4 : pos + 8])
            if fourcc not in WEBP_IMAGE_CHUNKS:
                found.append("WEBP:" + fourcc.decode("latin-1"))
            pos += 8 + size + (size & 1)
    return found


def has_trailer(data: bytes) -> bool:
    """True if there are bytes after the image's logical end (JPEG EOI / PNG IEND)."""
    kind = detect_type(data)
    if kind == "jpeg":
        sos_data_start = _jpeg_segments(data)[-1][2]
        # Inside compressed scan data a real 0xFF byte is always followed by 0x00 or a
        # restart marker (D0-D7), so the first FF D9 after SOS is the true EOI.
        eoi = data.find(EOI, sos_data_start)
        return eoi != -1 and eoi + 2 < len(data)
    if kind == "png":
        iend = data.find(b"IEND")
        return iend != -1 and iend + 8 < len(data)  # "IEND" + 4-byte CRC
    return False


# --------------------------------------------------------------------------------------
# Drawing
# --------------------------------------------------------------------------------------


def _font(size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    return ImageFont.load_default(size=size)


def draw_test_image(width: int = WIDTH, height: int = HEIGHT) -> Image.Image:
    """Gradient background + a few seeded random shapes + the text "MetaScrub test"."""
    img = Image.new("RGB", (width, height))
    pixels = [
        (
            int(40 + 160 * x / width),
            int(90 + 100 * y / height),
            200 - int(80 * x / width),
        )
        for y in range(height)
        for x in range(width)
    ]
    img.putdata(pixels)
    draw = ImageDraw.Draw(img)
    for _ in range(6):
        x0 = random.randint(0, width - 60)
        y0 = random.randint(0, height - 60)
        x1 = x0 + random.randint(20, 60)
        y1 = y0 + random.randint(20, 60)
        colour = tuple(random.randint(0, 255) for _ in range(3))
        if random.random() < 0.5:
            draw.ellipse((x0, y0, x1, y1), fill=colour, outline="white")
        else:
            draw.rectangle((x0, y0, x1, y1), fill=colour, outline="white")
    draw.text(
        (width // 2, height - 30),
        "MetaScrub test",
        fill="white",
        anchor="mm",
        font=_font(22),
    )
    return img


def draw_thumbnail() -> Image.Image:
    """An 80x60 thumbnail that is visibly different: it carries a red "UNCROPPED" label."""
    thumb = draw_test_image().resize((80, 60), Image.Resampling.LANCZOS)
    draw = ImageDraw.Draw(thumb)
    draw.rectangle((0, 20, 79, 40), fill="white")
    draw.text((40, 30), "UNCROPPED", fill="red", anchor="mm", font=_font(11))
    return thumb


def draw_orientation_image() -> Image.Image:
    """An upright arrow with "TOP", rotated 90° counter-clockwise for storage.

    A viewer that applies EXIF Orientation 6 rotates it 90° clockwise, so it shows
    upright again. A viewer that ignores the tag shows the arrow pointing left.
    """
    img = draw_test_image()
    draw = ImageDraw.Draw(img)
    cx = WIDTH // 2
    draw.polygon([(cx, 30), (cx - 40, 90), (cx + 40, 90)], fill="black")
    draw.rectangle((cx - 15, 90, cx + 15, 170), fill="black")
    draw.text((cx, 190), "TOP", fill="black", anchor="mm", font=_font(28))
    return img.rotate(90, expand=True)  # positive angle = counter-clockwise


# --------------------------------------------------------------------------------------
# Encoding helpers
# --------------------------------------------------------------------------------------


def to_dms(value: float) -> tuple[tuple[int, int], tuple[int, int], tuple[int, int]]:
    """Convert decimal degrees to EXIF degrees/minutes/seconds rationals (1/100 s)."""
    value = abs(value)
    degrees = int(value)
    minutes_full = (value - degrees) * 60
    minutes = int(minutes_full)
    hundredths = round((minutes_full - minutes) * 60 * 100)
    return ((degrees, 1), (minutes, 1), (hundredths, 100))


def gps_ifd(full: bool = False) -> dict[int, object]:
    """GPS IFD with lat/lon (+ altitude and timestamps when ``full``)."""
    ifd: dict[int, object] = {
        piexif.GPSIFD.GPSVersionID: (2, 3, 0, 0),
        piexif.GPSIFD.GPSLatitudeRef: "N",
        piexif.GPSIFD.GPSLatitude: to_dms(GPS_LAT),
        piexif.GPSIFD.GPSLongitudeRef: "E",
        piexif.GPSIFD.GPSLongitude: to_dms(GPS_LON),
    }
    if full:
        ifd[piexif.GPSIFD.GPSAltitudeRef] = 0  # above sea level
        ifd[piexif.GPSIFD.GPSAltitude] = (35, 1)
        ifd[piexif.GPSIFD.GPSTimeStamp] = ((12, 1), (32, 1), (10, 1))
        ifd[piexif.GPSIFD.GPSDateStamp] = "2024:05:01"
    return ifd


def exif_bytes(
    zeroth: dict | None = None,
    exif: dict | None = None,
    gps: dict | None = None,
    thumbnail: bytes | None = None,
) -> bytes:
    """Build an EXIF block with piexif (starts with b"Exif\\0\\0")."""
    data: dict[str, object] = {
        "0th": zeroth or {},
        "Exif": exif or {},
        "GPS": gps or {},
        "1st": {},
        "thumbnail": None,
    }
    if thumbnail is not None:
        data["1st"] = {
            piexif.ImageIFD.Compression: 6,  # 6 = JPEG thumbnail
            piexif.ImageIFD.XResolution: (72, 1),
            piexif.ImageIFD.YResolution: (72, 1),
            piexif.ImageIFD.ResolutionUnit: 2,
        }
        data["thumbnail"] = thumbnail
    return piexif.dump(data)


def srgb_icc_profile() -> bytes:
    """An sRGB ICC profile with a fixed creation date.

    LittleCMS stamps the current time into header bytes 24-35 (six big-endian
    uint16: year, month, day, hour, minute, second), which would make the fixture
    change on every run. The profile ID (bytes 84-99, an MD5 over the profile) is
    left all-zero by LittleCMS, meaning "not computed", so patching the date keeps
    the profile valid.
    """
    profile = bytearray(ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB")).tobytes())
    if any(profile[84:100]):
        raise RuntimeError("ICC profile ID is set; patching the date would invalidate it")
    profile[24:36] = struct.pack(">6H", 2024, 5, 1, 0, 0, 0)
    return bytes(profile)


def encode(img: Image.Image, fmt: str, **params: object) -> bytes:
    """Encode an image to bytes in memory."""
    buf = io.BytesIO()
    if fmt == "JPEG":
        params.setdefault("quality", JPEG_QUALITY)
    img.save(buf, fmt, **params)
    return buf.getvalue()


# --------------------------------------------------------------------------------------
# The fixtures
# --------------------------------------------------------------------------------------


def build_fixtures() -> dict[str, tuple[bytes, dict]]:
    """Create every fixture. Returns {file name: (bytes, declared facts)}.

    The declared facts are what we deliberately put in each file. ``main`` adds the
    facts read from the bytes (type, containers, trailer) to make expected.json.
    """
    random.seed(1337)
    base = draw_test_image()
    out: dict[str, tuple[bytes, dict]] = {}

    def add(name: str, data: bytes, **facts: object) -> None:
        out[name] = (data, facts)

    gps_point = {"lat": GPS_LAT, "lon": GPS_LON}

    # clean.jpg: only APP0/JFIF
    clean_jpg = encode(base, "JPEG")
    add("clean.jpg", clean_jpg, notes="No metadata at all (only APP0/JFIF)")

    # gps_full.jpg: everything, plus an embedded thumbnail that differs from the image
    thumb_jpg = encode(draw_thumbnail(), "JPEG", quality=80)
    gps_full_fields = {
        "Make": "FakeCam",
        "Model": "X100",
        "Software": "FakeEditor 2.0",
        "DateTimeOriginal": "2024:05:01 14:32:10",
        "Artist": FAKE_NAME,
        "Copyright": FAKE_NAME,
        "BodySerialNumber": "SN-TEST-0001",
        "LensSerialNumber": "LS-TEST-0002",
        "ImageUniqueID": "0123456789abcdef0123456789abcdef",
        "GPSAltitude": 35,
        "GPSDateStamp": "2024:05:01",
        "GPSTimeStamp": "12:32:10",
    }
    gps_full_exif = exif_bytes(
        zeroth={
            piexif.ImageIFD.Make: "FakeCam",
            piexif.ImageIFD.Model: "X100",
            piexif.ImageIFD.Software: "FakeEditor 2.0",
            piexif.ImageIFD.Artist: FAKE_NAME,
            piexif.ImageIFD.Copyright: FAKE_NAME,
        },
        exif={
            piexif.ExifIFD.DateTimeOriginal: "2024:05:01 14:32:10",
            piexif.ExifIFD.BodySerialNumber: "SN-TEST-0001",
            piexif.ExifIFD.LensSerialNumber: "LS-TEST-0002",
            piexif.ExifIFD.ImageUniqueID: "0123456789abcdef0123456789abcdef",
        },
        gps=gps_ifd(full=True),
        thumbnail=thumb_jpg,
    )
    gps_full = encode(base, "JPEG", exif=gps_full_exif)
    add(
        "gps_full.jpg",
        gps_full,
        hasGps=True,
        gps=gps_point,
        fields=gps_full_fields,
        hasThumbnail=True,
        notes="Full EXIF + GPS (Eiffel Tower) + serials + embedded 'UNCROPPED' thumbnail",
    )

    # gps_only.jpg
    gps_only = encode(base, "JPEG", exif=exif_bytes(gps=gps_ifd()))
    add(
        "gps_only.jpg",
        gps_only,
        hasGps=True,
        gps=gps_point,
        notes="Only GPS lat/lon + refs",
    )

    # device_only.jpg
    device_fields = {"Make": "FakeCam", "Model": "X100", "Software": "FakeEditor 2.0"}
    device_only = encode(
        base,
        "JPEG",
        exif=exif_bytes(
            zeroth={
                piexif.ImageIFD.Make: "FakeCam",
                piexif.ImageIFD.Model: "X100",
                piexif.ImageIFD.Software: "FakeEditor 2.0",
            }
        ),
    )
    add(
        "device_only.jpg",
        device_only,
        fields=device_fields,
        notes="Only Make, Model, Software",
    )

    # orientation_6.jpg
    orientation = encode(
        draw_orientation_image(),
        "JPEG",
        exif=exif_bytes(zeroth={piexif.ImageIFD.Orientation: 6}, gps=gps_ifd()),
    )
    add(
        "orientation_6.jpg",
        orientation,
        hasGps=True,
        gps=gps_point,
        orientation=6,
        notes="Pixels stored rotated 90° CCW + Orientation=6 + GPS; arrow must point up",
    )

    # with_xmp.jpg
    add(
        "with_xmp.jpg",
        insert_jpeg_segment(clean_jpg, APP1, build_xmp_app1(XMP_XML)),
        fields={"CreatorTool": "FakeEditor 2.0", "creator": FAKE_NAME},
        notes="Only an APP1 XMP packet (CreatorTool, dc:creator, xmpMM:History); no EXIF",
    )

    # with_iptc.jpg
    add(
        "with_iptc.jpg",
        insert_jpeg_segment(
            clean_jpg,
            APP13,
            build_iptc_app13({80: FAKE_NAME, 90: "Paris", 101: "France"}),
        ),
        fields={"By-line": FAKE_NAME, "City": "Paris", "Country": "France"},
        notes="Only an APP13 IPTC block (By-line, City, Country)",
    )

    # with_comment.jpg
    add(
        "with_comment.jpg",
        insert_jpeg_segment(clean_jpg, COM, b"secret comment"),
        fields={"Comment": "secret comment"},
        notes="Only a COM segment",
    )

    # with_icc.jpg
    srgb = srgb_icc_profile()
    add(
        "with_icc.jpg",
        encode(base, "JPEG", icc_profile=srgb, exif=exif_bytes(gps=gps_ifd())),
        hasGps=True,
        gps=gps_point,
        notes="sRGB ICC profile in APP2 (must be KEPT) + GPS (must be removed)",
    )

    # jpeg_trailer.jpg
    add(
        "jpeg_trailer.jpg",
        gps_only + TRAILER,
        hasGps=True,
        gps=gps_point,
        notes="gps_only.jpg + extra bytes after EOI",
    )

    # PNGs
    clean_png = encode(base, "PNG")
    add("clean.png", clean_png, notes="No metadata chunks")

    info = PngInfo()
    info.add_text("Author", FAKE_NAME)
    info.add_itxt("Comment", "private note")
    # tIME: year (2 bytes, big-endian), month, day, hour, minute, second
    info.add(b"tIME", struct.pack(">HBBBBB", 2024, 5, 1, 14, 32, 10))
    add(
        "text_chunks.png",
        encode(base, "PNG", pnginfo=info, exif=exif_bytes(gps=gps_ifd())),
        hasGps=True,
        gps=gps_point,
        fields={
            "Author": FAKE_NAME,
            "Comment": "private note",
            "tIME": "2024-05-01T14:32:10",
        },
        notes="tEXt Author, iTXt Comment, tIME, eXIf with GPS",
    )
    add(
        "png_trailer.png",
        clean_png + TRAILER,
        notes="clean.png + extra bytes after IEND",
    )

    # ztxt.png: compressed text. zTXt is keyword NUL method zlib-data; a compressed iTXt
    # has its compression flag set to 1. Readers must inflate them to see the text.
    ztxt_info = PngInfo()
    ztxt_info.add_text("Comment", "compressed secret", zip=True)
    ztxt_info.add_itxt("Author", FAKE_NAME, zip=True)
    add(
        "ztxt.png",
        encode(base, "PNG", pnginfo=ztxt_info),
        fields={"Comment": "compressed secret", "Author": FAKE_NAME},
        notes="zTXt Comment and compressed iTXt Author (both zlib)",
    )

    # WebPs
    add(
        "exif.webp",
        encode(
            base,
            "WEBP",
            exif=exif_bytes(
                zeroth={piexif.ImageIFD.Make: "FakeCam", piexif.ImageIFD.Model: "X100"},
                gps=gps_ifd(),
            ),
            xmp=build_xmp_packet(XMP_XML),
        ),
        hasGps=True,
        gps=gps_point,
        fields={"Make": "FakeCam", "Model": "X100", "CreatorTool": "FakeEditor 2.0"},
        notes="WebP with EXIF (GPS, Make, Model) and XMP chunks",
    )
    add("clean.webp", encode(base, "WEBP"), notes="WebP with no metadata")

    # Broken / tricky files
    half = gps_full[: len(gps_full) // 2]
    add(
        "truncated.jpg",
        half,
        valid=False,
        hasGps=True,
        gps=gps_point,
        fields={"Make": "FakeCam", "Model": "X100"},
        hasThumbnail=True,
        notes="First half of gps_full.jpg: headers (incl. EXIF) intact, image data cut off",
    )
    add(
        "garbage.jpg",
        random.randbytes(2048),
        valid=False,
        notes="2048 seeded random bytes named .jpg",
    )
    add(
        "bad_length.jpg",
        SOI + b"\xff\xe1" + struct.pack(">H", 0xFFF0) + b"Exif\x00\x00" + b"\x00" * 14,
        valid=False,
        notes="APP1 length 0xFFF0 points far past the end of the 26-byte file",
    )
    add(
        "png_as_jpg.jpg",
        clean_png,
        notes="The bytes of clean.png with a .jpg name (magic-byte detection test)",
    )
    add(
        "not_image.txt",
        b"This is not an image.\n",
        valid=False,
        notes="Plain text file",
    )
    return out


def describe(name: str, data: bytes, facts: dict) -> dict:
    """Turn declared facts + facts read from the bytes into one expected.json entry."""
    kind = detect_type(data)
    valid = facts.get("valid", True)
    # truncated.jpg is invalid, but its header segments are complete (only the scan
    # data is cut off), so its containers and trailer can still be read safely.
    parseable = valid or name == "truncated.jpg"
    containers = list_containers(data) if parseable else []
    trailer = has_trailer(data) if parseable else False
    return {
        "type": kind,
        "valid": valid,
        "hasGps": facts.get("hasGps", False),
        "gps": facts.get("gps"),
        "fields": facts.get("fields", {}),
        "hasThumbnail": facts.get("hasThumbnail", False),
        "orientation": facts.get("orientation"),
        "containers": containers,
        "trailer": trailer,
        "notes": facts["notes"],
    }


# --------------------------------------------------------------------------------------
# Summary (read back with Pillow / piexif, independent of what we declared)
# --------------------------------------------------------------------------------------


def _dms_to_float(dms: tuple) -> float:
    # Pillow gives IFDRational objects (float() works); piexif gives (num, den) tuples.
    d, m, s = (float(v[0]) / float(v[1]) if isinstance(v, tuple) else float(v) for v in dms)
    return d + m / 60 + s / 3600


# Keys Pillow puts in ``img.info`` that describe encoding, not privacy-relevant metadata.
NOT_METADATA_INFO_KEYS = {
    "exif",  # reported through getexif() instead
    "dpi",
    "jfif",
    "jfif_version",
    "jfif_unit",
    "jfif_density",
    "progressive",
    "progression",
    "adobe",
    "adobe_transform",
    "background",
    "duration",
    "loop",
    "timestamp",
}


def read_back(path: Path) -> str:
    """Short human description of the metadata Pillow/piexif can actually read."""
    data = path.read_bytes()
    kind = detect_type(data)
    if kind == "unknown":
        return "not an image"
    try:
        with Image.open(path) as img:
            img.load()
            exif = img.getexif()
            info_keys = sorted(k for k in img.info if k not in NOT_METADATA_INFO_KEYS)
    except (OSError, ValueError, SyntaxError) as exc:  # broken fixtures are meant to fail
        return f"unreadable ({type(exc).__name__})"

    parts = []
    if 0x010F in exif or 0x0110 in exif:
        parts.append(f"{exif.get(0x010F, '')} {exif.get(0x0110, '')}".strip())
    if 0x0112 in exif:
        parts.append(f"orientation={exif[0x0112]}")
    gps = exif.get_ifd(0x8825)
    if 2 in gps and 4 in gps:
        parts.append(f"GPS {_dms_to_float(gps[2]):.4f},{_dms_to_float(gps[4]):.4f}")
    if kind == "jpeg" and data.find(b"Exif\x00\x00") != -1 and piexif.load(data).get("thumbnail"):
        parts.append("thumbnail")
    parts.extend(info_keys)
    return ", ".join(parts) or "-"


def main() -> None:
    """Regenerate fixtures/images/ and fixtures/expected.json, then print a summary."""
    fixtures = build_fixtures()

    if IMAGES_DIR.exists():
        shutil.rmtree(IMAGES_DIR)
    IMAGES_DIR.mkdir(parents=True)

    expected = {}
    for name, (data, facts) in fixtures.items():
        (IMAGES_DIR / name).write_bytes(data)
        expected[name] = describe(name, data, facts)

    EXPECTED_PATH.write_text(
        json.dumps(expected, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
        newline="\n",
    )

    total = 0
    print(f"{'File':<20} {'Size':>8}  {'Type':<8} Metadata (read back with Pillow/piexif)")
    print("-" * 100)
    for name in fixtures:
        path = IMAGES_DIR / name
        size = path.stat().st_size
        total += size
        print(f"{name:<20} {size:>8}  {expected[name]['type']:<8} {read_back(path)}")
    print("-" * 100)
    print(f"{len(fixtures)} files, {total} bytes total -> {IMAGES_DIR}")
    print(f"Answer key -> {EXPECTED_PATH}")


if __name__ == "__main__":
    main()
