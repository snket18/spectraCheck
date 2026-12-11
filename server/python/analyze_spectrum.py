#!/usr/bin/env python3
"""
SpectraCheck — OpenCV Diffraction Spectrum Extractor & Classifier (v2).

Improvements:
  1. High-chroma + high-saturation mask rejects white/grey box glare.
  2. Weighted PCA spine fit locks strictly onto the rainbow's bright core
     (2nd–98th percentile along principal axis) so stray reflections cannot
     skew or stretch the extraction strip.
  3. Rejects invalid non-spectrum images cleanly.
  4. Exposure-invariant normalized R, G, B, and R+G+B shape matching for
     cross-phone accuracy (Motorola, Vivo, etc.).
"""

import argparse
import json
import math
import sys
from pathlib import Path

import cv2
import numpy as np

NUM_POINTS = 100
WAVELENGTH_START = 400
WAVELENGTH_END = 700

CLASS_META = {
    "pure": {
        "id": "pure",
        "label": "Pure Milk",
        "shortLabel": "Pure Milk",
        "verdict": "PURE",
        "severity": "safe",
        "summary": "Optical transmission profile matches reference pure milk with balanced blue-end intensity and expected green-to-red transition.",
        "healthEffects": [
            {
                "title": "Normal Nutritional Profile",
                "detail": "Retains expected milk fats, proteins, calcium, and micronutrients with no detected optical adulterants."
            },
            {
                "title": "No Adulterant-Linked Hazard Detected",
                "detail": "Screening shows no starch thickening or heavy water dilution signature in the visible spectrum (400–700 nm)."
            }
        ],
        "screeningNote": "Visible-light screening only. Does not test for colourless dissolved chemicals (e.g., urea, detergent, formalin) or microbial contamination."
    },
    "water_50": {
        "id": "water_50",
        "label": "Water-Adulterated Milk (50%)",
        "shortLabel": "Water Adulterated (50%)",
        "verdict": "ADULTERATED",
        "severity": "warning",
        "summary": "Reduced blue-band scattering and elevated red-region transmission relative to the mid-spectrum dip indicate heavy water dilution (~50%).",
        "healthEffects": [
            {
                "title": "Severe Nutritional Dilution",
                "detail": "Diluting milk by ~50% cuts Fat and Solids-Not-Fat (SNF) roughly in half, depriving infants, children, and elderly consumers of essential protein and calories."
            },
            {
                "title": "Waterborne Infection Risk",
                "detail": "Non-potable or untreated water used for dilution can introduce bacteria, parasites, and pathogens causing diarrhoea and gastrointestinal infections."
            },
            {
                "title": "Below Statutory FSSAI Norms",
                "detail": "Diluted milk fails FSSAI minimum Fat and SNF standards for all dairy varieties."
            }
        ],
        "screeningNote": "Confirm with a lactometer or standard FSSAI Fat/SNF laboratory test before regulatory action."
    },
    "starch": {
        "id": "starch",
        "label": "Starch-Adulterated Milk",
        "shortLabel": "Starch in Milk",
        "verdict": "ADULTERATED",
        "severity": "danger",
        "summary": "Suppressed overall transmittance, low blue-end onset, and a broad mid-spectrum scattering dome indicate suspended starch thickener.",
        "healthEffects": [
            {
                "title": "Blood-Sugar Spikes (Diabetic Risk)",
                "detail": "Added starch introduces refined carbohydrates that rapidly elevate blood glucose, posing a direct hazard to diabetic consumers."
            },
            {
                "title": "Digestive Distress & Diarrhoea",
                "detail": "Undigested starch in milk can cause bloating, abdominal cramps, and diarrhoea—especially in infants and young children."
            },
            {
                "title": "Masks Water Dilution",
                "detail": "Starch is commonly added to artificially thicken watered-down milk, hiding nutritional loss behind a creamy appearance."
            }
        ],
        "screeningNote": "Confirm with an iodine drop test (turns blue-black in presence of starch) or laboratory analysis."
    }
}


