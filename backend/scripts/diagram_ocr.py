"""Prepare small, scattered diagram labels for a second Tesseract pass."""
import os
import sys

os.environ["OPENCV_IO_MAX_IMAGE_PIXELS"] = "8000000"
import cv2 as cv
import numpy as np


def prepare(filename, output):
    image = cv.imread(filename, cv.IMREAD_GRAYSCALE)
    if image is None:
        return
    # Exclude large connected strokes such as boxes and arrows.
    count, labels, stats, _ = cv.connectedComponentsWithStats((image < 150).astype(np.uint8))
    if count > 60000:
        return
    widths, heights = stats[:, 2], stats[:, 3]
    if np.count_nonzero((widths > 90) | (heights > 90)) < 3:
        return
    keep = (widths < 50) & (heights < 45)
    keep[0] = False
    ink = keep[labels].astype(np.uint8)
    joined = cv.dilate(ink, np.ones((5, 8), np.uint8))
    count, groups, boxes, _ = cv.connectedComponentsWithStats(joined)
    if count > 500:
        return
    strips = []
    for i, (x, y, w, h, _) in enumerate(boxes[1:], 1):
        if w < 16 or w > 900 or h > 500:
            continue
        region = np.s_[y:y+h, x:x+w]
        mask = groups[region] == i
        sy, sx = np.where(mask & (ink[region] > 0))
        center, size, rotation = cv.minAreaRect(np.column_stack([sx, sy]).astype(np.float32))
        length, height = sorted(size, reverse=True)
        if height < 4 or height > 46 or length < 1.4 * height:
            continue
        angle = (rotation + 45) % 90 - 45
        if abs(angle) < 4:
            angle = 0
        scale = min(5, 42 / height)
        width = int((length + 8) * scale)
        matrix = cv.getRotationMatrix2D(center, angle, scale)
        matrix[:, 2] += [width / 2 - center[0], 36 - center[1]]
        crop = np.where(mask, image[region], 255).astype(np.uint8)
        strip = cv.warpAffine(crop, matrix, (width, 72), flags=cv.INTER_CUBIC, borderValue=255)
        strips.append(strip)
    if len(strips) < 3:
        return
    width = max(row.shape[1] for row in strips) + 40
    if width * len(strips) * 72 > 16000000:
        return
    page = np.full((len(strips) * 72, width), 255, np.uint8)
    for i, row in enumerate(strips):
        page[i*72:(i+1)*72, 20:20+row.shape[1]] = row
    cv.imwrite(output, page)


if __name__ == "__main__":
    prepare(*sys.argv[1:])
