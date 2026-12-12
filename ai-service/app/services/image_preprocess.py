import io
import math
import re
import cv2
import numpy as np
from PIL import Image, ImageOps
import pytesseract
from .. import config

Image.MAX_IMAGE_PIXELS = config.MAX_IMAGE_PIXELS


def load_safe_pil_image(image_bytes: bytes) -> tuple[Image.Image, dict]:
    """Load an image copy with EXIF orientation correction and strict dimension guards."""
    try:
        with Image.open(io.BytesIO(image_bytes)) as img:
            img.load()
            width, height = img.size
            if (
                width <= 0
                or height <= 0
                or width > config.MAX_IMAGE_DIMENSION
                or height > config.MAX_IMAGE_DIMENSION
                or (width * height) > config.MAX_IMAGE_PIXELS
            ):
                raise ValueError(
                    f"Image dimensions ({width}x{height}) exceed allowed limits ({config.MAX_IMAGE_DIMENSION}x{config.MAX_IMAGE_DIMENSION})."
                )
            oriented = ImageOps.exif_transpose(img).convert("RGB")
            meta = {
                "originalWidth": width,
                "originalHeight": height,
                "orientedWidth": oriented.size[0],
                "orientedHeight": oriented.size[1],
                "format": img.format or "UNKNOWN",
            }
            return oriented, meta
    except ValueError:
        raise
    except Exception as exc:
        raise ValueError("Unable to decode the uploaded image. The file may be corrupted or unsupported.") from exc


def _detect_osd_rotation(pil_img: Image.Image) -> int:
    """Detect 90/180/270-degree orientation using Tesseract OSD when confident."""
    try:
        osd = pytesseract.image_to_osd(pil_img, config="--psm 0")
        rot_match = re.search(r"Rotate:\s*(\d+)", osd)
        conf_match = re.search(r"Orientation confidence:\s*([0-9.]+)", osd)
        if rot_match:
            angle = int(rot_match.group(1)) % 360
            conf = float(conf_match.group(1)) if conf_match else 0.0
            if angle in (90, 180, 270) and conf >= 1.5:
                return angle
    except Exception:
        pass
    return 0


def _deskew_gray(gray: np.ndarray) -> tuple[np.ndarray, float]:
    """Correct small tilt angles (between 0.5 and 15 degrees) without distorting clean images."""
    try:
        inv = cv2.bitwise_not(gray)
        _, thresh = cv2.threshold(inv, 0, 255, cv2.THRESH_BINARY | cv2.THRESH_OTSU)
        coords = np.column_stack(np.where(thresh > 0))
        if len(coords) < 200:
            return gray, 0.0

        rect = cv2.minAreaRect(coords)
        angle = rect[-1]
        if angle < -45:
            angle = -(90 + angle)
        else:
            angle = -angle

        if abs(angle) < 0.6 or abs(angle) > 15.0:
            return gray, 0.0

        (h, w) = gray.shape[:2]
        center = (w // 2, h // 2)
        rot_matrix = cv2.getRotationMatrix2D(center, angle, 1.0)
        rotated = cv2.warpAffine(
            gray,
            rot_matrix,
            (w, h),
            flags=cv2.INTER_CUBIC,
            borderMode=cv2.BORDER_REPLICATE,
        )
        return rotated, round(float(angle), 2)
    except Exception:
        return gray, 0.0


def preprocess_for_ocr(
    pil_img: Image.Image,
    enable_osd: bool = True,
) -> tuple[Image.Image, Image.Image, list[str]]:
    """
    Create two processed copies for OCR without modifying the original image:
    1. Enhanced grayscale (best for crisp screenshots & digital renders)
    2. Denoised + contrast-enhanced + adaptive-thresholded copy (best for scans & photos)
    Returns (enhanced_gray_pil, thresholded_pil, applied_steps).
    """
    steps: list[str] = ["exif_orientation"]
    working = pil_img.copy()

    # 1. Upscale low-resolution images so Tesseract reads small text accurately
    w, h = working.size
    if min(w, h) < 700 and max(w, h) * 2 <= config.MAX_IMAGE_DIMENSION:
        scale = 2
        working = working.resize((w * scale, h * scale), Image.Resampling.LANCZOS)
        steps.append(f"upscaled_{scale}x")

    # 2. Detect 90/180/270-degree rotation via OSD when enabled
    if enable_osd:
        osd_angle = _detect_osd_rotation(working)
        if osd_angle:
            # PIL rotate is counter-clockwise; Tesseract Rotate value is clockwise degrees needed
            working = working.rotate(-osd_angle, expand=True)
            steps.append(f"osd_rotated_{osd_angle}deg")

    # 3. Convert to OpenCV grayscale
    rgb = np.array(working)
    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    steps.append("grayscale")

    # 4. Mild deskew correction for tilted scans
    deskewed, skew_angle = _deskew_gray(gray)
    if abs(skew_angle) >= 0.6:
        gray = deskewed
        steps.append(f"deskewed_{skew_angle}deg")

    # 5. Contrast enhancement (CLAHE) + light noise reduction
    clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
    enhanced = clahe.apply(gray)
    denoised = cv2.bilateralFilter(enhanced, d=5, sigmaColor=40, sigmaSpace=40)
    steps.append("clahe_and_denoise")

    # 6. Adaptive thresholding for scanned pages / whiteboard photos
    adaptive = cv2.adaptiveThreshold(
        denoised,
        255,
        cv2.ADAPTIVE_THRESH_GAUSSIAN_C,
        cv2.THRESH_BINARY,
        31,
        12,
    )
    steps.append("adaptive_threshold")

    return Image.fromarray(denoised), Image.fromarray(adaptive), steps