def gaussian_smooth_1d(arr: np.ndarray, sigma: float = 2.0) -> np.ndarray:
    radius = max(1, int(math.ceil(3 * sigma)))
    x = np.arange(-radius, radius + 1, dtype=np.float64)
    kernel = np.exp(-(x ** 2) / (2.0 * sigma ** 2))
    kernel /= kernel.sum()
    padded = np.pad(arr, (radius, radius), mode="edge")
    return np.convolve(padded, kernel, mode="valid")


def find_prominent_peaks(curve: np.ndarray, max_peaks: int = 2, min_dist: int = 18):
    n = len(curve)
    candidates = []
    for i in range(2, n - 2):
        if curve[i] >= curve[i - 1] and curve[i] >= curve[i + 1] and curve[i] >= curve[i - 2] and curve[i] >= curve[i + 2]:
            candidates.append((float(curve[i]), i))
    if curve[0] > curve[3] and curve[0] >= curve[1]:
        candidates.append((float(curve[0]), 0))
    candidates.sort(key=lambda t: t[0], reverse=True)
    selected = []
    for val, idx in candidates:
        if all(abs(idx - s_idx) >= min_dist for _, s_idx in selected):
            selected.append((val, idx))
        if len(selected) >= max_peaks:
            break
    selected.sort(key=lambda t: t[1])
    peaks = []
    for k, (val, idx) in enumerate(selected, start=1):
        wl = round(WAVELENGTH_START + (idx / (n - 1)) * (WAVELENGTH_END - WAVELENGTH_START))
        peaks.append({
            "label": f"P{k}",
            "index": int(idx),
            "wavelength": int(wl),
            "value": round(val, 4)
        })
    return peaks


