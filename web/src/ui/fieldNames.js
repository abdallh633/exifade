/**
 * Friendly names for metadata keys, for people who don't know EXIF.
 * Keys are the reader's canonical keys (see core/fieldKeys.js); lookup ignores case.
 */

/** @type {Readonly<Record<string, string>>} */
export const FRIENDLY_NAMES = Object.freeze({
  // Location
  GPSLatitude: 'Latitude',
  GPSLongitude: 'Longitude',
  GPSLatitudeRef: 'Latitude direction',
  GPSLongitudeRef: 'Longitude direction',
  GPSAltitude: 'Altitude',
  GPSAltitudeRef: 'Altitude reference',
  GPSTimeStamp: 'GPS time (UTC)',
  GPSDateStamp: 'GPS date (UTC)',
  GPSImgDirection: 'Camera direction',
  GPSImgDirectionRef: 'Camera direction reference',
  GPSSpeed: 'Speed',
  GPSHPositioningError: 'GPS accuracy',
  GPSProcessingMethod: 'GPS method',
  GPSAreaInformation: 'GPS area',
  GPSDestBearing: 'Bearing to subject',
  GPSTrack: 'Direction of travel',
  City: 'City',
  'Sub-location': 'Place',
  'Province-State': 'State / province',
  'Country-PrimaryLocationName': 'Country',
  // Device
  Make: 'Camera maker',
  Model: 'Camera model',
  BodySerialNumber: 'Camera serial number',
  LensSerialNumber: 'Lens serial number',
  LensMake: 'Lens maker',
  LensModel: 'Lens model',
  CameraOwnerName: 'Camera owner',
  ImageUniqueID: 'Unique image ID',
  // Time
  DateTimeOriginal: 'Date taken',
  CreateDate: 'Date created',
  DateTimeDigitized: 'Date digitized',
  ModifyDate: 'Date modified',
  DateTime: 'Date modified',
  OffsetTime: 'Time zone',
  OffsetTimeOriginal: 'Time zone (taken)',
  SubSecTimeOriginal: 'Fraction of a second (taken)',
  tIME: 'Last modified (PNG)',
  // People
  Artist: 'Artist',
  Copyright: 'Copyright',
  'By-line': 'Photographer',
  'By-lineTitle': 'Photographer title',
  creator: 'Creator',
  rights: 'Rights',
  Credit: 'Credit',
  OwnerName: 'Owner',
  Author: 'Author',
  // Software & editing
  Software: 'Software',
  CreatorTool: 'Editing app',
  History: 'Edit history',
  HostComputer: 'Computer name',
  ProcessingSoftware: 'Processing software',
  // Text
  ImageDescription: 'Description',
  UserComment: 'User comment',
  Comment: 'Comment',
  description: 'Description',
  title: 'Title',
  Caption: 'Caption',
  'Caption-Abstract': 'Caption',
  Keywords: 'Keywords',
  subject: 'Keywords',
  ObjectName: 'Title',
  // Technical
  Orientation: 'Orientation',
  ExposureTime: 'Shutter speed',
  FNumber: 'Aperture (f-number)',
  ISO: 'ISO',
  FocalLength: 'Focal length',
  FocalLengthIn35mmFormat: 'Focal length (35 mm equivalent)',
  Flash: 'Flash',
  WhiteBalance: 'White balance',
  ExifImageWidth: 'Image width',
  ExifImageHeight: 'Image height',
  ImageWidth: 'Image width',
  ImageHeight: 'Image height',
  XResolution: 'Horizontal resolution',
  YResolution: 'Vertical resolution',
  ResolutionUnit: 'Resolution unit',
  ColorSpace: 'Colour space',
  ThumbnailOffset: 'Thumbnail position',
  ThumbnailLength: 'Thumbnail size',
  JFIFVersion: 'JFIF version',
  GPSVersionID: 'GPS version',
});

const LOOKUP = new Map(Object.entries(FRIENDLY_NAMES).map(([k, v]) => [k.toLowerCase(), v]));

/**
 * Split a key into words: "LensSerialNumber" → "Lens Serial Number",
 * "GPSSatellites" → "GPS Satellites", "photo_owner-name" → "Photo owner name".
 * @param {string} key
 */
export function splitKey(key) {
  const words = key
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();
  return words ? words[0].toUpperCase() + words.slice(1) : key;
}

/**
 * A readable name for a metadata key.
 * @param {string} key  canonical key
 * @returns {string}
 */
export function friendlyName(key) {
  return LOOKUP.get(String(key).toLowerCase()) ?? splitKey(String(key));
}
