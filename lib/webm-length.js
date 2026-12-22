// Writes the length of a recording into a WebM video file. Browser only.
//
// Why: a browser recording a WebM (MediaRecorder) writes the file as it goes,
// like a live broadcast, and never goes back to note how long it was. Players
// then show "0:00" with no total, and the seek bar cannot be trusted. This
// reads the finished file, finds the time of its last frame, and writes that
// in as the length. (MP4 recordings already carry their length.)
//
// A WebM file is a list of boxes. Each one starts with an id, then its size,
// then what is inside. The boxes this needs:
//   Segment   the whole video
//   Info      facts about it, the length among them
//   Cluster   a run of frames, with the time it starts
//   Block     one frame, with its time counted from the start of its cluster

const SEGMENT = 0x18538067;
const SEEK_HEAD = 0x114D9B74;
const CUES = 0x1C53BB6B;
const INFO = 0x1549A966;
const TIME_SCALE = 0x2AD7B1;   // how many billionths of a second one tick of time is (normally a millisecond)
const DURATION = 0x4489;       // the length, in ticks
const CLUSTER = 0x1F43B675;
const CLUSTER_TIME = 0xE7;
const BLOCK_GROUP = 0xA0;
const BLOCK = 0xA1;
const SIMPLE_BLOCK = 0xA3;

// How many bytes a number takes: the first byte says, by how many zero bits
// it starts with.
function lengthAt(bytes, at) {
  const first = bytes[at];
  for (let length = 1; length <= 8; length++) if (first & (0x100 >> length)) return length;
  throw new Error("not a WebM number");
}

// The id of the box at `at`: { value, end }.
function readId(bytes, at) {
  const length = lengthAt(bytes, at);
  let value = 0;
  for (let i = 0; i < length; i++) value = value * 256 + bytes[at + i];
  return { value, end: at + length };
}

// The size of a box: { value, end, length, unknown }. A live recording marks
// its outer boxes "unknown size" (every bit set).
function readSize(bytes, at) {
  const length = lengthAt(bytes, at);
  let value = bytes[at] & (0xFF >> length);
  let unknown = value === (0xFF >> length);
  for (let i = 1; i < length; i++) {
    value = value * 256 + bytes[at + i];
    if (bytes[at + i] !== 0xFF) unknown = false;
  }
  return { value, end: at + length, length, unknown };
}

// A whole number stored in `size` bytes.
function readNumber(bytes, at, size) {
  let value = 0;
  for (let i = 0; i < size; i++) value = value * 256 + bytes[at + i];
  return value;
}

// A size written in the given number of bytes, or null if it does not fit.
function writeSize(value, length) {
  if (value >= 2 ** (7 * length) - 1) return null;
  const out = new Uint8Array(length);
  let rest = value;
  for (let i = length - 1; i >= 0; i--) { out[i] = rest % 256; rest = Math.floor(rest / 256); }
  out[0] |= 0x100 >> length;
  return out;
}

// Returns the same video with its length written in.
//   blob         the recorded WebM
//   frameMs      how long one frame lasts (added after the last frame's time)
//   fallbackMs   the length to use if no frame times can be read
// If the file already has a length, or is laid out in a way this does not
// know, the blob is returned untouched: the video still plays as before.
export async function webmWithLength(blob, { frameMs = 33, fallbackMs = 0 } = {}) {
  try {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let info = null;        // where the Info box is
    let segment = null;     // where the Segment's size is written
    let scale = 1_000_000;  // a tick is a millisecond unless the file says otherwise
    let lengthBox = null;   // a length already in the file: { at, size }
    let clusterTime = 0;
    let lastFrame = -1;     // the time of the last frame, in ticks
    let hasIndex = false;   // the file lists where its parts are

    let at = 0;
    while (at + 2 <= bytes.length) {
      const id = readId(bytes, at);
      if (id.end >= bytes.length) break;
      const size = readSize(bytes, id.end);
      const inside = size.end;

      // Boxes that hold other boxes: step inside and keep reading.
      if (id.value === SEGMENT) { segment = { at: id.end, length: size.length, value: size.value, unknown: size.unknown }; at = inside; continue; }
      if (id.value === CLUSTER || id.value === BLOCK_GROUP) { at = inside; continue; }
      if (size.unknown) return blob;
      // Lists of where things are in the file (Firefox writes one). Adding
      // bytes would make them wrong, so with one of these the length is only
      // written if the file already has an empty place for it.
      if (id.value === SEEK_HEAD || id.value === CUES) hasIndex = true;

      if (id.value === INFO) {
        info = { sizeAt: id.end, sizeLength: size.length, inside, size: size.value };
        for (let child = inside; child < inside + size.value;) {
          const childId = readId(bytes, child);
          const childSize = readSize(bytes, childId.end);
          if (childId.value === TIME_SCALE) scale = readNumber(bytes, childSize.end, childSize.value) || scale;
          if (childId.value === DURATION) lengthBox = { at: childSize.end, size: childSize.value };
          child = childSize.end + childSize.value;
        }
      } else if (id.value === CLUSTER_TIME) {
        clusterTime = readNumber(bytes, inside, size.value);
      } else if ((id.value === BLOCK || id.value === SIMPLE_BLOCK) && inside + 4 <= bytes.length) {
        // A frame: the track's number, then its time as a two-byte signed number.
        const timeAt = inside + lengthAt(bytes, inside);
        const sinceCluster = new DataView(bytes.buffer, bytes.byteOffset + timeAt, 2).getInt16(0);
        lastFrame = Math.max(lastFrame, clusterTime + sinceCluster);
      }
      at = inside + size.value;
    }

    if (!info) return blob;
    const ticksPerMs = 1_000_000 / scale;
    const ticks = lastFrame >= 0 ? lastFrame + frameMs * ticksPerMs : fallbackMs * ticksPerMs;
    if (!(ticks > 0)) return blob;

    // A length is already there: leave a real one alone, fill in an empty one.
    if (lengthBox) {
      const view = new DataView(bytes.buffer, bytes.byteOffset + lengthBox.at, lengthBox.size);
      const has = lengthBox.size === 8 ? view.getFloat64(0) : lengthBox.size === 4 ? view.getFloat32(0) : NaN;
      if (has > 0 || Number.isNaN(has)) return blob;
      if (lengthBox.size === 8) view.setFloat64(0, ticks); else view.setFloat32(0, ticks);
      return new Blob([bytes], { type: blob.type });
    }

    // Otherwise add a length box (its id, its size of 8 bytes, the number) at
    // the end of Info, and make Info 11 bytes bigger to hold it.
    if (hasIndex) return blob;
    const added = new Uint8Array(11);
    added.set([0x44, 0x89, 0x88]);
    new DataView(added.buffer).setFloat64(3, ticks);
    const infoSize = writeSize(info.size + added.length, info.sizeLength);
    if (!infoSize) return blob;
    bytes.set(infoSize, info.sizeAt);
    // A Segment that states its size grows by the same amount.
    if (segment && !segment.unknown) {
      const segmentSize = writeSize(segment.value + added.length, segment.length);
      if (!segmentSize) return blob;
      bytes.set(segmentSize, segment.at);
    }
    const infoEnd = info.inside + info.size;
    return new Blob([bytes.subarray(0, infoEnd), added, bytes.subarray(infoEnd)], { type: blob.type });
  } catch {
    return blob;
  }
}