def extract_spectrum(image_path: str):
    img = cv2.imread(image_path)
    if img is None:
        raise ValueError("Unsupported image format. Please upload a JPEG or PNG photo.")

    h, w = img.shape[:2]
    max_dim = 1200
    if max(h, w) > max_dim:
        scale = max_dim / float(max(h, w))
        img = cv2.resize(img, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA)
        h, w = img.shape[:2]

    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    s_ch = hsv[:, :, 1].astype(np.float32)
    v_ch = hsv[:, :, 2].astype(np.float32)
    chroma = (img.max(axis=2).astype(np.int16) - img.min(axis=2).astype(np.int16))

    # Gate 1: Reject very bright full-frame photos (room/selfies/screenshots),
    # while allowing tightly cropped or brighter diffraction photos.
    if float(np.median(v_ch)) > 145.0 and float(np.mean(v_ch)) > 155.0:
        raise ValueError(
            "Not a valid diffraction spectrum image. Please upload a dark-box rainbow spectrum photo."
        )

    # High-chroma + high-saturation mask to ignore white/grey box glare
    best_contour = None
    best_mask = None
    for s_min, v_min, c_min in [(120, 45, 45), (95, 35, 35), (70, 28, 25), (45, 20, 18)]:
        mask = ((s_ch >= s_min) & (v_ch >= v_min) & (chroma >= c_min)).astype(np.uint8) * 255
        kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
        mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, kernel)
        mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, kernel)
        contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        if contours:
            largest = max(contours, key=cv2.contourArea)
            if cv2.contourArea(largest) >= max(120, 0.0008 * h * w):
                best_contour = largest
                best_mask = np.zeros((h, w), dtype=np.uint8)
                cv2.drawContours(best_mask, [largest], -1, 255, thickness=-1)
                break

    if best_contour is None:
        raise ValueError("No valid diffraction spectrum detected in this image.")

    # Weighted PCA spine fit strictly on the coloured pixels inside the largest contour
    ys, xs = np.where(best_mask > 0)
    if len(xs) < 100:
        raise ValueError("Detected spectrum region is too small.")

    weights = (s_ch[ys, xs] / 255.0) * (v_ch[ys, xs] / 255.0)
    weights = np.clip(weights, 1e-4, None)
    w_sum = weights.sum()

    pts = np.stack([xs.astype(np.float64), ys.astype(np.float64)], axis=1)
    mean_pt = (pts * weights[:, None]).sum(axis=0) / w_sum
    centered = pts - mean_pt
    cov = (centered.T * weights) @ centered / w_sum
    eigvals, eigvecs = np.linalg.eigh(cov)
    major_vec = eigvecs[:, 1]  # largest eigenvalue direction

    # Gate 2: A diffraction rainbow is elongated, not a uniform circular blob
    aspect_ratio = float(eigvals[1] / (eigvals[0] + 1e-6))
    if aspect_ratio < 1.15:
        raise ValueError(
            "Not a valid diffraction spectrum image (no elongated rainbow strip detected)."
        )

    # Project pixels onto major axis and trim outliers (2nd to 98th percentile)
    proj = centered @ major_vec
    lo, hi = np.percentile(proj, [2, 98])
    strip_length_px = float(hi - lo)
    if strip_length_px < 20.0:
        raise ValueError("Detected spectrum strip is too short.")

    p0 = (mean_pt + lo * major_vec).astype(np.float32)
    p1 = (mean_pt + hi * major_vec).astype(np.float32)
    half_width = max(4.0, min(10.0, strip_length_px * 0.04))

    axis = p1 - p0
    u = axis / float(np.linalg.norm(axis))
    perp = np.array([-u[1], u[0]], dtype=np.float32)

    n_across = 17
    t_along = np.linspace(0.0, 1.0, NUM_POINTS, dtype=np.float32)
    t_across = np.linspace(-half_width, half_width, n_across, dtype=np.float32)

    map_x = np.zeros((n_across, NUM_POINTS), dtype=np.float32)
    map_y = np.zeros((n_across, NUM_POINTS), dtype=np.float32)
    for j, d in enumerate(t_across):
        sample_pts = p0[None, :] + t_along[:, None] * axis[None, :] + d * perp[None, :]
        map_x[j, :] = sample_pts[:, 0]
        map_y[j, :] = sample_pts[:, 1]

    remapped = cv2.remap(img, map_x, map_y, interpolation=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    mean_bgr = remapped.mean(axis=0).astype(np.float64) / 255.0
    b = mean_bgr[:, 0]
    g = mean_bgr[:, 1]
    r = mean_bgr[:, 2]

    # Orient Blue (400 nm) at index 0 -> Red (700 nm) at index -1
    first_third_br = float((b[: NUM_POINTS // 3] - r[: NUM_POINTS // 3]).mean())
    last_third_br = float((b[2 * NUM_POINTS // 3 :] - r[2 * NUM_POINTS // 3 :]).mean())
    if last_third_br > first_third_br:
        b = b[::-1].copy()
        g = g[::-1].copy()
        r = r[::-1].copy()

    # Auto-trim dark leading/trailing margins so zoom/framing differences
    # never create a fake central dome on newly captured photos.
    raw_total = r + g + b
    raw_smooth = gaussian_smooth_1d(raw_total, sigma=2.0)
    active_idx = np.where(raw_smooth >= 0.25 * float(raw_smooth.max()))[0]
    if len(active_idx) >= 20:
        a0, a1 = int(active_idx[0]), int(active_idx[-1])
        old_x = np.linspace(0.0, 1.0, a1 - a0 + 1)
        new_x = np.linspace(0.0, 1.0, NUM_POINTS)
        r = np.interp(new_x, old_x, r[a0 : a1 + 1])
        g = np.interp(new_x, old_x, g[a0 : a1 + 1])
        b = np.interp(new_x, old_x, b[a0 : a1 + 1])

    # Gate 3: A real visible spectrum must contain blue & green dispersion
    if float(b.max()) < 0.05 or float(g.max()) < 0.08:
        raise ValueError(
            "Not a valid diffraction spectrum image (missing visible Blue-to-Red rainbow dispersion)."
        )

    total = r + g + b
    smoothed = gaussian_smooth_1d(total, sigma=2.0)
    peaks = find_prominent_peaks(smoothed, max_peaks=2, min_dist=18)

    points = []
    for i in range(NUM_POINTS):
        wl = round(WAVELENGTH_START + (i / (NUM_POINTS - 1)) * (WAVELENGTH_END - WAVELENGTH_START))
        ri, gi, bi = int(round(r[i] * 255)), int(round(g[i] * 255)), int(round(b[i] * 255))
        points.append({
            "index": i,
            "wavelength": int(wl),
            "r": round(float(r[i]), 4),
            "g": round(float(g[i]), 4),
            "b": round(float(b[i]), 4),
            "intensity": round(float(total[i]), 4),
            "smoothed": round(float(smoothed[i]), 4),
            "color": f"#{ri:02x}{gi:02x}{bi:02x}"
        })

    max_int = float(smoothed.max()) + 1e-6
    min_int = float(smoothed.min())
    start_mean = float(smoothed[:15].mean())
    mid_mean = float(smoothed[35:65].mean())
    end_mean = float(smoothed[70:92].mean())
    peak_pos = float(np.argmax(smoothed)) / float(NUM_POINTS - 1)

    b_max = float(b.max())
    g_max = float(g.max())
    r_max = float(r.max())
    b_mean = float(b.mean())
    g_mean = float(g.mean())
    r_mean = float(r.mean())

    features = {
        "maxIntensity": round(max_int, 4),
        "minIntensity": round(min_int, 4),
        "startToMaxRatio": round(start_mean / max_int, 4),
        "midToMaxRatio": round(mid_mean / max_int, 4),
        "endToMaxRatio": round(end_mean / max_int, 4),
        "peakPosition": round(peak_pos, 4),
        "blueMax": round(b_max, 4),
        "greenMax": round(g_max, 4),
        "redMax": round(r_max, 4),
        "blueToGreen": round(b_mean / (g_mean + 1e-6), 4),
        "redToBlue": round(r_mean / (b_mean + 1e-6), 4),
        "stripLengthPx": round(strip_length_px, 1),
    }

    return {
        "points": points,
        "peaks": peaks,
        "features": features,
    }


def extract_18_bin_features(points: list) -> np.ndarray:
    """
    Framing-invariant & exposure-invariant optical feature vector (12 features):
      - Global normalized RGB fractions (R/T, G/T, B/T)
      - Cross-channel colour ratios (B/G, R/B, R/G)
      - Channel peak dominance (Rmax/Tmax, Gmax/Tmax, Bmax/Tmax)
      - 3 broad spectral band averages (Blue, Green, Red thirds / mean_total)
    Resistant to zoom, crop, orientation, and phone auto-exposure differences.
    """
    r = np.array([p["r"] for p in points], dtype=np.float64)
    g = np.array([p["g"] for p in points], dtype=np.float64)
    b = np.array([p["b"] for p in points], dtype=np.float64)
    total = r + g + b
    mean_total = float(total.mean()) + 1e-6
    max_total = float(total.max()) + 1e-6

    r_mean, g_mean, b_mean = float(r.mean()), float(g.mean()), float(b.mean())
    rgb_sum = r_mean + g_mean + b_mean + 1e-6

    n = len(points)
    edges = np.linspace(0, n, 7, dtype=int)
    bin_means = [float(total[edges[k] : edges[k + 1]].mean()) / mean_total for k in range(6)]

    return np.array([
        r_mean / rgb_sum,
        g_mean / rgb_sum,
        b_mean / rgb_sum,
        b_mean / (g_mean + 1e-6),
        r_mean / (b_mean + 1e-6),
        r_mean / (g_mean + 1e-6),
        float(r.max()) / max_total,
        float(g.max()) / max_total,
        float(b.max()) / max_total,
        *bin_means,
    ], dtype=np.float64)


def softmax(z: np.ndarray) -> np.ndarray:
    z_shift = z - z.max(axis=1, keepdims=True)
    exp_z = np.exp(z_shift)
    return exp_z / exp_z.sum(axis=1, keepdims=True)


def fit_balanced_logreg(X: np.ndarray, y: np.ndarray, class_names: list, C: float = 0.1):
    """
    Pure-NumPy StandardScaler + balanced L2-regularized multinomial logistic
    regression (matches scikit-learn LogisticRegression(class_weight='balanced', C=0.1)).
    """
    n_samples, n_features = X.shape
    n_classes = len(class_names)

    mean = X.mean(axis=0)
    std = X.std(axis=0)
    std[std < 1e-8] = 1.0
    Xs = (X - mean) / std

    # Balanced sample weights: n_samples / (n_classes * count(c))
    counts = np.bincount(y, minlength=n_classes).astype(np.float64)
    class_w = np.where(counts > 0, n_samples / (n_classes * np.maximum(counts, 1.0)), 1.0)
    sample_w = class_w[y]

    Y_oh = np.eye(n_classes, dtype=np.float64)[y]
    W = np.zeros((n_features, n_classes), dtype=np.float64)
    b = np.zeros(n_classes, dtype=np.float64)

    reg = 1.0 / (C * n_samples)
    lr = 0.25
    for _ in range(1200):
        probs = softmax(Xs @ W + b)
        diff = (probs - Y_oh) * sample_w[:, None]
        grad_W = (Xs.T @ diff) / n_samples + reg * W
        grad_b = diff.sum(axis=0) / n_samples
        W -= lr * grad_W
        b -= lr * grad_b

    return {
        "classNames": class_names,
        "scalerMean": [round(float(v), 6) for v in mean],
        "scalerStd": [round(float(v), 6) for v in std],
        "weights": [[round(float(v), 6) for v in row] for row in W],
        "bias": [round(float(v), 6) for v in b],
        "C": C,
    }


def predict_logreg(points: list, model: dict):
    x = extract_18_bin_features(points)
    mean = np.array(model["scalerMean"], dtype=np.float64)
    std = np.array(model["scalerStd"], dtype=np.float64)
    W = np.array(model["weights"], dtype=np.float64)
    b = np.array(model["bias"], dtype=np.float64)
    class_names = model["classNames"]

    xs = ((x - mean) / std)[None, :]
    probs = softmax(xs @ W + b)[0]
    best_idx = int(np.argmax(probs))
    best_cls = class_names[best_idx]
    scores = {class_names[i]: round(float(probs[i]) * 100.0, 1) for i in range(len(class_names))}
    return {
        "predictedClass": best_cls,
        "confidence": scores[best_cls],
        "classScores": scores,
        "nearestSampleId": None,
    }


def classify_against_samples(target_spec: dict, ref_samples: list, exclude_id: str = None):
    refs = [s for s in ref_samples if s["id"] != exclude_id]
    if not refs:
        return {"predictedClass": "pure", "confidence": 50.0, "nearestSampleId": None, "classScores": {}}

    class_names = ["pure", "starch", "water_50"]
    X = np.array([extract_18_bin_features(s["points"]) for s in refs], dtype=np.float64)
    y = np.array([class_names.index(s["classId"]) for s in refs], dtype=np.int64)
    model = fit_balanced_logreg(X, y, class_names, C=0.1)
    return predict_logreg(target_spec["points"], model)


def build_manifest(dataset_dir: str, output_json: str):
    root = Path(dataset_dir)
    samples = []
    counters = {}

    for class_id in ["pure", "water_50", "starch"]:
        class_dir = root / class_id
        if not class_dir.exists():
            continue
        for phone_dir in sorted([p for p in class_dir.iterdir() if p.is_dir()]):
            phone = phone_dir.name.lower()
            phone_label = "Motorola" if phone == "motorola" else "Vivo" if phone == "vivo" else phone.title()
            images = sorted(
                [f for f in phone_dir.iterdir() if f.suffix.lower() in {".jpg", ".jpeg", ".png"}]
            )
            for img_path in images:
                key = f"{class_id}_{phone}"
                counters[key] = counters.get(key, 0) + 1
                sample_id = f"{class_id}_{phone}_{counters[key]:02d}"
                rel_url = f"/dataset/{class_id}/{phone}/{img_path.name}"
                spec = extract_spectrum(str(img_path))
                samples.append({
                    "id": sample_id,
                    "classId": class_id,
                    "phone": phone,
                    "phoneLabel": phone_label,
                    "filename": img_path.name,
                    "imageUrl": rel_url,
                    "points": spec["points"],
                    "peaks": spec["peaks"],
                    "features": spec["features"],
                })

    correct = 0
    for s in samples:
        res = classify_against_samples(s, samples, exclude_id=s["id"])
        s["prediction"] = res
        if res["predictedClass"] == s["classId"]:
            correct += 1

    # Compute average Pure Milk baseline curve for frontend overlay
    pure_samples = [s for s in samples if s["classId"] == "pure"]
    pure_baseline = []
    if pure_samples:
        for i in range(NUM_POINTS):
            avg_norm = float(np.mean([
                s["points"][i]["smoothed"] / (s["features"]["maxIntensity"] + 1e-6)
                for s in pure_samples
            ]))
            pure_baseline.append({
                "index": i,
                "wavelength": pure_samples[0]["points"][i]["wavelength"],
                "normalized": round(avg_norm, 4),
            })

    # Fit final models: all phones + per-phone dedicated models
    class_names = ["pure", "starch", "water_50"]
    X_all = np.array([extract_18_bin_features(s["points"]) for s in samples], dtype=np.float64)
    y_all = np.array([class_names.index(s["classId"]) for s in samples], dtype=np.int64)
    logreg_all = fit_balanced_logreg(X_all, y_all, class_names, C=0.1)

    phone_models = {"auto": logreg_all}
    for ph in sorted(set(s["phone"] for s in samples)):
        ph_samples = [s for s in samples if s["phone"] == ph]
        # Ensure all 3 classes are represented (include starch from other phones if missing)
        present = set(s["classId"] for s in ph_samples)
        for cls in class_names:
            if cls not in present:
                ph_samples.extend([s for s in samples if s["classId"] == cls])
        Xp = np.array([extract_18_bin_features(s["points"]) for s in ph_samples], dtype=np.float64)
        yp = np.array([class_names.index(s["classId"]) for s in ph_samples], dtype=np.int64)
        phone_models[ph] = fit_balanced_logreg(Xp, yp, class_names, C=0.1)

    accuracy = round((correct / len(samples)) * 100.0, 1) if samples else 0.0

    manifest = {
        "generatedBy": "OpenCV Auto-Trimmed PCA Spine + Per-Phone Optical Models (v4)",
        "totalSamples": len(samples),
        "leaveOneOutAccuracy": accuracy,
        "leaveOneOutCorrect": correct,
        "model": logreg_all,
        "phoneModels": phone_models,
        "pureBaseline": pure_baseline,
        "classes": CLASS_META,
        "samples": samples,
    }

    out_path = Path(output_json)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)

    print(json.dumps({
        "status": "ok",
        "totalSamples": len(samples),
        "leaveOneOutCorrect": correct,
        "leaveOneOutAccuracy": accuracy,
        "output": str(out_path),
    }))


def classify_with_pure_reference(spec: dict, ref_spec: dict):
    """Compare test sample directly against the user's same-session Pure Milk reference."""
    t_pts = spec["points"]
    r_pts = ref_spec["points"]
    t_s = np.array([p["smoothed"] for p in t_pts], dtype=np.float64)
    r_s = np.array([p["smoothed"] for p in r_pts], dtype=np.float64)

    t_n = t_s / (t_s.max() + 1e-6)
    r_n = r_s / (r_s.max() + 1e-6)
    shape_rmse = float(np.sqrt(np.mean((t_n - r_n) ** 2)))

    t_f = spec["features"]
    r_f = ref_spec["features"]
    int_ratio = float(t_f["maxIntensity"]) / (float(r_f["maxIntensity"]) + 1e-6)
    rb_diff = float(t_f["redToBlue"]) - float(r_f["redToBlue"])
    bg_diff = float(t_f["blueToGreen"]) - float(r_f["blueToGreen"])

    # Close match to same-session Pure Milk reference
    if shape_rmse < 0.14 and abs(rb_diff) < 0.16 and int_ratio > 0.72:
        conf = round(max(78.0, min(97.0, 96.0 - shape_rmse * 90.0)), 1)
        return {
            "predictedClass": "pure",
            "confidence": conf,
            "classScores": {"pure": conf, "water_50": round((100 - conf) * 0.6, 1), "starch": round((100 - conf) * 0.4, 1)},
            "nearestSampleId": "user_pure_reference",
        }
    # Suppressed transmittance or strong blue drop relative to green -> Starch
    if int_ratio < 0.68 or bg_diff < -0.22:
        conf = round(max(72.0, min(95.0, 75.0 + (0.75 - min(int_ratio, 0.75)) * 60.0)), 1)
        return {
            "predictedClass": "starch",
            "confidence": conf,
            "classScores": {"starch": conf, "water_50": round((100 - conf) * 0.6, 1), "pure": round((100 - conf) * 0.4, 1)},
            "nearestSampleId": "user_pure_reference",
        }
    # Otherwise elevated red/blue shift -> Water dilution
    conf = round(max(70.0, min(94.0, 72.0 + abs(rb_diff) * 45.0)), 1)
    return {
        "predictedClass": "water_50",
        "confidence": conf,
        "classScores": {"water_50": conf, "pure": round((100 - conf) * 0.65, 1), "starch": round((100 - conf) * 0.35, 1)},
        "nearestSampleId": "user_pure_reference",
    }


def analyze_single(image_path: str, manifest_path: str, phone: str = "auto", ref_json: str = None):
    spec = extract_spectrum(image_path)
    with open(manifest_path, "r", encoding="utf-8") as f:
        manifest = json.load(f)

    if ref_json:
        with open(ref_json, "r", encoding="utf-8") as rf:
            ref_spec = json.load(rf)
        pred = classify_with_pure_reference(spec, ref_spec)
        score_note = "Compared against your session Pure Milk reference."
    else:
        phone_key = (phone or "auto").lower()
        phone_models = manifest.get("phoneModels") or {}
        model = phone_models.get(phone_key) or manifest.get("model")
        if model:
            pred = predict_logreg(spec["points"], model)
        else:
            pred = classify_against_samples(spec, manifest.get("samples", []))
        score_note = f"Uncalibrated model score ({phone_key} profile) — physical-sample validation pending."

    cls_meta = CLASS_META[pred["predictedClass"]]
    result = {
        "classId": pred["predictedClass"],
        "classMeta": cls_meta,
        "confidence": pred["confidence"],
        "nearestSampleId": pred["nearestSampleId"],
        "classScores": pred["classScores"],
        "scoreNote": score_note,
        "points": spec["points"],
        "peaks": spec["peaks"],
        "features": spec["features"],
        "pureBaseline": manifest.get("pureBaseline", []),
    }
    print(json.dumps(result))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--build-manifest", nargs=2, metavar=("DATASET_DIR", "OUTPUT_JSON"))
    parser.add_argument("--analyze", metavar="IMAGE_PATH")
    parser.add_argument("--extract-only", metavar="IMAGE_PATH")
    parser.add_argument("--manifest", metavar="MANIFEST_JSON")
    parser.add_argument("--phone", default="auto")
    parser.add_argument("--ref-json", default=None)
    args = parser.parse_args()

    try:
        if args.build_manifest:
            build_manifest(args.build_manifest[0], args.build_manifest[1])
        elif args.extract_only:
            spec = extract_spectrum(args.extract_only)
            print(json.dumps(spec))
        elif args.analyze and args.manifest:
            analyze_single(args.analyze, args.manifest, phone=args.phone, ref_json=args.ref_json)
        else:
            parser.print_help()
            sys.exit(1)
    except ValueError as err:
        print(str(err), file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
